"""Step Functions `.waitForTaskToken` Registration Lambda for Karkhana Pulse HITL.

Invoked at `T+0` via `arn:aws:states:::lambda:invoke.waitForTaskToken` when an approval
workflow enters `WaitForOwnerApproval`. Atomically persists `taskToken` and
`stepFunctionExecutionArn` into `DDB_APPROVALS_TABLE` (`KarkhanaPendingApprovals-dev`)
keyed by `approvalId` using `UpdateItem`.

Recursively converts Python `float` values (e.g. `11.25` fabric meters in `SUPPLIER_PO`
`proposedPayload`) to `Decimal` for `boto3` DynamoDB compatibility, and backfills
`if_not_exists` defaults for all required `ApprovalCard` Pydantic fields.
"""

from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal
import math
import os
from typing import Any

import boto3

DDB = boto3.resource("dynamodb")
APPROVALS_TABLE = DDB.Table(os.environ["DDB_APPROVALS_TABLE"])


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _to_ddb_safe(value: Any) -> Any:
    """Recursively convert Python floats into DynamoDB-compatible Decimals."""
    if isinstance(value, bool) or value is None or isinstance(value, (int, Decimal, str)):
        return value
    if isinstance(value, float):
        if math.isnan(value) or math.isinf(value):
            return Decimal("0")
        return Decimal(str(value))
    if isinstance(value, dict):
        return {str(k): _to_ddb_safe(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_to_ddb_safe(v) for v in value]
    return value


def handler(event: dict[str, Any], context: Any) -> dict[str, Any]:
    if event.get("warmup"):
        return {"warm": True}

    task_token = event["taskToken"]
    execution_arn = event["stepFunctionExecutionArn"]
    approval_input = event.get("approval") or {}
    approval_id = approval_input["approvalId"]
    now_iso = _now_iso()

    defaults: dict[str, Any] = {
        "actionType": approval_input.get("actionType") or "OVERTIME_REASSIGN",
        "orderCode": approval_input.get("orderCode"),
        "title": approval_input.get("title") or f"Pending Approval {approval_id}",
        "contextSummary": approval_input.get("contextSummary") or "Awaiting owner review.",
        "fixCostPkr": approval_input.get("fixCostPkr", 0),
        "pkrProtected": approval_input.get("pkrProtected", 0),
        "netPkrSaved": approval_input.get("netPkrSaved", 0),
        "draftMessageEn": approval_input.get("draftMessageEn") or "",
        "draftMessageRomanUrdu": approval_input.get("draftMessageRomanUrdu") or "",
        "proposedPayload": approval_input.get("proposedPayload") or {},
        "auditTrail": approval_input.get("auditTrail") or [],
        "createdAt": approval_input.get("createdAt") or now_iso,
    }
    if approval_input.get("standaloneVerify"):
        defaults["standaloneVerify"] = True

    expr_parts = [
        "taskToken = :token",
        "stepFunctionExecutionArn = :execArn",
        "#st = if_not_exists(#st, :pending)",
    ]
    expr_names: dict[str, str] = {"#st": "status"}
    expr_values: dict[str, Any] = {
        ":token": task_token,
        ":execArn": execution_arn,
        ":pending": "PENDING",
    }

    for idx, (field_name, val) in enumerate(defaults.items()):
        if val is None:
            continue
        alias_k = f"#f{idx}"
        alias_v = f":v{idx}"
        expr_names[alias_k] = field_name
        expr_values[alias_v] = _to_ddb_safe(val)
        expr_parts.append(f"{alias_k} = if_not_exists({alias_k}, {alias_v})")

    APPROVALS_TABLE.update_item(
        Key={"approvalId": approval_id},
        UpdateExpression="SET " + ", ".join(expr_parts),
        ExpressionAttributeNames=expr_names,
        ExpressionAttributeValues=expr_values,
    )

    return {
        "registered": True,
        "approvalId": approval_id,
        "stepFunctionExecutionArn": execution_arn,
    }
