"""End-to-End Live Verification Suite for Karkhana Pulse Phase 1 (`ap-southeast-2`).

Proves all Phase 1 serverless infrastructure live against the deployed stack:
1. `GET /api/health` & `POST /api/upload-url` + S3 browser CORS preflight + live pre-signed PUT.
2. Live WebSocket (`WSS /live`) connection, `$default` `PONG` heartbeat, and real-time
   `ORDER_UPDATED` push triggered by writing to `KarkhanaOrders-dev` DynamoDB Stream.
3. AWS Step Functions Standard Workflow (`karkhana-hitl-dev` `.waitForTaskToken`):
   - `StartExecution` -> persists `taskToken` + `stepFunctionExecutionArn` in `KarkhanaPendingApprovals-dev`
   - Real-time `APPROVAL_CREATED` WebSocket frame arrives with `taskToken` STRICTLY STRIPPED
   - `SendTaskSuccess` (`EDIT_APPROVE`) resumes execution to `SUCCEEDED`, strips spent `taskToken`
     in DynamoDB, and pushes `APPROVAL_RESOLVED` live over WebSocket.
4. Prints the complete `.env` handoff block for Partner B (`/agents` & `/web`).
"""

from __future__ import annotations

import json
import sys
import time
import uuid
from datetime import datetime, timezone
from typing import Any

import boto3
import httpx
import websocket

STACK_NAME = "KarkhanaPulseCore-dev"
REGION = "ap-southeast-2"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def get_stack_outputs(region: str = REGION, stack_name: str = STACK_NAME) -> dict[str, str]:
    cfn = boto3.client("cloudformation", region_name=region)
    stacks = cfn.describe_stacks(StackName=stack_name)["Stacks"]
    if not stacks:
        raise RuntimeError(f"Stack {stack_name} not found in {region}")
    return {o["OutputKey"]: o["OutputValue"] for o in stacks[0].get("Outputs", [])}


def _recv_matching_ws(
    ws: websocket.WebSocket,
    predicate: Any,
    timeout_sec: float = 12.0,
) -> dict[str, Any]:
    deadline = time.time() + timeout_sec
    seen: list[str] = []
    while time.time() < deadline:
        ws.settimeout(max(0.5, deadline - time.time()))
        raw = ws.recv()
        if not raw:
            continue
        frame = json.loads(raw)
        seen.append(frame.get("type", "UNKNOWN"))
        # Global security assertion on EVERY frame over WSS /live
        payload = frame.get("payload") or {}
        assert "taskToken" not in payload and "task_token" not in payload, (
            f"SECURITY VIOLATION: taskToken leaked in WebSocket frame! {frame}"
        )
        if predicate(frame):
            return frame
    raise TimeoutError(f"Timed out waiting for expected WebSocket frame (saw: {seen})")


