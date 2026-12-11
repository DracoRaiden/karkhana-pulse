"""Agent 3 — Bilingual Recovery & Comms Agent (`us.amazon.nova-2-lite-v1:0`).

Strict Invariant (Zero LLM Math Mutation):
    Agent 3 ONLY refines human-facing bilingual prose (`title`, `context_summary`,
    `draft_message_en`, `draft_message_roman_urdu`) in a SINGLE batched Bedrock
    Converse call. All deterministic financials (`fix_cost_pkr`, `pkr_protected`,
    `net_pkr_saved`), `action_type`, `order_code`, and `proposed_payload` remain
    strictly immutable and are explicitly verified after merge.
"""

from __future__ import annotations

import copy
import json
import logging
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from agents.app.config import Settings, settings as default_settings
from agents.app.services.bedrock_client import BedrockClient, BedrockExtractionError
from contracts.schemas import (
    FloorEventParsed,
    InternalApprovalRecord,
    RippleImpact,
    WorkshopStateSnapshot,
)

logger = logging.getLogger(__name__)

RECOVERY_COMMS_SYSTEM_PROMPT = """You are Agent 3 (Bilingual Recovery & Communications Drafter) for Karkhana Pulse, an AI floor manager assisting a Pakistani garment workshop owner ("Seth sahab" / factory owner) and karigars.

You will receive a list of pre-calculated HITL approval cards. Every PKR figure, worker assignment, quantity, and SKU has ALREADY been computed deterministically by the Profit Shield engine.

CRITICAL RULES:
1. Return ONLY a single valid JSON object matching the exact requested schema. No markdown fences, no commentary.
2. NEVER invent, round, or alter any PKR amount, order code, SKU, worker name, or quantity. Use the exact numbers given in the input.
3. Refine ONLY `title`, `context_summary`, `draft_message_en`, and `draft_message_roman_urdu` for each `approval_id`.
4. Tailor tone by `action_type`:
   - `OVERTIME_REASSIGN`: Crisp owner brief stating exact karigar move, overtime cost, and PKR protected; warm, respectful Roman Urdu WhatsApp instruction for the karigar.
   - `SUPPLIER_PO`: Polite Pakistani B2B WhatsApp restock message starting with "Assalam-o-Alaikum..." naming exact SKU, meters/quantity, and urgency.
   - `BUYER_DELAY_NOTICE`: Professional, proactive export-buyer update referencing the exact order code, quality commitment, and mitigation plan.
   - `WORKER_WAGE_REVIEW`: Fair, empathetic, non-accusatory floor-review summary clarifying that accrued wages were NOT auto-deducted pending owner review.
5. Keep messages concise, WhatsApp-ready, and culturally authentic for Pakistani textile workshops."""


class CommsDraftItem(BaseModel):
    """Strict allow-listed prose fields that Agent 3 is permitted to return."""

    model_config = ConfigDict(extra="ignore")

    approval_id: str
    title: str = Field(min_length=1)
    context_summary: str = Field(min_length=1)
    draft_message_en: str = Field(min_length=1)
    draft_message_roman_urdu: str = Field(min_length=1)


class BatchedCommsDraftResponse(BaseModel):
    """Single batched Bedrock Converse response covering all approval cards."""

    model_config = ConfigDict(extra="ignore")

    drafts: list[CommsDraftItem] = Field(default_factory=list)


def _merge_prose_with_immutable_guardrail(
    original_proposals: list[InternalApprovalRecord],
    drafts: list[CommsDraftItem],
) -> list[InternalApprovalRecord]:
    """Strictly merge ONLY human-facing prose and verify zero financial/payload mutation."""
    drafts_by_id = {item.approval_id: item for item in drafts}
    merged_records: list[InternalApprovalRecord] = []

    for original in original_proposals:
        # Capture immutable snapshot of deterministic fields
        expected_action_type = original.action_type
        expected_order_code = original.order_code
        expected_fix_cost = original.fix_cost_pkr
        expected_pkr_protected = original.pkr_protected
        expected_net_saved = original.net_pkr_saved
        expected_payload = copy.deepcopy(original.proposed_payload)

        updated = original.model_copy(deep=True)
        draft = drafts_by_id.get(original.approval_id)
        if draft is not None:
            if draft.title.strip():
                updated.title = draft.title.strip()
            if draft.context_summary.strip():
                updated.context_summary = draft.context_summary.strip()
            if draft.draft_message_en.strip():
                updated.draft_message_en = draft.draft_message_en.strip()
            if draft.draft_message_roman_urdu.strip():
                updated.draft_message_roman_urdu = draft.draft_message_roman_urdu.strip()

        # Hard invariant assertion: LLM comms can NEVER mutate deterministic math or payloads
        assert updated.action_type == expected_action_type
        assert updated.order_code == expected_order_code
        assert updated.fix_cost_pkr == expected_fix_cost
        assert updated.pkr_protected == expected_pkr_protected
        assert updated.net_pkr_saved == expected_net_saved
        assert updated.proposed_payload == expected_payload

        merged_records.append(updated)

    return merged_records


