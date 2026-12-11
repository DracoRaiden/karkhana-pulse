"""Pluggable Floor-Event & Bootstrap Parser interfaces with Phase-1 deterministic fallback.

In Phase 2, Amazon Bedrock (`us.amazon.nova-2-lite-v1:0`) and Amazon Transcribe
(`ur-PK`) implementations will plug cleanly into `FloorEventParser` and
`BootstrapParser` without touching any engine, repository, or API route.
"""

from __future__ import annotations

import re
from abc import ABC, abstractmethod
from uuid import uuid4

from agents.app.config import settings
from agents.app.engines.wage_stock_engine import ORDER_DEFAULT_MATERIAL_MAP
from agents.app.services.state_repo import now_pkt_iso
from contracts.schemas import (
    BootstrapRequest,
    DefectAssessment,
    DefectSeverity,
    FloorEventParsed,
    FloorEventRequest,
    OrderStatus,
    ProductionStage,
    WorkshopStateSnapshot,
)

ORDER_CODE_RE = re.compile(r"\b(?:ORD[-\s]?|ORDER\s+)(\d{3,4})\b", re.IGNORECASE)
MAX_SANE_FLOOR_QTY = 1000
TIMESTAMP_OR_DATE_RE = re.compile(
    r"\b\d{1,2}:\d{2}(?::\d{2})?\b|\b\d{1,2}/\d{1,2}/\d{2,4}\b|\+92[-\d]+"
)
CURRENCY_AMOUNT_RE = re.compile(
    r"\b(?:pkr|rs\.?)\s*[\d,]+(?:\.\d+)?\b",
    re.IGNORECASE,
)
QTY_WITH_UNIT_RE = re.compile(
    r"(?<!\w)(-?\d+)\s*(?:pieces?|pcs|hoodies?|polos?|shirts?|jackets?|shorts?|sets?|units?|sweatshirts?|panels?|cartons?)\b",
    re.IGNORECASE,
)
STANDALONE_QTY_RE = re.compile(r"(?<!\w)(-?\d+)\b")

MACHINE_DOWN_KEYWORDS = (
    "machine",
    "juki",
    "jam",
    "kharab",
    "broken",
    "breakdown",
    "band ho",
    "oil seal",
    "motor",
)

ABSENT_KEYWORDS = (
    "bukhar",
    "fever",
    "absent",
    "chutti",
    "sick",
    "nahi aaya",
    "nahi aayi",
    "tabiyat",
    "leave",
    "off today",
)

SCRAP_KEYWORDS = (
    "oil stain",
    "oil lg",
    "oil lag",
    "oil gir",
    "tel lag",
    "tel gir",
    "stain",
    "daagh",
    "daag",
    "dagh",
    "khrab",
    "torn",
    "phat",
    "burn",
    "jali",
    "scrap",
    "ruined",
    "damaged",
    "damage",
    "spoiled",
)

REWORK_KEYWORDS = (
    "loose thread",
    "rework",
    "minor",
    "trim",
    "loose stitch",
    "button",
    "defect",
    "misalign",
)

PROGRESS_KEYWORDS = (
    "complete",
    "done",
    "mukammal",
    "ready",
    "bhej",
    "pass",
    "finished",
    "finish",
    "handoff",
    "hand over",
    "sealed",
)


class FloorEventParser(ABC):
    """Abstract interface for multimodal Roman Urdu / English floor event parsing."""

    @abstractmethod
    def parse(
        self,
        req: FloorEventRequest,
        state: WorkshopStateSnapshot,
    ) -> FloorEventParsed:
        """Parse a FloorEventRequest into structured FloorEventParsed."""


class BootstrapParser(ABC):
    """Abstract interface for Day-0 Digital Production Twin bootstrapping."""

    @abstractmethod
    def parse(
        self,
        req: BootstrapRequest,
        seed_snapshot: WorkshopStateSnapshot,
    ) -> WorkshopStateSnapshot:
        """Build an initial synthetic WorkshopStateSnapshot from chat/fixture input."""


def _match_worker_in_text(text: str, state: WorkshopStateSnapshot) -> str | None:
    lower_text = text.lower()
    # Try full worker names first (e.g. "Master Tariq"), then distinctive name tokens
    for worker in state.workers:
        if worker.name.lower() in lower_text:
            return worker.name
    for worker in state.workers:
        tokens = [t for t in worker.name.lower().split() if t not in ("master", "haji")]
        for token in tokens:
            if len(token) >= 3 and re.search(rf"\b{re.escape(token)}\b", lower_text):
                return worker.name
    return None


