"""Day-0 Digital Production Twin Bootstrap Parser (`us.amazon.nova-2-lite-v1:0`).

Supports all 3 `BootstrapRequest` modes:
1. `use_sample_fixture=True` -> loads `agents/fixtures/al_faisal_chat_export.txt`
2. `chat_text` -> pasted or uploaded WhatsApp `.txt` export
3. `image_s3_key` -> handwritten Urdu/English order register (*parchi*) photo via Vision

Enforces Hackathon Synthetic Data Compliance (`is_synthetic_data=True` and
synthetic `+92-300-0000XXX` phone normalization) on every extracted snapshot.
"""

from __future__ import annotations

import json
import logging
import re
from datetime import datetime, timedelta
from typing import Any

from pydantic import AliasChoices, BaseModel, ConfigDict, Field, field_validator

from agents.app.config import Settings, settings as default_settings
from agents.app.services.bedrock_client import BedrockClient, BedrockExtractionError
from agents.app.services.fallback_parser import (
    BootstrapParser,
    DeterministicLocalParser,
)
from agents.app.services.media_loader import MediaLoader, detect_image_format
from agents.app.services.state_repo import (
    DEFAULT_WORKSHOP_NAME,
    PKT,
    compute_pkr_at_risk,
    now_pkt_iso,
)
from contracts.schemas import (
    SYNTHETIC_PHONE_PATTERN,
    BootstrapRequest,
    MaterialStock,
    Order,
    OrderStatus,
    ProductionStage,
    Worker,
    WorkshopStateSnapshot,
)

logger = logging.getLogger(__name__)

SYNTHETIC_PHONE_RE = re.compile(SYNTHETIC_PHONE_PATTERN)

BOOTSTRAP_SYSTEM_PROMPT = """You are the Day-0 Digital Production Twin Bootstrap Agent for Karkhana Pulse, an AI floor manager for a Pakistani garment micro-factory.

Extract the initial workshop state (active orders, karigars/workers, and raw material stock) from a WhatsApp group chat export (Roman Urdu / Urdu / English) OR a photo of a handwritten workshop order register (parchi).

CRITICAL RULES:
1. Return ONLY a single valid JSON object matching the exact requested schema. No markdown fences, no commentary.
2. Canonical enums ONLY:
   - stage/station: "CUTTING" | "STITCHING" | "QC" | "DISPATCH"
   - order status: "ON_TRACK" | "AT_RISK" | "DELAYED" | "COMPLETED"
3. Use canonical IDs where present (ORD-401..ORD-406, W-01..W-08, MAT-01..MAT-05), or generate clean sequential IDs if bootstrapping a new workshop.
4. Preserve exact quantities, deadlines (ISO-8601 +05:00 computed relative to CURRENT_DATETIME_PKT when a note says "Due in 3 days", "tomorrow", "kal", or "in 48 hours"), piece rates, overtime hourly rates, late penalties ("Late Penalty", "Penalty", "Jurmana"), unit prices, and stock reorder thresholds mentioned in the source.
5. Strip currency labels ("Rs", "PKR") and commas ("16,000" -> 16000) when outputting numeric fields. If both Total Price and Quantity are given without Unit Price, compute unit_price_pkr = round(total_price / quantity).
6. For relative deadlines (e.g. "Due in 3 days"), ALWAYS populate `due_in_days` (e.g. 3) AND compute `deadline_iso` from CURRENT_DATETIME_PKT.
7. Never invent real personal phone numbers; use synthetic test numbers matching "+92-300-0000XXX"."""


def _coerce_pkr_int(value: Any, default: int = 0) -> int:
    if value is None or isinstance(value, bool):
        return default
    if isinstance(value, (int, float)):
        return max(0, int(round(value)))
    cleaned = re.sub(r"[^0-9.\-]+", "", str(value).replace(",", ""))
    if not cleaned:
        return default
    try:
        return max(0, int(round(float(cleaned))))
    except ValueError:
        return default


def _coerce_opt_float(value: Any) -> float | None:
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return float(value)
    cleaned = re.sub(r"[^0-9.\-]+", "", str(value).replace(",", ""))
    if not cleaned:
        return None
    try:
        return float(cleaned)
    except ValueError:
        return None