def main() -> None:
    print(f"=== KARKHANA PULSE — PHASE 1 LIVE END-TO-END VERIFICATION ({REGION}) ===\n")
    outputs = get_stack_outputs()

    api_url = outputs["NextPublicApiUrl"]
    ws_url = outputs["NextPublicWsUrl"]
    bucket_name = outputs["S3MediaBucket"]
    orders_table_name = outputs["DdbOrdersTable"]
    approvals_table_name = outputs["DdbApprovalsTable"]
    sfn_arn = outputs["StepFunctionsHitlArn"]

    ddb = boto3.resource("dynamodb", region_name=REGION)
    s3 = boto3.client("s3", region_name=REGION)
    sfn = boto3.client("stepfunctions", region_name=REGION)

    orders_table = ddb.Table(orders_table_name)
    approvals_table = ddb.Table(approvals_table_name)

    # -------------------------------------------------------------------------
    # 1. HTTP API Health + Pre-signed S3 Upload + Browser CORS Preflight
    # -------------------------------------------------------------------------
    with httpx.Client(timeout=15.0) as http:
        health_resp = http.get(f"{api_url}/api/health")
        assert health_resp.status_code == 200, f"Health failed: {health_resp.text}"
        print(f"[1/4] HTTP API Health OK -> {health_resp.json()}")

        up_req = {
            "filename": "phase1_verify_swatch.png",
            "contentType": "image/png",
            "mediaType": "image",
        }
        up_resp = http.post(f"{api_url}/api/upload-url", json=up_req)
        assert up_resp.status_code == 200, f"upload-url failed: {up_resp.text}"
        up_data = up_resp.json()
        upload_url = up_data["uploadUrl"]
        s3_key = up_data["s3Key"]
        assert up_data["expiresInSeconds"] == 300

        # Simulate browser CORS OPTIONS preflight from http://localhost:3000 directly against S3
        cors_resp = http.options(
            upload_url.split("?")[0],
            headers={
                "Origin": "http://localhost:3000",
                "Access-Control-Request-Method": "PUT",
                "Access-Control-Request-Headers": "content-type",
            },
        )
        assert cors_resp.status_code in (200, 204), f"S3 CORS preflight failed: {cors_resp.status_code}"
        assert cors_resp.headers.get("access-control-allow-origin") == "http://localhost:3000"

        # Upload real payload via pre-signed PUT
        sample_bytes = b"\x89PNG\r\n\x1a\nphase1-synthetic-verification"
        put_resp = http.put(
            upload_url,
            content=sample_bytes,
            headers={"Content-Type": "image/png", "Origin": "http://localhost:3000"},
        )
        assert put_resp.status_code == 200, f"S3 pre-signed PUT failed: {put_resp.text}"

    head = s3.head_object(Bucket=bucket_name, Key=s3_key)
    assert head["ContentLength"] == len(sample_bytes)
    print(f"[2/4] Pre-signed S3 PUT & localhost:3000 CORS OK -> s3://{bucket_name}/{s3_key}")

    # -------------------------------------------------------------------------
    # 2. Live WebSocket (`WSS /live`) + DynamoDB Stream `ORDER_UPDATED` Push
    # -------------------------------------------------------------------------
    ws = websocket.create_connection(ws_url, timeout=10)
    test_order_code = f"ORD-VERIFY-{uuid.uuid4().hex[:6].upper()}"
    test_approval_id = f"apr-verify-{uuid.uuid4().hex[:8]}"

    try:
        ws.send(json.dumps({"action": "ping"}))
        pong = _recv_matching_ws(ws, lambda f: f.get("type") == "PONG", timeout_sec=8.0)
        print(f"[3/4] WebSocket Connected & PONG OK -> {ws_url} (conn={pong['payload']['connectionId']})")

        orders_table.put_item(
            Item={
                "orderCode": test_order_code,
                "orderId": "ord-verify-001",
                "clientName": "Nordic Wear Synthetic Test",
                "productName": "Navy Export Polo (Synthetic)",
                "totalQty": 120,
                "completedQty": 45,
                "defectQty": 0,
                "currentStage": "STITCHING",
                "status": "ON_TRACK",
                "deadlineIso": "2026-12-18T18:00:00+05:00",
                "isSyntheticData": True,
            }
        )

        order_frame = _recv_matching_ws(
            ws,
            lambda f: f.get("type") == "ORDER_UPDATED"
            and f.get("payload", {}).get("orderCode") == test_order_code,
            timeout_sec=12.0,
        )
        print(
            f"      Real-time DDB Stream -> WebSocket ORDER_UPDATED received for {order_frame['payload']['orderCode']}!"
        )

        # ---------------------------------------------------------------------
        # 3. Step Functions `waitForTaskToken` HITL + `taskToken` Isolation
        # ---------------------------------------------------------------------
        sfn_input = {
            "approvalId": test_approval_id,
            "actionType": "OVERTIME_REASSIGN",
            "orderCode": test_order_code,
            "title": "Synthetic Phase 1 HITL Test",
            "fixCostPkr": 1680,
            "pkrProtected": 45000,
            "netPkrSaved": 43320,
            "standaloneVerify": True,
            "proposedPayload": {
                "fromOrderCode": "ORD-405",
                "toOrderCode": test_order_code,
                "workerId": "W-04",
                "overtimeHours": 4,
            },
        }
        start_res = sfn.start_execution(
            stateMachineArn=sfn_arn,
            name=test_approval_id,
            input=json.dumps(sfn_input),
        )
        exec_arn = start_res["executionArn"]

        # Poll PendingApprovals for taskToken persistence (~1.5-3s due to 1s SettleInitialWrite)
        task_token = None
        for _ in range(15):
            item = approvals_table.get_item(
                Key={"approvalId": test_approval_id},
                ConsistentRead=True,
            ).get("Item")
            if item and item.get("taskToken"):
                task_token = item["taskToken"]
                assert item["stepFunctionExecutionArn"] == exec_arn
                break
            time.sleep(0.5)

        assert task_token, "Step Functions did not persist taskToken into PendingApprovals!"

        created_frame = _recv_matching_ws(
            ws,
            lambda f: f.get("type") == "APPROVAL_CREATED"
            and f.get("payload", {}).get("approvalId") == test_approval_id,
            timeout_sec=12.0,
        )
        assert "taskToken" not in created_frame["payload"]

        # Resume workflow with owner EDIT_APPROVE callback
        resolved_iso = _now_iso()
        sfn.send_task_success(
            taskToken=task_token,
            output=json.dumps(
                {
                    "approvalId": test_approval_id,
                    "decision": "EDIT_APPROVE",
                    "status": "EDITED_APPROVED",
                    "finalMessage": "Sajid bhai, shift to ORD-402 immediately (synthetic verify).",
                    "finalPayload": sfn_input["proposedPayload"],
                    "ownerNote": "Phase 1 automated HITL verification.",
                    "resolvedAt": resolved_iso,
                }
            ),
        )

        resolved_frame = _recv_matching_ws(
            ws,
            lambda f: f.get("type") == "APPROVAL_RESOLVED"
            and f.get("payload", {}).get("approvalId") == test_approval_id,
            timeout_sec=12.0,
        )
        assert resolved_frame["payload"]["status"] == "EDITED_APPROVED"
        assert "taskToken" not in resolved_frame["payload"]

        # Confirm SFN execution reached SUCCEEDED and spent taskToken was removed from DynamoDB
        for _ in range(12):
            desc = sfn.describe_execution(executionArn=exec_arn)
            if desc["status"] == "SUCCEEDED":
                break
            time.sleep(0.5)
        assert desc["status"] == "SUCCEEDED", f"Expected SUCCEEDED, got {desc['status']}"

        final_ddb = approvals_table.get_item(
            Key={"approvalId": test_approval_id},
            ConsistentRead=True,
        )["Item"]
        assert "taskToken" not in final_ddb, "Spent taskToken was not removed after resolution!"
        print(
            f"[4/4] Step Functions waitForTaskToken HITL + taskToken Security Isolation OK -> {exec_arn}"
        )

    finally:
        ws.close()
        # Cleanup verification fixtures
        orders_table.delete_item(Key={"orderCode": test_order_code})
        approvals_table.delete_item(Key={"approvalId": test_approval_id})
        s3.delete_object(Bucket=bucket_name, Key=s3_key)

    print("\n================ PARTNER B `.env` HANDOFF BLOCK ================")
    print("STORAGE_MODE=aws")
    print(f"AWS_REGION={outputs['AwsRegion']}")
    print(f"BEDROCK_MODEL_ID={outputs['BedrockModelId']}")
    print(f"BEDROCK_STT_MODEL_ID={outputs['BedrockSttModelId']}")
    print("TRANSCRIBE_LANGUAGE_CODE=ur-PK")
    print(f"S3_MEDIA_BUCKET={bucket_name}")
    print(f"DDB_ORDERS_TABLE={orders_table_name}")
    print(f"DDB_WORKERS_STOCK_TABLE={outputs['DdbWorkersStockTable']}")
    print(f"DDB_FLOOR_EVENTS_TABLE={outputs['DdbFloorEventsTable']}")
    print(f"DDB_APPROVALS_TABLE={approvals_table_name}")
    print(f"DDB_WS_CONNECTIONS_TABLE={outputs['DdbWsConnectionsTable']}")
    print(f"STEP_FUNCTIONS_HITL_ARN={sfn_arn}")
    print(f"NEXT_PUBLIC_API_URL={api_url}")
    print(f"NEXT_PUBLIC_WS_URL={ws_url}")
    print("================================================================")
    print(f"Partner B Scoped IAM User: {outputs['PartnerBIamUserName']}")
    print("\n=== ALL PHASE 1 LIVE CHECKS PASSED ===")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"\n[PHASE 1 VERIFY FAILED] {exc}", file=sys.stderr)
        sys.exit(1)