def _extract_order_code(text: str) -> str | None:
    match = ORDER_CODE_RE.search(text)
    if not match:
        return None
    return f"ORD-{match.group(1)}"


def _clamp_floor_qty(raw_value: int) -> int:
    """Clamp parsed piece counts safely against negative values and absurd typos."""
    if raw_value <= 0:
        return 0
    return min(raw_value, MAX_SANE_FLOOR_QTY)


def _extract_quantity(text: str) -> int:
    # Remove order references, dates/times, phones, and PKR amounts before scanning piece counts
    cleaned = ORDER_CODE_RE.sub(" ", text)
    cleaned = TIMESTAMP_OR_DATE_RE.sub(" ", cleaned)
    cleaned = CURRENCY_AMOUNT_RE.sub(" ", cleaned)
    unit_match = QTY_WITH_UNIT_RE.search(cleaned)
    if unit_match:
        return _clamp_floor_qty(int(unit_match.group(1)))
    generic_match = STANDALONE_QTY_RE.search(cleaned)
    if generic_match:
        return _clamp_floor_qty(int(generic_match.group(1)))
    return 0


def _detect_stage_to(text: str, default_station: ProductionStage) -> ProductionStage | None:
    lower = text.lower()
    if re.search(r"\bqc\b", lower) and any(
        kw in lower for kw in ("bhej", "send", "to qc", "handoff", "ready", "complete", "done")
    ):
        return ProductionStage.QC
    if "dispatch" in lower and any(
        kw in lower for kw in ("bhej", "send", "to dispatch", "handoff", "ready", "complete", "done", "pass")
    ):
        return ProductionStage.DISPATCH
    if "stitching" in lower and default_station == ProductionStage.CUTTING and any(
        kw in lower for kw in ("bhej", "send", "to stitching", "handoff")
    ):
        return ProductionStage.STITCHING
    return None


def _infer_order_from_context(
    state: WorkshopStateSnapshot,
    worker_name: str | None,
    station: ProductionStage,
) -> str | None:
    station_val = station.value if isinstance(station, ProductionStage) else str(station)
    active_orders = [o for o in state.orders if o.status != OrderStatus.COMPLETED.value]

    if worker_name:
        worker_obj = next(
            (w for w in state.workers if w.name.lower() == worker_name.lower()),
            None,
        )
        if worker_obj is not None:
            assigned = [
                o for o in active_orders if worker_obj.worker_id in o.assigned_worker_ids
            ]
            if assigned:
                return assigned[0].order_code

    at_station = [o for o in active_orders if o.current_stage == station_val]
    if at_station:
        return at_station[0].order_code

    return None