class RecoveryCommsAgent:
    """Agent 3: Batched Bilingual English & Roman Urdu Comms Polisher."""

    def __init__(
        self,
        app_settings: Settings | None = None,
        bedrock_client: BedrockClient | None = None,
    ) -> None:
        self._settings = app_settings or default_settings
        self._bedrock = bedrock_client

    def _get_bedrock(self) -> BedrockClient:
        if self._bedrock is None:
            self._bedrock = BedrockClient(app_settings=self._settings)
        return self._bedrock

    def run(
        self,
        proposals: list[InternalApprovalRecord],
        *,
        event: FloorEventParsed,
        ripple_impact: RippleImpact | None,
        state: WorkshopStateSnapshot,
    ) -> tuple[list[InternalApprovalRecord], dict[str, Any]]:
        """Polish bilingual copy for all proposals in a single batched Bedrock call."""
        if not proposals:
            return [], {
                "node": "recovery_comms_agent",
                "mode": "skipped_no_proposals",
                "proposalCount": 0,
            }

        if self._settings.LLM_MODE != "bedrock":
            return [p.model_copy(deep=True) for p in proposals], {
                "node": "recovery_comms_agent",
                "mode": "local_fallback",
                "proposalCount": len(proposals),
            }

        proposal_briefs = [
            {
                "approval_id": p.approval_id,
                "action_type": str(p.action_type),
                "order_code": p.order_code,
                "fix_cost_pkr": p.fix_cost_pkr,
                "pkr_protected": p.pkr_protected,
                "net_pkr_saved": p.net_pkr_saved,
                "proposed_payload": p.proposed_payload,
                "baseline_title": p.title,
                "baseline_context_summary": p.context_summary,
                "baseline_draft_en": p.draft_message_en,
                "baseline_draft_roman_urdu": p.draft_message_roman_urdu,
            }
            for p in proposals
        ]

        event_summary = {
            "workshop_name": state.workshop_name,
            "order_code": event.order_code,
            "station": str(event.station),
            "submitted_by": event.submitted_by,
            "worker_name": event.worker_name,
            "machine_down": event.machine_down,
            "worker_absent": event.worker_absent,
            "raw_text": event.raw_text,
            "transcript": event.transcript,
            "defect": (
                event.defect_assessment.model_dump(mode="json")
                if event.defect_assessment
                else None
            ),
            "ripple_summary": ripple_impact.summary if ripple_impact else None,
        }

        schema_json = json.dumps(
            BatchedCommsDraftResponse.model_json_schema(), ensure_ascii=False
        )
        user_prompt = (
            f"FLOOR INCIDENT CONTEXT:\n{json.dumps(event_summary, ensure_ascii=False)}\n\n"
            f"DETERMINISTIC PROPOSALS TO POLISH (keep exact PKR figures and payloads):\n"
            f"{json.dumps(proposal_briefs, ensure_ascii=False)}\n\n"
            f"Return ONLY valid JSON matching this schema:\n{schema_json}"
        )

        try:
            bedrock = self._get_bedrock()
            response, meta = bedrock.converse_json_with_metadata(
                system_prompt=RECOVERY_COMMS_SYSTEM_PROMPT,
                user_prompt=user_prompt,
                response_model=BatchedCommsDraftResponse,
                temperature=0.3,
                max_tokens=1600,
            )
            enriched = _merge_prose_with_immutable_guardrail(proposals, response.drafts)
            return enriched, {
                "node": "recovery_comms_agent",
                "mode": "bedrock",
                "modelId": meta.model_id,
                "latencyMs": meta.latency_ms,
                "inputTokens": meta.input_tokens,
                "outputTokens": meta.output_tokens,
                "attempts": meta.attempts,
                "repaired": meta.repaired,
                "proposalCount": len(enriched),
            }
        except BedrockExtractionError as exc:
            if not self._settings.BEDROCK_FALLBACK_ON_ERROR:
                raise
            logger.warning(
                "RecoveryCommsAgent Bedrock call failed; preserving deterministic drafts: %s",
                exc,
            )
            return [p.model_copy(deep=True) for p in proposals], {
                "node": "recovery_comms_agent",
                "mode": "bedrock_fallback_local",
                "error": str(exc),
                "proposalCount": len(proposals),
            }

    def enrich(
        self,
        proposals: list[InternalApprovalRecord],
        *,
        event: FloorEventParsed,
        ripple_impact: RippleImpact | None,
        state: WorkshopStateSnapshot,
    ) -> list[InternalApprovalRecord]:
        """Convenience wrapper returning only enriched `InternalApprovalRecord` list."""
        enriched, _ = self.run(
            proposals,
            event=event,
            ripple_impact=ripple_impact,
            state=state,
        )
        return enriched
