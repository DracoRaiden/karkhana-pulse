"""Agent 1 — Multimodal Floor Intake & Vision QC (`us.amazon.nova-2-lite-v1:0`).

Parses code-mixed Urdu, Roman Urdu, English text/voice transcripts, and fabric
defect photos into a strictly validated `FloorEventParsed` contract without
performing any financial or schedule math.
"""

from __future__ import annotations

import json
import logging
import re
from typing import Any
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field

from agents.app.config import Settings, settings as default_settings
from agents.app.engines.wage_stock_engine import ORDER_DEFAULT_MATERIAL_MAP
from agents.app.services.bedrock_client import BedrockClient, BedrockExtractionError
from agents.app.services.fallback_parser import (
    MAX_SANE_FLOOR_QTY,
    DeterministicLocalParser,
    FloorEventParser,
)
from agents.app.services.state_repo import now_pkt_iso
from contracts.schemas import (
    DefectAssessment,
    DefectSeverity,
    FloorEventParsed,
    FloorEventRequest,
    ProductionStage,
    WorkshopStateSnapshot,
)

logger = logging.getLogger(__name__)

DIGITS_ORDER_RE = re.compile(r"^(?:ORD[-\s]?)?(\d{3,4})$", re.IGNORECASE)

INTAKE_SYSTEM_PROMPT = """You are Agent 1 (Multimodal Floor Intake & Vision QC) for Karkhana Pulse, an AI floor manager for a Pakistani export garment micro-factory.

Your ONLY job is to extract structured operational facts from messy code-mixed Urdu, Roman Urdu, English text/transcripts, and optional fabric/garment defect photos.

CRITICAL RULES:
1. Return ONLY a single valid JSON object matching the exact requested schema. No markdown fences, no commentary.
2. NEVER calculate wages, penalties, ETAs, or rupee totals — downstream deterministic engines handle all math.
3. Resolve fuzzy references using the live Workshop Context:
   - "402", "Order 402", "polo shirts" -> "ORD-402"
   - "Tariq", "Master Tariq" -> "Master Tariq"
   - "Kamran" -> "Kamran"
4. Vision QC & Defect Severity Calibration:
   - SCRAP: irreversible defects requiring replacement fabric/trims (machine oil stain, ink, burn, torn fabric/seam, large cut). Set `defect_severity="SCRAP"`, count `defect_qty`, and ground `extra_material_sku` against the live SKU catalog (e.g. "MAT-01" for ORD-402 Navy Cotton Polo Shirts at ~0.75 meters/piece, "MAT-02" for ORD-401 fleece hoodies at ~1.2 meters/piece).
   - REWORKABLE: minor fixable issues (loose thread, loose stitch, minor embroidery flaw, missing button) that do NOT consume replacement fabric (`extra_material_qty=0.0`).
   - NONE: normal progress updates, batch handoffs, machine-only or absence-only reports with no damaged units.
5. For normal completed batch updates (e.g., "40 hoodies complete kar di, QC bhej rahe hain"), set `good_qty`, `stage_from`, `stage_to`, and keep `defect_severity="NONE"`.
6. Set `machine_down=true` for machine jam/breakdown/oil seal failure; set `worker_absent=true` for fever/bukhar/chutti/sick/absent."""


class LlmFloorExtraction(BaseModel):
    """Strict internal Pydantic v2 extraction schema for Agent 1 Bedrock Converse."""

    model_config = ConfigDict(extra="ignore", use_enum_values=True)

    order_code: str | None = None
    stage_from: ProductionStage | None = None
    stage_to: ProductionStage | None = None
    good_qty: int = Field(default=0, ge=0)
    worker_name: str | None = None
    machine_down: bool = False
    worker_absent: bool = False
    defect_severity: DefectSeverity = DefectSeverity.NONE
    defect_qty: int = Field(default=0, ge=0)
    defect_type: str | None = None
    extra_material_sku: str | None = None
    extra_material_qty: float = Field(default=0.0, ge=0.0)
    confidence: float = Field(default=0.88, ge=0.0, le=1.0)
    notes: str = ""


def _build_compact_workshop_context(state: WorkshopStateSnapshot) -> str:
    """Build a concise workshop reference table so Bedrock grounds fuzzy names accurately."""
    orders_lines = [
        (
            f"- {o.order_code}: {o.product_name} ({o.client_name}) | stage={o.current_stage} "
            f"| progress={o.completed_qty}/{o.total_qty} | workers={','.join(o.assigned_worker_ids)} "
            f"| default_sku={ORDER_DEFAULT_MATERIAL_MAP.get(o.order_code, ('N/A', 0))[0]}"
        )
        for o in state.orders
    ]
    workers_lines = [
        f"- {w.worker_id}: {w.name} ({w.role}, station={w.station}, available={w.is_available})"
        for w in state.workers
    ]
    stock_lines = [
        f"- {s.sku}: {s.name} ({s.current_qty:g} {s.unit}, threshold={s.reorder_threshold:g} {s.unit})"
        for s in state.stock
    ]
    return (
        "ACTIVE ORDERS:\n"
        + ("\n".join(orders_lines) or "- none")
        + "\n\nWORKERS (KARIGARS):\n"
        + ("\n".join(workers_lines) or "- none")
        + "\n\nMATERIAL STOCK CATALOG:\n"
        + ("\n".join(stock_lines) or "- none")
    )


