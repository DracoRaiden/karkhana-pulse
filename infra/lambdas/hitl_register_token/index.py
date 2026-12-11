"""Step Functions `.waitForTaskToken` Registration Lambda for Karkhana Pulse HITL.

Invoked via `arn:aws:states:::lambda:invoke.waitForTaskToken` when an approval workflow
pauses at `WaitForOwnerApproval`. Atomically persists `taskToken` and
`stepFunctionExecutionArn` into `DDB_APPROVALS_TABLE` (`KarkhanaPendingApprovals-dev`)
keyed by `approvalId` using `UpdateItem` (preserving any full `ApprovalCard` fields
written by the backend).
"""

from __future__ import annotations

import os
from datetime import datetime, timezone
from typing import Any

import boto3

DDB = boto3.resource("dynamodb")
APPROVALS_TABLE = DDB.Table(os.environ["DDB_APPROVALS_TABLE"])


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def handler(event: dict[str, Any], context: Any) -> dict[str, Any]:
    task_token = event["taskToken"]
    execution_arn = event["stepFunctionExecutionArn"]
    approval_input = event.get("approval") or {}
    approval_id = approval_input["approvalId"]

    expr_parts = [
        "taskToken = :token",
        "stepFunctionExecutionArn = :execArn",
        "#st = if_not_exists(#st, :pending)",
        "createdAt = if_not_exists(createdAt, :now)",
    ]
    expr_names = {"#st": "status"}
    expr_values: dict[str, Any] = {
        ":token": task_token,
        ":execArn": execution_arn,
        ":pending": "PENDING",
        ":now": _now_iso(),
    }

    # Backfill optional summary fields if not already written by backend
    optional_fields = (
        "actionType",
        "orderCode",
        "title",
        "fixCostPkr",
        "pkrProtected",
        "netPkrSaved",
        "proposedPayload",
    )
    for idx, field_name in enumerate(optional_fields):
        if field_name in approval_input and approval_input[field_name] is not None:
            alias_k = f"#f{idx}"
            alias_v = f":v{idx}"
            expr_names[alias_k] = field_name
            expr_values[alias_v] = approval_input[field_name]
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
