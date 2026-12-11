"""Human-in-the-Loop (HITL) Step Functions Bridge & Local Implementation.

Security Invariant:
    `InternalApprovalRecord.task_token` lives strictly inside server-side
    repository storage and is ALWAYS stripped via `.to_public()` before
    returning cards to HTTP endpoints or WebSocket broadcasts.
"""

from __future__ import annotations

import threading
from abc import ABC, abstractmethod
from uuid import uuid4

from agents.app.engines.wage_stock_engine import (
    ActionExecutionResult,
    execute_approved_action,
)
from agents.app.services.state_repo import WorkshopStateRepo, now_pkt_iso
from contracts.schemas import (
    ApprovalCard,
    ApprovalDecision,
    ApprovalDecisionRequest,
    ApprovalStatus,
    AuditEntry,
    InternalApprovalRecord,
    WorkshopStateSnapshot,
)


class ApprovalNotFoundError(LookupError):
    """Raised when an approvalId does not exist."""


class ApprovalAlreadyResolvedError(RuntimeError):
    """Raised when attempting to decide an approval that is no longer PENDING."""


class ApprovalTokenMissingError(RuntimeError):
    """Raised when a pending approval lacks a server-side Step Functions task_token."""


class HitlBridge(ABC):
    """Abstract HITL workflow bridge (Local mock vs AWS Step Functions waitForTaskToken)."""

    @abstractmethod
    def start_approval_workflow(
        self, record: InternalApprovalRecord
    ) -> InternalApprovalRecord:
        """Start/pause workflow execution and persist server-side task_token."""

    @abstractmethod
    def resolve_approval(
        self,
        approval_id: str,
        req: ApprovalDecisionRequest,
    ) -> tuple[ApprovalCard, WorkshopStateSnapshot]:
        """Validate, execute, record audit trail, and return public card + snapshot."""


class LocalHitlBridge(HitlBridge):
    """Deterministic local Step Functions waitForTaskToken simulator."""

    def __init__(self, state_repo: WorkshopStateRepo) -> None:
        self._repo = state_repo
        self._decision_lock = threading.RLock()

    def start_approval_workflow(
        self, record: InternalApprovalRecord
    ) -> InternalApprovalRecord:
        ts = now_pkt_iso()
        execution_uuid = uuid4()
        record.step_function_execution_arn = (
            f"arn:aws:states:us-east-1:000000000000:execution:"
            f"karkhana-hitl-local:{execution_uuid}"
        )
        record.task_token = f"local-token-{uuid4()}"
        record.status = ApprovalStatus.PENDING
        record.audit_trail.append(
            AuditEntry(
                timestamp=ts,
                actor="LocalHitlBridge",
                action="STEP_FUNCTION_PAUSED_WAIT_FOR_TASK_TOKEN",
                details=(
                    f"Paused local HITL execution {record.step_function_execution_arn} "
                    f"awaiting owner decision."
                ),
            )
        )
        return self._repo.save_internal_approval(record)

    def resolve_approval_detailed(
        self,
        approval_id: str,
        req: ApprovalDecisionRequest,
    ) -> tuple[ApprovalCard, WorkshopStateSnapshot, ActionExecutionResult]:
        with self._decision_lock:
            record = self._repo.get_internal_approval(approval_id)
            if record is None:
                raise ApprovalNotFoundError(f"Approval '{approval_id}' not found.")

            if record.status != ApprovalStatus.PENDING.value:
                raise ApprovalAlreadyResolvedError(
                    f"Approval '{approval_id}' is already resolved with status '{record.status}'."
                )

            if not record.task_token:
                raise ApprovalTokenMissingError(
                    f"Approval '{approval_id}' is missing its server-side Step Functions task token."
                )

            ts = now_pkt_iso()
            snapshot = self._repo.get_snapshot()
            decision_val = (
                req.decision.value
                if isinstance(req.decision, ApprovalDecision)
                else str(req.decision)
            )

            # Apply edits to the approval draft before execution when EDIT_APPROVE is chosen
            edited_msg_clean: str | None = None
            if decision_val == ApprovalDecision.EDIT_APPROVE.value:
                if req.edited_message and req.edited_message.strip():
                    edited_msg_clean = req.edited_message.strip()
                    record.draft_message_roman_urdu = edited_msg_clean
                if req.edited_payload:
                    record.proposed_payload = {
                        **record.proposed_payload,
                        **req.edited_payload,
                    }

            execution_result = execute_approved_action(snapshot, record, req)

            if decision_val == ApprovalDecision.APPROVE.value:
                record.status = ApprovalStatus.APPROVED
                sf_action = "SEND_TASK_SUCCESS"
            elif decision_val == ApprovalDecision.EDIT_APPROVE.value:
                record.status = ApprovalStatus.EDITED_APPROVED
                sf_action = "SEND_TASK_SUCCESS"
            else:
                record.status = ApprovalStatus.REJECTED
                sf_action = "SEND_TASK_FAILURE"

            record.resolved_at = ts
            edited_clause = (
                f' Edited message: "{edited_msg_clean}".'
                if edited_msg_clean
                else ""
            )
            note_clause = (
                f" Owner note: {req.owner_note.strip()}" if req.owner_note else ""
            )
            record.audit_trail.append(
                AuditEntry(
                    timestamp=ts,
                    actor="Owner",
                    action=sf_action,
                    details=(
                        f"Decision={decision_val}. {execution_result.details}"
                        f"{edited_clause}{note_clause}"
                    ).strip(),
                )
            )

            # Persist mutated workshop entities and updated internal approval record
            snapshot.last_updated = ts
            self._repo.save_snapshot(snapshot)
            saved_record = self._repo.save_internal_approval(record)
            updated_snapshot = self._repo.recompute_summary_metrics()

            return saved_record.to_public(), updated_snapshot, execution_result

    def resolve_approval(
        self,
        approval_id: str,
        req: ApprovalDecisionRequest,
    ) -> tuple[ApprovalCard, WorkshopStateSnapshot]:
        public_card, updated_snapshot, _ = self.resolve_approval_detailed(
            approval_id, req
        )
        return public_card, updated_snapshot
