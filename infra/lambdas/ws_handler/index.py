"""API Gateway WebSocket ($connect, $disconnect, $default) Lambda handler.

Manages active client connectionIds in `DDB_WS_CONNECTIONS_TABLE` with a 24h TTL
and replies with a camelCase `PONG` frame on `$default` heartbeat messages.
"""

from __future__ import annotations

import json
import os
import time
from datetime import datetime, timezone
from typing import Any

import boto3

DDB = boto3.resource("dynamodb")
TABLE_NAME = os.environ["DDB_WS_CONNECTIONS_TABLE"]
CONNECTIONS_TABLE = DDB.Table(TABLE_NAME)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def handler(event: dict[str, Any], context: Any) -> dict[str, Any]:
    req_ctx = event.get("requestContext") or {}
    route_key = req_ctx.get("routeKey", "$default")
    connection_id = req_ctx.get("connectionId")

    if not connection_id:
        return {"statusCode": 400, "body": "Missing connectionId"}

    if route_key == "$connect":
        CONNECTIONS_TABLE.put_item(
            Item={
                "connectionId": connection_id,
                "connectedAt": _now_iso(),
                "expiresAt": int(time.time()) + 86400,
            }
        )
        return {"statusCode": 200, "body": "Connected"}

    if route_key == "$disconnect":
        CONNECTIONS_TABLE.delete_item(Key={"connectionId": connection_id})
        return {"statusCode": 200, "body": "Disconnected"}

    # $default route: respond with a camelCase heartbeat acknowledgment
    domain = req_ctx.get("domainName")
    stage = req_ctx.get("stage")
    reply = {
        "type": "PONG",
        "timestamp": _now_iso(),
        "payload": {"connectionId": connection_id},
    }
    if domain and stage:
        apigw = boto3.client(
            "apigatewaymanagementapi",
            endpoint_url=f"https://{domain}/{stage}",
        )
        try:
            apigw.post_to_connection(
                ConnectionId=connection_id,
                Data=json.dumps(reply).encode("utf-8"),
            )
        except Exception:
            pass

    return {"statusCode": 200, "body": json.dumps(reply)}
