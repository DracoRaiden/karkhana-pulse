"""AWS Step Functions (`waitForTaskToken`) HITL Bridge for STORAGE_MODE=aws.

Matches `contracts/API_CONTRACT.md` (Section 4):
1. `start_approval_workflow`: starts a Standard Workflow execution on
   `STEP_FUNCTIONS_HITL_ARN`, captures the real `executionArn`, logs an
   `EXECUTION_STARTED` audit entry, and persists via `state_repo` without
   clobbering any `taskToken` written asynchronously by Step Functions.
2. `resolve_approval_detailed` / `resolve_approval`: validates pending state,
   briefly polls for `taskToken` propagation if needed, executes deterministic
   state updates via `execute_approved_action`, invokes `send_task_success` or
   `send_task_failure`, records the audit trail, and returns the `.to_public()`
   card (zero `taskToken` leakage).
"""

from __future__ import annotations

import json
import re
import threading
import time
from typing import Any
from uuid import uuid4

import boto3

from agents.app.config import Settings, settings as default_settings
from agents.app.engines.wage_stock_engine import (
    ActionExecutionResult,
    execute_approved_action,
)
from agents.app.services.hitl_bridge import (
    ApprovalAlreadyResolvedError,
    ApprovalNotFoundError,
    ApprovalTokenMissingError,
    HitlBridge,
)
from agents.app.services.state_repo import WorkshopStateRepo, now_pkt_iso
from contracts.schemas import (
    ApprovalActionType,
    ApprovalCard,
    ApprovalDecision,
    ApprovalDecisionRequest,
    ApprovalStatus,
    AuditEntry,
    InternalApprovalRecord,
    WorkshopStateSnapshot,
)

SFN_EXEC_NAME_RE = re.compile(r"[^a-zA-Z0-9_-]+")


def _build_execution_name(approval_id: str) -> str:
    safe_id = SFN_EXEC_NAME_RE.sub("-", approval_id).strip("-") or "approval"
    short_uuid = uuid4().hex[:8]
    raw_name = f"hitl-{safe_id}-{short_uuid}"
    return raw_name[:80]


class StepFunctionsHitlBridge(HitlBridge):
    """Live AWS Step Functions (`waitForTaskToken`) Human-in-the-Loop bridge."""

    def __init__(
        self,
        state_repo: WorkshopStateRepo,
        app_settings: Settings | None = None,
        sfn_client: Any | None = None,
        poll_retries: int = 3,
        poll_interval_seconds: float = 0.3,
    ) -> None:
        self._repo = state_repo
        self._settings = app_settings or default_settings
        self._sfn_client = sfn_client
        self._poll_retries = max(0, int(poll_retries))
        self._poll_interval_seconds = max(0.0, float(poll_interval_seconds))
        self._decision_lock = threading.RLock()

    def _get_sfn_client(self) -> Any:
        if self._sfn_client is None:
            self._sfn_client = boto3.client(
                "stepfunctions", region_name=self._settings.AWS_REGION
            )
        return self._sfn_client

    def start_approval_workflow(
        self, record: InternalApprovalRecord
    ) -> InternalApprovalRecord:
        state_machine_arn = self._settings.STEP_FUNCTIONS_HITL_ARN
        if not state_machine_arn or not state_machine_arn.strip():
            raise ValueError(
                "STEP_FUNCTIONS_HITL_ARN must be configured when STORAGE_MODE=aws."
            )

        action_type_val = (
            record.action_type.value
            if isinstance(record.action_type, ApprovalActionType)
            else str(record.action_type)
        )
        execution_input = {
            "approvalId": record.approval_id,
            "actionType": action_type_val,
            "orderCode": record.order_code,
            "title": record.title,
            "fixCostPkr": record.fix_cost_pkr,
            "pkrProtected": record.pkr_protected,
            "netPkrSaved": record.net_pkr_saved,
            "proposedPayload": record.proposed_payload,
        }

        sfn = self._get_sfn_client()
        response = sfn.start_execution(
            stateMachineArn=state_machine_arn.strip(),
            name=_build_execution_name(record.approval_id),
            input=json.dumps(execution_input, ensure_ascii=False),
        )
        execution_arn = str(response["executionArn"])

        ts = now_pkt_iso()
        record.step_function_execution_arn = execution_arn
        record.status = ApprovalStatus.PENDING
        record.audit_trail.append(
            AuditEntry(
                timestamp=ts,
                actor="AwsStepFunctions",
                action="EXECUTION_STARTED",
                details=(
                    f"Started AWS Step Functions HITL execution {execution_arn}; "
                    f"pausing on waitForTaskToken."
                ),
            )
        )
        return self._repo.save_internal_approval(record)

    def _await_task_token(
        self,
        approval_id: str,
        initial_record: InternalApprovalRecord,
    ) -> InternalApprovalRecord:
        record = initial_record
        if record.task_token:
            return record

        for _ in range(self._poll_retries):
            if self._poll_interval_seconds > 0:
                time.sleep(self._poll_interval_seconds)
            refreshed = self._repo.get_internal_approval(approval_id)
            if refreshed is not None:
                record = refreshed
                if record.task_token:
                    return record

        raise ApprovalTokenMissingError(
            f"AWS Step Functions taskToken for approval '{approval_id}' is not yet "
            f"available (brief propagation delay). Please retry in a moment."
        )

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

            record = self._await_task_token(approval_id, record)
            assert record.task_token is not None  # guaranteed by _await_task_token

            ts = now_pkt_iso()
            snapshot = self._repo.get_snapshot()
            decision_val = (
                req.decision.value
                if isinstance(req.decision, ApprovalDecision)
                else str(req.decision)
            )

            # Apply owner edits before deterministic execution when EDIT_APPROVE is chosen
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

            sfn = self._get_sfn_client()
            if decision_val in (
                ApprovalDecision.APPROVE.value,
                ApprovalDecision.EDIT_APPROVE.value,
            ):
                record.status = (
                    ApprovalStatus.EDITED_APPROVED
                    if decision_val == ApprovalDecision.EDIT_APPROVE.value
                    else ApprovalStatus.APPROVED
                )
                sf_action = "SEND_TASK_SUCCESS"
                callback_output = {
                    "approvalId": record.approval_id,
                    "decision": decision_val,
                    "status": record.status.value,
                    "finalMessage": record.draft_message_roman_urdu,
                    "finalPayload": record.proposed_payload,
                    "ownerNote": req.owner_note,
                    "resolvedAt": ts,
                }
                sfn.send_task_success(
                    taskToken=record.task_token,
                    output=json.dumps(callback_output, ensure_ascii=False),
                )
            else:
                record.status = ApprovalStatus.REJECTED
                sf_action = "SEND_TASK_FAILURE"
                reject_cause = (
                    req.owner_note.strip()
                    if req.owner_note and req.owner_note.strip()
                    else "Rejected by workshop owner"
                )
                sfn.send_task_failure(
                    taskToken=record.task_token,
                    error="OwnerRejected",
                    cause=reject_cause,
                )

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
