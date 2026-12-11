"""Step Functions HITL Post-Decision Audit Archiver & Spent Token Purge Lambda.

Synchronizes deterministically with `StepFunctionsHitlBridge.resolve_approval_detailed`:
- If the approval record was started by `StepFunctionsHitlBridge` (indicated by
  `EXECUTION_STARTED` in `auditTrail`), polls `KarkhanaPendingApprovals-dev` up to 15s
  until the backend's final `SEND_TASK_SUCCESS` / `SEND_TASK_FAILURE` save lands
  (instant ~100ms in-region; ~8-10s when developers run `STORAGE_MODE=aws` remotely).
- Then atomically purges the spent `taskToken` (`REMOVE taskToken`), ensures terminal
  `status` + `resolvedAt`, appends `AUDIT_ARCHIVED` onto `auditTrail`, and writes an
  immutable JSON receipt to `s3://<S3_MEDIA_BUCKET>/audit/hitl/<approvalId>/...json`.
"""

from __future__ import annotations

import json
import os
import time
from datetime import datetime, timezone
from typing import Any

import boto3

DDB = boto3.resource("dynamodb")
S3 = boto3.client("s3")

APPROVALS_TABLE = DDB.Table(os.environ["DDB_APPROVALS_TABLE"])
AUDIT_BUCKET = os.environ["S3_MEDIA_BUCKET"]


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _await_bridge_final_save(approval_id: str, max_wait_sec: float = 45.0) -> None:
    """Wait for `StepFunctionsHitlBridge` to finish `save_internal_approval` if active."""
    deadline = time.time() + max_wait_sec
    while time.time() < deadline:
        item = APPROVALS_TABLE.get_item(
            Key={"approvalId": approval_id},
            ConsistentRead=True,
        ).get("Item")
        if not item:
            return
        actions = {str(e.get("action", "")) for e in (item.get("auditTrail") or []) if isinstance(e, dict)}
        # Standalone CLI executions do not write EXECUTION_STARTED -> no need to wait
        if "EXECUTION_STARTED" not in actions:
            return
        # Bridge has finished saving its final decision record
        if "SEND_TASK_SUCCESS" in actions or "SEND_TASK_FAILURE" in actions:
            return
        time.sleep(0.4)


def handler(event: dict[str, Any], context: Any) -> dict[str, Any]:
    outcome = str(event.get("outcome") or "REJECTED").upper()
    execution_arn = str(event.get("executionArn") or "")
    execution_name = str(event.get("executionName") or "execution")
    state_input = dict(event.get("state") or {})

    state_input.pop("taskToken", None)
    state_input.pop("task_token", None)

    approval_id = str(state_input.get("approvalId") or event.get("approvalId") or "").strip()
    if not approval_id:
        raise ValueError("Missing approvalId in HITL audit commit event.")

    if outcome != "EXPIRED_AUTO_REJECTED":
        _await_bridge_final_save(approval_id, max_wait_sec=45.0)

    callback_result = state_input.get("callbackResult") or {}
    ddb_status = "REJECTED" if outcome in {"REJECTED", "EXPIRED_AUTO_REJECTED"} else outcome
    resolved_at = str(callback_result.get("resolvedAt") or _now_iso())
    now_iso = _now_iso()

    audit_s3_key = f"audit/hitl/{approval_id}/{execution_name}-{outcome}.json"
    receipt_payload = {
        "isSyntheticData": True,
        "approvalId": approval_id,
        "stepFunctionExecutionArn": execution_arn,
        "executionName": execution_name,
        "outcome": outcome,
        "ddbStatus": ddb_status,
        "archivedAt": now_iso,
        "resolvedAt": resolved_at,
        "workflowSnapshot": state_input,
    }

    S3.put_object(
        Bucket=AUDIT_BUCKET,
        Key=audit_s3_key,
        Body=json.dumps(receipt_payload, indent=2).encode("utf-8"),
        ContentType="application/json",
    )

    audit_entry = {
        "timestamp": now_iso,
        "actor": "AwsStepFunctions",
        "action": "AUDIT_ARCHIVED",
        "details": (
            f"Step Functions finalized outcome={outcome}; spent callback credential purged and "
            f"immutable receipt archived to s3://{AUDIT_BUCKET}/{audit_s3_key}."
        ),
    }

    APPROVALS_TABLE.update_item(
        Key={"approvalId": approval_id},
        UpdateExpression=(
            "SET #st = :st, "
            "resolvedAt = if_not_exists(resolvedAt, :resAt), "
            "auditTrail = list_append(if_not_exists(auditTrail, :emptyList), :entry) "
            "REMOVE taskToken"
        ),
        ExpressionAttributeNames={"#st": "status"},
        ExpressionAttributeValues={
            ":st": ddb_status,
            ":resAt": resolved_at,
            ":emptyList": [],
            ":entry": [audit_entry],
        },
    )

    return {
        "approvalId": approval_id,
        "outcome": outcome,
        "ddbStatus": ddb_status,
        "auditS3Key": audit_s3_key,
    }