class DeterministicLocalParser(FloorEventParser, BootstrapParser):
    """Phase-1 deterministic regex/keyword parser for Roman Urdu & English updates."""

    def parse(
        self,
        req: FloorEventRequest | BootstrapRequest,
        state: WorkshopStateSnapshot,
    ) -> FloorEventParsed | WorkshopStateSnapshot:
        if isinstance(req, BootstrapRequest):
            return self.parse_bootstrap(req, state)
        return self.parse_floor_event(req, state)

    def parse_floor_event(
        self,
        req: FloorEventRequest,
        state: WorkshopStateSnapshot,
    ) -> FloorEventParsed:
        raw_text = (req.text or "").strip()
        transcript: str | None = None
        if not raw_text and req.audio_s3_key:
            transcript = f"Voice update uploaded ({req.audio_s3_key})"
            raw_text = transcript

        lower_text = raw_text.lower()
        station = (
            req.station
            if isinstance(req.station, ProductionStage)
            else ProductionStage(str(req.station))
        )

        # Match worker mentioned in message body first, then fall back to submitted_by
        worker_name = _match_worker_in_text(raw_text, state) or req.submitted_by
        explicit_order_code = _extract_order_code(raw_text)

        machine_down = any(kw in lower_text for kw in MACHINE_DOWN_KEYWORDS)
        worker_absent = any(kw in lower_text for kw in ABSENT_KEYWORDS)

        has_scrap = any(kw in lower_text for kw in SCRAP_KEYWORDS)
        has_rework = any(kw in lower_text for kw in REWORK_KEYWORDS)
        has_defect_image = bool(req.image_s3_key) and not any(
            kw in lower_text for kw in PROGRESS_KEYWORDS
        )
        has_progress_keyword = any(kw in lower_text for kw in PROGRESS_KEYWORDS)
        qty = _extract_quantity(raw_text)
        stage_to_hint = _detect_stage_to(raw_text, station)

        has_operational_signal = any(
            (
                machine_down,
                worker_absent,
                has_scrap,
                has_rework,
                has_defect_image,
                has_progress_keyword,
                qty > 0,
                stage_to_hint is not None,
            )
        )
        order_code = explicit_order_code or (
            _infer_order_from_context(state, worker_name, station)
            if has_operational_signal
            else None
        )

        defect_assessment: DefectAssessment | None = None
        good_qty = 0

        if has_scrap or has_rework or has_defect_image:
            severity = (
                DefectSeverity.SCRAP
                if (has_scrap or has_defect_image)
                else DefectSeverity.REWORKABLE
            )
            defect_qty = qty if qty > 0 else 1

            if any(
                kw in lower_text
                for kw in ("oil stain", "stain", "oil lg", "oil lag", "oil gir", "tel lag", "tel gir", "daagh", "daag", "dagh")
            ):
                defect_type = "machine_oil_stain"
            elif "torn" in lower_text or "phat" in lower_text:
                defect_type = "torn_seam"
            elif "loose thread" in lower_text:
                defect_type = "loose_embroidery_thread"
            else:
                defect_type = "production_defect"

            extra_sku: str | None = None
            extra_qty = 0.0
            if severity == DefectSeverity.SCRAP:
                default_sku, per_piece = ORDER_DEFAULT_MATERIAL_MAP.get(
                    order_code or "",
                    ("MAT-01", 0.75),
                )
                extra_sku = default_sku
                extra_qty = round(defect_qty * per_piece, 2)

            preview_url = (
                f"{settings.LOCAL_BASE_URL}/api/local-upload/{req.image_s3_key}"
                if req.image_s3_key
                else None
            )

            defect_assessment = DefectAssessment(
                severity=severity,
                defect_qty=defect_qty,
                defect_type=defect_type,
                extra_material_sku=extra_sku,
                extra_material_qty=extra_qty,
                image_s3_key=req.image_s3_key,
                image_preview_url=preview_url,
                confidence=0.93 if severity == DefectSeverity.SCRAP else 0.88,
                notes=(
                    "Parsed deterministically via Phase-1 local triage parser."
                ),
            )
        elif not worker_absent and not machine_down and (
            qty > 0 or has_progress_keyword
        ):
            good_qty = qty

        stage_to = stage_to_hint
        if stage_to is None and good_qty > 0:
            stage_to = station

        return FloorEventParsed(
            event_id=f"evt-{uuid4().hex[:10]}",
            raw_text=req.text,
            transcript=transcript,
            station=station,
            submitted_by=req.submitted_by,
            order_code=order_code,
            stage_from=station,
            stage_to=stage_to or station,
            good_qty=good_qty,
            defect_assessment=defect_assessment,
            worker_name=worker_name,
            machine_down=machine_down,
            worker_absent=worker_absent,
            created_at=now_pkt_iso(),
        )

    def parse_bootstrap(
        self,
        req: BootstrapRequest,
        seed_snapshot: WorkshopStateSnapshot,
    ) -> WorkshopStateSnapshot:
        """Build Day-0 snapshot from the sample fixture or uploaded chat text."""
        snapshot = seed_snapshot.model_copy(deep=True)
        snapshot.is_synthetic_data = True
        snapshot.last_updated = now_pkt_iso()

        if req.use_sample_fixture or not req.chat_text or not req.chat_text.strip():
            return snapshot

        # If custom chat text is provided, keep calibrated synthetic baseline and
        # append a concise note reflecting any mentioned order codes.
        mentioned_codes = {
            f"ORD-{match.group(1)}" for match in ORDER_CODE_RE.finditer(req.chat_text)
        }
        if mentioned_codes:
            for order in snapshot.orders:
                if order.order_code in mentioned_codes:
                    if "[Bootstrapped from chat export]" not in order.notes:
                        order.notes = f"{order.notes} [Bootstrapped from chat export]".strip()

        return snapshot