class _LlmOrderDraft(BaseModel):
    model_config = ConfigDict(extra="ignore", use_enum_values=True, populate_by_name=True)

    order_id: str | None = Field(default=None, validation_alias=AliasChoices("order_id", "orderId"))
    order_code: str = Field(default="ORD-401", validation_alias=AliasChoices("order_code", "orderCode"))
    client_name: str = Field(
        default="Export Client (Synthetic)",
        validation_alias=AliasChoices("client_name", "clientName"),
    )
    product_name: str = Field(
        default="Garment Batch",
        validation_alias=AliasChoices("product_name", "productName"),
    )
    total_qty: int = Field(default=100, ge=1, validation_alias=AliasChoices("total_qty", "totalQty"))
    completed_qty: int = Field(
        default=0, ge=0, validation_alias=AliasChoices("completed_qty", "completedQty")
    )
    defect_qty: int = Field(default=0, ge=0, validation_alias=AliasChoices("defect_qty", "defectQty"))
    current_stage: ProductionStage = Field(
        default=ProductionStage.STITCHING,
        validation_alias=AliasChoices("current_stage", "currentStage"),
    )
    status: OrderStatus = OrderStatus.ON_TRACK
    deadline_iso: str = Field(
        default="",
        validation_alias=AliasChoices("deadline_iso", "deadlineIso"),
    )
    due_in_days: float | None = Field(
        default=None,
        validation_alias=AliasChoices("due_in_days", "dueInDays"),
    )
    due_in_hours: float | None = Field(
        default=None,
        validation_alias=AliasChoices("due_in_hours", "dueInHours"),
    )
    late_penalty_pkr: int = Field(
        default=0,
        ge=0,
        validation_alias=AliasChoices("late_penalty_pkr", "latePenaltyPkr", "late_penalty", "penalty"),
    )
    unit_price_pkr: int = Field(
        default=1000,
        ge=0,
        validation_alias=AliasChoices("unit_price_pkr", "unitPricePkr", "unit_price"),
    )
    assigned_worker_ids: list[str] = Field(
        default_factory=list,
        validation_alias=AliasChoices("assigned_worker_ids", "assignedWorkerIds"),
    )
    estimated_hours_remaining: float = Field(
        default=8.0,
        ge=0.0,
        validation_alias=AliasChoices("estimated_hours_remaining", "estimatedHoursRemaining"),
    )
    notes: str = ""

    @field_validator("total_qty", mode="before")
    @classmethod
    def _parse_total_qty(cls, v: Any) -> int:
        return max(1, _coerce_pkr_int(v, default=100))

    @field_validator("completed_qty", "defect_qty", "late_penalty_pkr", "unit_price_pkr", mode="before")
    @classmethod
    def _parse_non_neg_ints(cls, v: Any) -> int:
        return _coerce_pkr_int(v, default=0)

    @field_validator("due_in_days", "due_in_hours", mode="before")
    @classmethod
    def _parse_relative_due(cls, v: Any) -> float | None:
        val = _coerce_opt_float(v)
        return val if (val is not None and val >= 0) else None


class _LlmWorkerDraft(BaseModel):
    model_config = ConfigDict(extra="ignore", use_enum_values=True)

    worker_id: str | None = None
    name: str
    role: str = "Karigar"
    station: ProductionStage = ProductionStage.STITCHING
    piece_rate_pkr: int = Field(default=180, ge=0)
    overtime_hourly_pkr: int = Field(default=400, ge=0)
    pieces_completed_today: int = Field(default=0, ge=0)
    accrued_wage_pkr: int = Field(default=0, ge=0)
    pending_rework_hold_pkr: int = Field(default=0, ge=0)
    is_available: bool = True
    phone_synthetic: str | None = None


class _LlmStockDraft(BaseModel):
    model_config = ConfigDict(extra="ignore")

    sku: str
    name: str
    unit: str = "meters"
    current_qty: float = Field(default=20.0, ge=0.0)
    reorder_threshold: float = Field(default=10.0, ge=0.0)
    unit_cost_pkr: int = Field(default=500, ge=0)
    supplier_name: str = "Local Textile Supplier (Synthetic)"
    supplier_phone_synthetic: str | None = None


class LlmBootstrapExtraction(BaseModel):
    """Lenient pre-sanitization extraction model for Bedrock Day-0 bootstrap."""

    model_config = ConfigDict(extra="ignore")

    workshop_name: str | None = None
    orders: list[_LlmOrderDraft] = Field(default_factory=list)
    workers: list[_LlmWorkerDraft] = Field(default_factory=list)
    stock: list[_LlmStockDraft] = Field(default_factory=list)
    pkr_saved_today: int = Field(default=0, ge=0)


def _ensure_synthetic_phone(raw_phone: str | None, fallback_suffix: int) -> str:
    """Guarantee strict compliance with `+92-300-0000XXX` synthetic phone guardrail."""
    if raw_phone and SYNTHETIC_PHONE_RE.match(raw_phone.strip()):
        return raw_phone.strip()
    suffix = fallback_suffix % 1000
    return f"+92-300-0000{suffix:03d}"