def _normalize_order_code(raw_code: str | None) -> str | None:
    if not raw_code or not raw_code.strip():
        return None
    cleaned = raw_code.strip().upper()
    match = DIGITS_ORDER_RE.match(cleaned)
    if match:
        return f"ORD-{match.group(1)}"
    return cleaned


def _normalize_worker_name(
    raw_name: str | None,
    state: WorkshopStateSnapshot,
    fallback_submitted_by: str,
) -> str | None:
    if raw_name and raw_name.strip():
        needle = raw_name.strip().lower()
        for worker in state.workers:
            if worker.name.lower() == needle:
                return worker.name
        for worker in state.workers:
            w_lower = worker.name.lower()
            if needle in w_lower or w_lower in needle:
                return worker.name
        return raw_name.strip()
    return fallback_submitted_by


def _normalize_sku(
    raw_sku: str | None,
    order_code: str | None,
    severity: str,
    state: WorkshopStateSnapshot,
) -> str | None:
    known_skus = {s.sku.upper(): s.sku for s in state.stock}
    if raw_sku and raw_sku.strip():
        candidate = raw_sku.strip().upper()
        if candidate in known_skus:
            return known_skus[candidate]
    if severity == DefectSeverity.SCRAP.value and order_code:
        default_sku, _ = ORDER_DEFAULT_MATERIAL_MAP.get(order_code, ("MAT-01", 0.75))
        return default_sku
    return raw_sku.strip().upper() if raw_sku and raw_sku.strip() else None


