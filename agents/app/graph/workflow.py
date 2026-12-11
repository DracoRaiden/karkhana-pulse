"""LangGraph 1.x Multi-Agent StateGraph for Karkhana Pulse Floor Events.

Pipeline Architecture (Zero LLM Math Mutation):
    START
      -> ingest_media          (MediaLoader + SpeechToTextService)
      -> intake_agent          (Agent 1: Bedrock Nova 2 Lite multimodal or local fallback)
      -> deterministic_engines (Phase 1 pure-Python Ripple, Wage/Stock, Profit Shield)
      -> recovery_comms_agent  (Agent 3: Single batched bilingual prose polisher)
      -> persist_and_hitl      (StateRepo + HitlBridge waitForTaskToken)
    END
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, TypedDict

from langgraph.graph import END, START, StateGraph

from agents.app.config import Settings, settings as default_settings
from agents.app.engines.profit_shield import generate_recovery_proposals
from agents.app.engines.ripple_engine import (
    apply_ripple_impact,
    calculate_ripple_impact,
)
from agents.app.engines.wage_stock_engine import (
    ProductionProgressResult,
    StockDeductionResult,
    apply_defect_and_stock_deduction,
    apply_production_progress,
)
from agents.app.graph.intake_agent import IntakeAgent
from agents.app.graph.recovery_agent import RecoveryCommsAgent
from agents.app.services.hitl_bridge import HitlBridge
from agents.app.services.media_loader import MediaLoader, detect_image_format
from agents.app.services.state_repo import WorkshopStateRepo, now_pkt_iso
from agents.app.services.stt_service import (
    LocalFallbackSttService,
    SpeechToTextService,
    SttTranscriptionError,
)
from contracts.schemas import (
    ApprovalCard,
    FloorEventParsed,
    FloorEventRequest,
    FloorEventResponse,
    InternalApprovalRecord,
    RippleImpact,
    WorkshopStateSnapshot,
)

logger = logging.getLogger(__name__)


class FloorPipelineState(TypedDict, total=False):
    """Typed LangGraph 1.x state passed across all 5 floor pipeline nodes."""

    request: FloorEventRequest
    snapshot: WorkshopStateSnapshot
    transcript: str | None
    image_bytes: bytes | None
    image_format: str
    image_preview_url: str | None
    parsed_event: FloorEventParsed
    progress_result: ProductionProgressResult
    stock_result: StockDeductionResult
    ripple_impact: RippleImpact | None
    mutated_order_codes: list[str]
    mutated_worker_ids: list[str]
    draft_proposals: list[InternalApprovalRecord]
    created_approvals: list[ApprovalCard]
    updated_state: WorkshopStateSnapshot
    trace_steps: list[dict[str, Any]]


@dataclass
class FloorWorkflowDeps:
    """Injectable runtime dependencies for compiling and executing the floor graph."""

    state_repo: WorkshopStateRepo
    hitl_bridge: HitlBridge
    media_loader: MediaLoader
    stt_service: SpeechToTextService
    intake_agent: IntakeAgent
    recovery_agent: RecoveryCommsAgent
    app_settings: Settings = field(default_factory=lambda: default_settings)
    now_utc: datetime | None = None


@dataclass(frozen=True)
class FloorPipelineResult:
    """Structured output returned by `run_floor_workflow`."""

    parsed_event: FloorEventParsed
    ripple_impact: RippleImpact | None
    created_approvals: list[ApprovalCard]
    updated_state: WorkshopStateSnapshot
    progress_result: ProductionProgressResult
    stock_result: StockDeductionResult
    mutated_order_codes: list[str]
    mutated_worker_ids: list[str]
    trace_steps: list[dict[str, Any]]

    def to_response(self) -> FloorEventResponse:
        return FloorEventResponse(
            parsed_event=self.parsed_event,
            ripple_impact=self.ripple_impact,
            created_approvals=self.created_approvals,
            updated_state=self.updated_state,
        )


def compile_floor_workflow(deps: FloorWorkflowDeps):
    """Build and compile the 5-node LangGraph StateGraph for `/api/floor-event`."""

    def ingest_media_node(state: FloorPipelineState) -> FloorPipelineState:
        req = state["request"]
        snapshot = state.get("snapshot") or deps.state_repo.get_snapshot()
        traces = list(state.get("trace_steps") or [])

        image_bytes: bytes | None = None
        image_format = "jpeg"
        image_preview_url: str | None = None
        if req.image_s3_key:
            image_bytes = deps.media_loader.load_bytes(req.image_s3_key)
            image_format = detect_image_format(req.image_s3_key, image_bytes)
            image_preview_url = deps.media_loader.get_preview_url(req.image_s3_key)

        transcript: str | None = None
        if req.audio_s3_key:
            try:
                transcript = deps.stt_service.transcribe(req.audio_s3_key)
            except SttTranscriptionError as exc:
                if not deps.app_settings.BEDROCK_FALLBACK_ON_ERROR:
                    raise
                logger.warning(
                    "STT transcription failed for %s; falling back to local fixture STT: %s",
                    req.audio_s3_key,
                    exc,
                )
                transcript = LocalFallbackSttService(
                    demo_scenarios_path=deps.app_settings.DEMO_SCENARIOS_PATH
                ).transcribe(req.audio_s3_key)

        traces.append(
            {
                "node": "ingest_media",
                "hasImageKey": bool(req.image_s3_key),
                "imageBytesLoaded": len(image_bytes) if image_bytes else 0,
                "imageFormat": image_format if req.image_s3_key else None,
                "hasAudioKey": bool(req.audio_s3_key),
                "hasTranscript": bool(transcript),
            }
        )

        return {
            "snapshot": snapshot,
            "transcript": transcript,
            "image_bytes": image_bytes,
            "image_format": image_format,
            "image_preview_url": image_preview_url,
            "trace_steps": traces,
        }

    def intake_agent_node(state: FloorPipelineState) -> FloorPipelineState:
        req = state["request"]
        snapshot = state["snapshot"]
        traces = list(state.get("trace_steps") or [])

        parsed_event, trace = deps.intake_agent.run(
            req,
            snapshot,
            transcript=state.get("transcript"),
            image_bytes=state.get("image_bytes"),
            image_format=state.get("image_format", "jpeg"),
            image_preview_url=state.get("image_preview_url"),
        )
        traces.append(trace)

        return {
            "parsed_event": parsed_event,
            "trace_steps": traces,
        }

    def deterministic_engines_node(state: FloorPipelineState) -> FloorPipelineState:
        working_state = state["snapshot"].model_copy(deep=True)
        parsed_event = state["parsed_event"]
        traces = list(state.get("trace_steps") or [])

        progress_res = apply_production_progress(working_state, parsed_event)
        stock_res = apply_defect_and_stock_deduction(working_state, parsed_event)

        computed_ripple = calculate_ripple_impact(
            working_state,
            parsed_event,
            extra_scrap_cost_pkr=float(stock_res.scrap_material_cost_pkr),
            now_utc=deps.now_utc,
        )

        has_disruption = (
            parsed_event.machine_down
            or parsed_event.worker_absent
            or parsed_event.defect_assessment is not None
            or computed_ripple.delay_hours > 0.0
        )
        ripple_impact: RippleImpact | None = computed_ripple if has_disruption else None

        mutated_order_codes: set[str] = set()
        if progress_res.credited_qty > 0 and progress_res.order_code:
            mutated_order_codes.add(progress_res.order_code)
        if stock_res.order_code and parsed_event.defect_assessment is not None:
            mutated_order_codes.add(stock_res.order_code)
        if ripple_impact is not None:
            mutated_order_codes.update(apply_ripple_impact(working_state, ripple_impact))

        mutated_worker_ids: set[str] = set()
        if progress_res.worker_id and (
            progress_res.wage_delta_pkr > 0 or progress_res.worker_marked_absent
        ):
            mutated_worker_ids.add(progress_res.worker_id)
        if stock_res.worker_id and stock_res.rework_hold_pkr > 0:
            mutated_worker_ids.add(stock_res.worker_id)

        draft_proposals = generate_recovery_proposals(
            state=working_state,
            event=parsed_event,
            ripple_impact=ripple_impact,
            stock_result=stock_res,
        )

        traces.append(
            {
                "node": "deterministic_engines",
                "creditedQty": progress_res.credited_qty,
                "wageDeltaPkr": progress_res.wage_delta_pkr,
                "stockDeductedQty": stock_res.deducted_qty,
                "belowThreshold": stock_res.below_threshold,
                "delayHours": ripple_impact.delay_hours if ripple_impact else 0.0,
                "totalPkrAtRisk": ripple_impact.total_pkr_at_risk if ripple_impact else 0,
                "proposalsGenerated": len(draft_proposals),
            }
        )

        return {
            "snapshot": working_state,
            "progress_result": progress_res,
            "stock_result": stock_res,
            "ripple_impact": ripple_impact,
            "mutated_order_codes": sorted(mutated_order_codes),
            "mutated_worker_ids": sorted(mutated_worker_ids),
            "draft_proposals": draft_proposals,
            "trace_steps": traces,
        }

    def recovery_comms_agent_node(state: FloorPipelineState) -> FloorPipelineState:
        proposals = list(state.get("draft_proposals") or [])
        traces = list(state.get("trace_steps") or [])

        enriched_proposals, trace = deps.recovery_agent.run(
            proposals,
            event=state["parsed_event"],
            ripple_impact=state.get("ripple_impact"),
            state=state["snapshot"],
        )
        traces.append(trace)

        return {
            "draft_proposals": enriched_proposals,
            "trace_steps": traces,
        }

    def persist_and_hitl_node(state: FloorPipelineState) -> FloorPipelineState:
        working_state = state["snapshot"].model_copy(deep=True)
        parsed_event = state["parsed_event"]
        proposals = list(state.get("draft_proposals") or [])
        traces = list(state.get("trace_steps") or [])

        working_state.floor_events.append(parsed_event)
        working_state.last_updated = now_pkt_iso()
        deps.state_repo.save_snapshot(working_state)

        created_public_cards: list[ApprovalCard] = []
        for proposal in proposals:
            started = deps.hitl_bridge.start_approval_workflow(proposal)
            created_public_cards.append(started.to_public())

        updated_state = deps.state_repo.recompute_summary_metrics()

        traces.append(
            {
                "node": "persist_and_hitl",
                "approvalsStarted": len(created_public_cards),
                "pkrAtRisk": updated_state.pkr_at_risk,
                "pkrSavedToday": updated_state.pkr_saved_today,
            }
        )

        return {
            "created_approvals": created_public_cards,
            "updated_state": updated_state,
            "trace_steps": traces,
        }

    graph = StateGraph(FloorPipelineState)
    graph.add_node("ingest_media", ingest_media_node)
    graph.add_node("intake_agent", intake_agent_node)
    graph.add_node("deterministic_engines", deterministic_engines_node)
    graph.add_node("recovery_comms_agent", recovery_comms_agent_node)
    graph.add_node("persist_and_hitl", persist_and_hitl_node)

    graph.add_edge(START, "ingest_media")
    graph.add_edge("ingest_media", "intake_agent")
    graph.add_edge("intake_agent", "deterministic_engines")
    graph.add_edge("deterministic_engines", "recovery_comms_agent")
    graph.add_edge("recovery_comms_agent", "persist_and_hitl")
    graph.add_edge("persist_and_hitl", END)

    return graph.compile()


def run_floor_workflow(
    request: FloorEventRequest,
    deps: FloorWorkflowDeps,
    compiled_graph: Any | None = None,
) -> FloorPipelineResult:
    """Execute the full 5-node LangGraph floor pipeline and return typed result."""
    graph = compiled_graph or compile_floor_workflow(deps)
    final_state: FloorPipelineState = graph.invoke(
        {
            "request": request,
            "trace_steps": [],
        }
    )
    return FloorPipelineResult(
        parsed_event=final_state["parsed_event"],
        ripple_impact=final_state.get("ripple_impact"),
        created_approvals=list(final_state.get("created_approvals") or []),
        updated_state=final_state["updated_state"],
        progress_result=final_state["progress_result"],
        stock_result=final_state["stock_result"],
        mutated_order_codes=list(final_state.get("mutated_order_codes") or []),
        mutated_worker_ids=list(final_state.get("mutated_worker_ids") or []),
        trace_steps=list(final_state.get("trace_steps") or []),
    )