def _sanitize_bootstrap_snapshot(
    extraction: LlmBootstrapExtraction,
    seed_snapshot: WorkshopStateSnapshot,
) -> WorkshopStateSnapshot:
    """Convert raw LLM extraction into a strictly compliant `WorkshopStateSnapshot`."""
    workshop_name = (extraction.workshop_name or "").strip() or seed_snapshot.workshop_name or DEFAULT_WORKSHOP_NAME
    if "synthetic" not in workshop_name.lower():
        workshop_name = f"{workshop_name} (Synthetic Data)"

    workers: list[Worker] = []
    for idx, w in enumerate(extraction.workers):
        wid = (w.worker_id or "").strip() or f"W-{idx + 1:02d}"
        workers.append(
            Worker(
                worker_id=wid,
                name=w.name.strip() or f"Karigar {idx + 1}",
                role=w.role.strip() or "Karigar",
                station=ProductionStage(str(w.station)),
                piece_rate_pkr=w.piece_rate_pkr,
                overtime_hourly_pkr=w.overtime_hourly_pkr,
                pieces_completed_today=w.pieces_completed_today,
                accrued_wage_pkr=w.accrued_wage_pkr,
                pending_rework_hold_pkr=w.pending_rework_hold_pkr,
                is_available=w.is_available,
                phone_synthetic=_ensure_synthetic_phone(w.phone_synthetic, 101 + idx),
            )
        )

    orders: list[Order] = []
    for idx, o in enumerate(extraction.orders):
        code = o.order_code.strip().upper()
        if not code.startswith("ORD-"):
            digits = re.sub(r"[^0-9]", "", code)
            code = f"ORD-{digits}" if digits else f"ORD-{401 + idx}"
        oid = (o.order_id or "").strip() or f"order-{code.split('-')[-1].lower()}"
        completed = min(o.completed_qty, o.total_qty)

        now_pkt = datetime.now(PKT).replace(microsecond=0)
        resolved_deadline = (o.deadline_iso or "").strip()
        if o.due_in_days is not None or o.due_in_hours is not None:
            delta = timedelta(days=o.due_in_days or 0.0, hours=o.due_in_hours or 0.0)
            resolved_deadline = (now_pkt + delta).isoformat()
        elif not resolved_deadline:
            resolved_deadline = (now_pkt + timedelta(days=3)).isoformat()
        else:
            # Guard against stale training-cutoff year hallucinations (e.g. 2024)
            try:
                parsed_dt = datetime.fromisoformat(resolved_deadline.replace("Z", "+00:00"))
                if parsed_dt.year < now_pkt.year:
                    resolved_deadline = (now_pkt + timedelta(days=3)).isoformat()
            except ValueError:
                resolved_deadline = (now_pkt + timedelta(days=3)).isoformat()

        orders.append(
            Order(
                order_id=oid,
                order_code=code,
                client_name=o.client_name.strip() or "Export Client (Synthetic)",
                product_name=o.product_name.strip() or "Garment Batch",
                total_qty=o.total_qty,
                completed_qty=completed,
                defect_qty=o.defect_qty,
                current_stage=ProductionStage(str(o.current_stage)),
                status=OrderStatus(str(o.status)),
                deadline_iso=resolved_deadline,
                late_penalty_pkr=o.late_penalty_pkr,
                unit_price_pkr=o.unit_price_pkr,
                assigned_worker_ids=list(o.assigned_worker_ids),
                estimated_hours_remaining=o.estimated_hours_remaining,
                notes=o.notes,
            )
        )

    stock: list[MaterialStock] = []
    for idx, s in enumerate(extraction.stock):
        sku = s.sku.strip().upper() or f"MAT-{idx + 1:02d}"
        stock.append(
            MaterialStock(
                sku=sku,
                name=s.name.strip() or f"Material {sku}",
                unit=s.unit.strip() or "meters",
                current_qty=s.current_qty,
                reorder_threshold=s.reorder_threshold,
                unit_cost_pkr=s.unit_cost_pkr,
                supplier_name=s.supplier_name.strip() or "Textile Supplier (Synthetic)",
                supplier_phone_synthetic=_ensure_synthetic_phone(
                    s.supplier_phone_synthetic, 201 + idx
                ),
            )
        )

    # Preserve baseline entities if a partial parchi photo only had orders (e.g. register page)
    if not orders:
        orders = [o.model_copy(deep=True) for o in seed_snapshot.orders]
    if not workers:
        workers = [w.model_copy(deep=True) for w in seed_snapshot.workers]
    if not stock:
        stock = [s.model_copy(deep=True) for s in seed_snapshot.stock]

    return WorkshopStateSnapshot(
        workshop_name=workshop_name,
        is_synthetic_data=True,
        orders=orders,
        workers=workers,
        stock=stock,
        pending_approvals=[],
        resolved_approvals=[],
        floor_events=[],
        pkr_saved_today=extraction.pkr_saved_today,
        pkr_at_risk=compute_pkr_at_risk(orders),
        last_updated=now_pkt_iso(),
    )