class IntakeAgent:
    """Agent 1: Multimodal Floor Event Intake & Vision QC."""

    def __init__(
        self,
        app_settings: Settings | None = None,
        bedrock_client: BedrockClient | None = None,
        fallback_parser: FloorEventParser | None = None,
    ) -> None:
        self._settings = app_settings or default_settings
        self._bedrock = bedrock_client
        self._fallback_parser = fallback_parser or DeterministicLocalParser()

    def _get_bedrock(self) -> BedrockClient:
        if self._bedrock is None:
            self._bedrock = BedrockClient(app_settings=self._settings)
        return self._bedrock

    def _run_fallback(
        self,
        req: FloorEventRequest,
        state: WorkshopStateSnapshot,
        *,
        transcript: str | None,
        image_preview_url: str | None,
    ) -> FloorEventParsed:
        effective_text = req.text if (req.text and req.text.strip()) else transcript
        effective_req = req.model_copy(update={"text": effective_text})
        parsed = self._fallback_parser.parse(effective_req, state)
        # Preserve original raw_text and explicit transcript cleanly
        parsed.raw_text = req.text
        if transcript:
            parsed.transcript = transcript
        if parsed.defect_assessment is not None and image_preview_url:
            parsed.defect_assessment.image_preview_url = image_preview_url
        return parsed

    def _to_floor_event_parsed(
        self,
        extraction: LlmFloorExtraction,
        req: FloorEventRequest,
        state: WorkshopStateSnapshot,
        *,
        transcript: str | None,
        image_preview_url: str | None,
    ) -> FloorEventParsed:
        station = (
            req.station
            if isinstance(req.station, ProductionStage)
            else ProductionStage(str(req.station))
        )
        order_code = _normalize_order_code(extraction.order_code)
        worker_name = _normalize_worker_name(
            extraction.worker_name, state, req.submitted_by
        )
        severity_val = (
            extraction.defect_severity.value
            if isinstance(extraction.defect_severity, DefectSeverity)
            else str(extraction.defect_severity)
        )

        defect_assessment: DefectAssessment | None = None
        if severity_val != DefectSeverity.NONE.value or extraction.defect_qty > 0:
            effective_severity = (
                DefectSeverity.REWORKABLE.value
                if severity_val == DefectSeverity.NONE.value
                else severity_val
            )
            defect_qty = min(
                MAX_SANE_FLOOR_QTY,
                extraction.defect_qty if extraction.defect_qty > 0 else 1,
            )
            extra_sku = _normalize_sku(
                extraction.extra_material_sku, order_code, effective_severity, state
            )
            extra_qty = min(5000.0, max(0.0, float(extraction.extra_material_qty or 0.0)))
            if effective_severity == DefectSeverity.SCRAP.value and extra_qty <= 0.0:
                _, per_piece = ORDER_DEFAULT_MATERIAL_MAP.get(
                    order_code or "", ("MAT-01", 0.75)
                )
                extra_qty = round(defect_qty * per_piece, 2)

            defect_assessment = DefectAssessment(
                severity=DefectSeverity(effective_severity),
                defect_qty=defect_qty,
                defect_type=extraction.defect_type or "production_defect",
                extra_material_sku=extra_sku,
                extra_material_qty=round(extra_qty, 2),
                image_s3_key=req.image_s3_key,
                image_preview_url=image_preview_url,
                confidence=extraction.confidence,
                notes=extraction.notes or "Extracted via Bedrock Nova 2 Lite multimodal intake.",
            )

        stage_from = (
            ProductionStage(str(extraction.stage_from))
            if extraction.stage_from
            else station
        )
        stage_to = (
            ProductionStage(str(extraction.stage_to))
            if extraction.stage_to
            else station
        )

        return FloorEventParsed(
            event_id=f"evt-{uuid4().hex[:10]}",
            raw_text=req.text,
            transcript=transcript,
            station=station,
            submitted_by=req.submitted_by,
            order_code=order_code,
            stage_from=stage_from,
            stage_to=stage_to,
            good_qty=min(MAX_SANE_FLOOR_QTY, max(0, extraction.good_qty)),
            defect_assessment=defect_assessment,
            worker_name=worker_name,
            machine_down=extraction.machine_down,
            worker_absent=extraction.worker_absent,
            created_at=now_pkt_iso(),
        )

    def run(
        self,
        req: FloorEventRequest,
        state: WorkshopStateSnapshot,
        *,
        transcript: str | None = None,
        image_bytes: bytes | None = None,
        image_format: str = "jpeg",
        image_preview_url: str | None = None,
    ) -> tuple[FloorEventParsed, dict[str, Any]]:
        """Execute Agent 1 and return `(FloorEventParsed, trace_metadata)`."""
        if self._settings.LLM_MODE != "bedrock":
            parsed = self._run_fallback(
                req,
                state,
                transcript=transcript,
                image_preview_url=image_preview_url,
            )
            return parsed, {
                "node": "intake_agent",
                "mode": "local_fallback",
                "hasImage": bool(image_bytes),
                "hasTranscript": bool(transcript),
            }

        context_block = _build_compact_workshop_context(state)
        schema_json = json.dumps(LlmFloorExtraction.model_json_schema(), ensure_ascii=False)
        station_val = (
            req.station.value
            if isinstance(req.station, ProductionStage)
            else str(req.station)
        )
        user_prompt = (
            f"WORKSHOP CONTEXT:\n{context_block}\n\n"
            f"FLOOR EVENT INPUT:\n"
            f"- station: {station_val}\n"
            f"- submitted_by: {req.submitted_by}\n"
            f"- raw_text: {req.text or '(none)'}\n"
            f"- voice_transcript: {transcript or '(none)'}\n"
            f"- image_attached: {'YES (analyze fabric/garment defect visually)' if image_bytes else 'NO'}\n\n"
            f"Return ONLY valid JSON matching this schema:\n{schema_json}"
        )

        try:
            bedrock = self._get_bedrock()
            extraction, meta = bedrock.converse_json_with_metadata(
                system_prompt=INTAKE_SYSTEM_PROMPT,
                user_prompt=user_prompt,
                response_model=LlmFloorExtraction,
                image_bytes=image_bytes,
                image_format=image_format,
                temperature=0.1,
                max_tokens=1000,
            )
            parsed = self._to_floor_event_parsed(
                extraction,
                req,
                state,
                transcript=transcript,
                image_preview_url=image_preview_url,
            )
            return parsed, {
                "node": "intake_agent",
                "mode": "bedrock",
                "modelId": meta.model_id,
                "latencyMs": meta.latency_ms,
                "inputTokens": meta.input_tokens,
                "outputTokens": meta.output_tokens,
                "attempts": meta.attempts,
                "repaired": meta.repaired,
                "hasImage": bool(image_bytes),
            }
        except BedrockExtractionError as exc:
            if not self._settings.BEDROCK_FALLBACK_ON_ERROR:
                raise
            logger.warning(
                "IntakeAgent Bedrock call failed; falling back to local parser: %s",
                exc,
            )
            parsed = self._run_fallback(
                req,
                state,
                transcript=transcript,
                image_preview_url=image_preview_url,
            )
            return parsed, {
                "node": "intake_agent",
                "mode": "bedrock_fallback_local",
                "error": str(exc),
                "hasImage": bool(image_bytes),
            }

    def parse(
        self,
        req: FloorEventRequest,
        state: WorkshopStateSnapshot,
        *,
        transcript: str | None = None,
        image_bytes: bytes | None = None,
        image_format: str = "jpeg",
        image_preview_url: str | None = None,
    ) -> FloorEventParsed:
        """Convenience wrapper returning only `FloorEventParsed`."""
        parsed, _ = self.run(
            req,
            state,
            transcript=transcript,
            image_bytes=image_bytes,
            image_format=image_format,
            image_preview_url=image_preview_url,
        )
        return parsed
