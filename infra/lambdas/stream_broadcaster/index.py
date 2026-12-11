"""DynamoDB Streams -> API Gateway WebSocket Broadcaster Lambda.

Consumes `NEW_AND_OLD_IMAGES` stream records from the 4 Karkhana Pulse domain tables:
  - Orders             -> ORDER_UPDATED
  - WorkersAndStock    -> WAGE_UPDATED | STOCK_UPDATED | WORKSHOP_RESET
  - FloorEvents        -> FLOOR_EVENT_LOGGED
  - PendingApprovals   -> APPROVAL_CREATED | APPROVAL_RESOLVED

Security Contract (Rule #2):
  Raw Step Functions `taskToken` attributes are strictly stripped before any frame
  is serialized or transmitted to WebSocket clients.
"""

from __future__ import annotations

import json
import os
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any

import boto3
from boto3.dynamodb.types import TypeDeserializer
from botocore.exceptions import ClientError

DESERIALIZER = TypeDeserializer()
DDB = boto3.resource("dynamodb")

CONNECTIONS_TABLE_NAME = os.environ["DDB_WS_CONNECTIONS_TABLE"]
ORDERS_TABLE_NAME = os.environ["DDB_ORDERS_TABLE"]
WORKERS_STOCK_TABLE_NAME = os.environ["DDB_WORKERS_STOCK_TABLE"]
FLOOR_EVENTS_TABLE_NAME = os.environ["DDB_FLOOR_EVENTS_TABLE"]
APPROVALS_TABLE_NAME = os.environ["DDB_APPROVALS_TABLE"]
WS_CALLBACK_URL = os.environ["WS_CALLBACK_URL"]

CONNECTIONS_TABLE = DDB.Table(CONNECTIONS_TABLE_NAME)
APIGW = boto3.client("apigatewaymanagementapi", endpoint_url=WS_CALLBACK_URL)

SENSITIVE_KEYS = {"taskToken", "task_token"}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _clean_types(value: Any) -> Any:
    """Convert DynamoDB Decimal/Set objects into native JSON-safe primitives."""
    if isinstance(value, Decimal):
        return int(value) if value % 1 == 0 else float(value)
    if isinstance(value, dict):
        return {k: _clean_types(v) for k, v in value.items() if k not in SENSITIVE_KEYS}
    if isinstance(value, list):
        return [_clean_types(v) for v in value]
    if isinstance(value, set):
        return [_clean_types(v) for v in sorted(value)]
    return value


def _deserialize_image(raw_image: dict[str, Any] | None) -> dict[str, Any]:
    if not raw_image:
        return {}
    unmarshalled = {k: DESERIALIZER.deserialize(v) for k, v in raw_image.items()}
    cleaned = _clean_types(unmarshalled)
    for secret in SENSITIVE_KEYS:
        cleaned.pop(secret, None)
    return cleaned


def _table_name_from_arn(event_source_arn: str) -> str:
    # Format: arn:aws:dynamodb:<region>:<account>:table/<TableName>/stream/<label>
    parts = event_source_arn.split(":table/")
    if len(parts) < 2:
        return ""
    return parts[1].split("/")[0]


def _classify_delta(
    table_name: str,
    event_name: str,
    new_item: dict[str, Any],
    old_item: dict[str, Any],
) -> tuple[str, dict[str, Any]] | None:
    if event_name == "REMOVE":
        return None

    if table_name == ORDERS_TABLE_NAME:
        return ("ORDER_UPDATED", new_item)

    if table_name == WORKERS_STOCK_TABLE_NAME:
        entity_type = str(new_item.get("entityType", "")).upper()
        if entity_type in {"WORKER", "ATTENDANCE", "ADVANCE"}:
            return ("WAGE_UPDATED", new_item)
        if entity_type in {"STOCK", "PRICE_ALERT"}:
            return ("STOCK_UPDATED", new_item)
        if entity_type == "META" and new_item.get("lastEvent") == "WORKSHOP_RESET":
            return ("WORKSHOP_RESET", new_item)
        return None

    if table_name == FLOOR_EVENTS_TABLE_NAME:
        return ("FLOOR_EVENT_LOGGED", new_item)

    if table_name == APPROVALS_TABLE_NAME:
        # Emit strictly on state transitions so token registration, repeated saves,
        # and post-decision audit-archive updates never produce duplicate WS frames:
        #   1) APPROVAL_RESOLVED: status transitions into a terminal state for the first time.
        #   2) APPROVAL_CREATED: full card (`draftMessageRomanUrdu` or `standaloneVerify`)
        #      first appears while PENDING (partial token-registration stubs are skipped).
        new_status = str(new_item.get("status", "PENDING")).upper()
        old_status = str(old_item.get("status", "")).upper()
        if new_status in {"APPROVED", "EDITED_APPROVED", "REJECTED"}:
            if new_status != old_status:
                return ("APPROVAL_RESOLVED", new_item)
            return None

        new_ready = bool(new_item.get("draftMessageRomanUrdu") or new_item.get("standaloneVerify"))
        old_ready = bool(old_item.get("draftMessageRomanUrdu") or old_item.get("standaloneVerify"))
        if new_status == "PENDING" and new_ready and not old_ready:
            return ("APPROVAL_CREATED", new_item)
        return None

    return None


def _active_connection_ids() -> list[str]:
    conn_ids: list[str] = []
    scan_kwargs: dict[str, Any] = {"ProjectionExpression": "connectionId"}
    while True:
        resp = CONNECTIONS_TABLE.scan(**scan_kwargs)
        for item in resp.get("Items", []):
            cid = item.get("connectionId")
            if cid:
                conn_ids.append(cid)
        last_key = resp.get("LastEvaluatedKey")
        if not last_key:
            break
        scan_kwargs["ExclusiveStartKey"] = last_key
    return conn_ids


def _broadcast_frames(frames: list[dict[str, Any]]) -> int:
    if not frames:
        return 0
    conn_ids = _active_connection_ids()
    if not conn_ids:
        return 0

    sent = 0
    stale: set[str] = set()
    for frame in frames:
        encoded = json.dumps(frame).encode("utf-8")
        for cid in conn_ids:
            if cid in stale:
                continue
            try:
                APIGW.post_to_connection(ConnectionId=cid, Data=encoded)
                sent += 1
            except ClientError as exc:
                code = exc.response.get("Error", {}).get("Code", "")
                if code == "GoneException":
                    stale.add(cid)
                    CONNECTIONS_TABLE.delete_item(Key={"connectionId": cid})
    return sent


def handler(event: dict[str, Any], context: Any) -> dict[str, Any]:
    frames: list[dict[str, Any]] = []
    for record in event.get("Records", []):
        event_name = record.get("eventName", "")
        table_name = _table_name_from_arn(record.get("eventSourceARN", ""))
        ddb_payload = record.get("dynamodb") or {}
        new_item = _deserialize_image(ddb_payload.get("NewImage"))
        old_item = _deserialize_image(ddb_payload.get("OldImage"))

        classified = _classify_delta(table_name, event_name, new_item, old_item)
        if classified:
            delta_type, public_payload = classified
            # Belt-and-suspenders security guard: guarantee taskToken never escapes
            public_payload.pop("taskToken", None)
            public_payload.pop("task_token", None)
            frames.append(
                {
                    "type": delta_type,
                    "timestamp": _now_iso(),
                    "payload": public_payload,
                }
            )

    delivered = _broadcast_frames(frames)
    return {"framesEmitted": len(frames), "messagesDelivered": delivered}