class BedrockBootstrapParser(BootstrapParser):
    """Multimodal Day-0 Bootstrap Parser powered by Amazon Bedrock Nova 2 Lite."""

    def __init__(
        self,
        app_settings: Settings | None = None,
        bedrock_client: BedrockClient | None = None,
        media_loader: MediaLoader | None = None,
        fallback_parser: BootstrapParser | None = None,
    ) -> None:
        self._settings = app_settings or default_settings
        self._bedrock = bedrock_client
        self._media_loader = media_loader or MediaLoader(app_settings=self._settings)
        self._fallback_parser = fallback_parser or DeterministicLocalParser()
        self.last_trace: dict[str, Any] | None = None

    def _get_bedrock(self) -> BedrockClient:
        if self._bedrock is None:
            self._bedrock = BedrockClient(app_settings=self._settings)
        return self._bedrock

    def _resolve_chat_text(self, req: BootstrapRequest) -> str | None:
        if req.use_sample_fixture:
            path = self._settings.CHAT_FIXTURE_PATH
            if path.is_file():
                return path.read_text(encoding="utf-8")
        if req.chat_text and req.chat_text.strip():
            return req.chat_text.strip()
        return None

    def parse(
        self,
        req: BootstrapRequest,
        seed_snapshot: WorkshopStateSnapshot,
    ) -> WorkshopStateSnapshot:
        """Build an initial synthetic WorkshopStateSnapshot from chat/fixture/parchi image."""
        if self._settings.LLM_MODE != "bedrock":
            self.last_trace = {"node": "bootstrap_parser", "mode": "local_fallback"}
            return self._fallback_parser.parse(req, seed_snapshot)

        chat_text = self._resolve_chat_text(req)
        image_bytes: bytes | None = None
        image_format = "jpeg"
        if req.image_s3_key:
            image_bytes = self._media_loader.load_bytes(req.image_s3_key)
            image_format = detect_image_format(req.image_s3_key, image_bytes)

        if not chat_text and not image_bytes:
            self.last_trace = {"node": "bootstrap_parser", "mode": "fallback_empty_input"}
            return self._fallback_parser.parse(req, seed_snapshot)

        schema_json = json.dumps(
            LlmBootstrapExtraction.model_json_schema(), ensure_ascii=False
        )
        source_sections: list[str] = []
        if chat_text:
            source_sections.append(f"WHATSAPP CHAT EXPORT:\n{chat_text}")
        if image_bytes:
            source_sections.append(
                "HANDWRITTEN REGISTER (PARCHI) IMAGE ATTACHED: "
                "Read EVERY line carefully including cursive handwriting for product name, "
                "order code, client name, quantity, Total Price, Unit Price, relative due date "
                "(e.g. 'Due in 3 days' -> set due_in_days=3 and compute deadline_iso from "
                "CURRENT_DATETIME_PKT), Late Penalty / Penalty / Jurmana (e.g. 'Late Penalty 16,000' "
                "-> late_penalty_pkr=16000), workers, and raw material stock."
            )

        current_pkt = now_pkt_iso()
        user_prompt = (
            f"CURRENT_DATETIME_PKT: {current_pkt}\n\n"
            + "\n\n".join(source_sections)
            + "\n\nExtract the complete Day-0 workshop state and return ONLY valid JSON "
            f"matching this schema:\n{schema_json}"
        )

        try:
            bedrock = self._get_bedrock()
            extraction, meta = bedrock.converse_json_with_metadata(
                system_prompt=BOOTSTRAP_SYSTEM_PROMPT,
                user_prompt=user_prompt,
                response_model=LlmBootstrapExtraction,
                image_bytes=image_bytes,
                image_format=image_format,
                temperature=0.1,
                max_tokens=3000,
            )
            snapshot = _sanitize_bootstrap_snapshot(extraction, seed_snapshot)
            self.last_trace = {
                "node": "bootstrap_parser",
                "mode": "bedrock",
                "modelId": meta.model_id,
                "latencyMs": meta.latency_ms,
                "inputTokens": meta.input_tokens,
                "outputTokens": meta.output_tokens,
                "attempts": meta.attempts,
                "repaired": meta.repaired,
                "hasImage": bool(image_bytes),
                "hasChatText": bool(chat_text),
            }
            return snapshot
        except BedrockExtractionError as exc:
            if not self._settings.BEDROCK_FALLBACK_ON_ERROR:
                raise
            logger.warning(
                "BedrockBootstrapParser failed; falling back to local seed parser: %s",
                exc,
            )
            self.last_trace = {
                "node": "bootstrap_parser",
                "mode": "bedrock_fallback_local",
                "error": str(exc),
            }
            return self._fallback_parser.parse(req, seed_snapshot)
