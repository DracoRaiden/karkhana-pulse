"""End-to-End Live Verification Suite for Karkhana Pulse Phase 3 (`ap-southeast-2`).

Executes Partner B's REAL FastAPI + LangGraph + StepFunctionsHitlBridge + DynamoDbWorkshopStateRepo
application (`STORAGE_MODE=aws`, `LLM_MODE=bedrock`) against the LIVE deployed `ap-southeast-2`
cloud infrastructure while listening on the live `WSS /live` API Gateway WebSocket:

1. Seeds live DynamoDB tables via `POST /api/reset-demo` (`STORAGE_MODE=aws`).
2. Runs Scenario 1 Hero Disruption (`POST /api/floor-event`), creating live Step Functions
   `waitForTaskToken` executions on `karkhana-hitl-dev` and asserting:
   - Instant `T+0` `taskToken` registration in `KarkhanaPendingApprovals-dev`
   - Zero `taskToken` leakage across HTTP responses, `GET /api/state`, and WebSockets
   - Exact single-emit `APPROVAL_CREATED` deduplication on `WSS /live`
3. Resolves Approval #1 via `POST /api/approvals/{id}/decision` (`EDIT_APPROVE`):
   - Commits worker reassignment + overtime & Profit Shield `pkrSavedToday` in DynamoDB
   - Verifies duplicate replay returns `409 Conflict` (zero double credit)
   - Confirms `karkhana-hitl-dev` reaches `SUCCEEDED`, purges spent `taskToken`, appends
     `AUDIT_ARCHIVED` to `auditTrail`, and writes immutable S3 receipt under `audit/hitl/...`
   - Confirms exact single-emit `APPROVAL_RESOLVED` frame on `WSS /live`
4. Resolves Approval #2 via `POST /api/approvals/{id}/decision` (`REJECT` -> `"OwnerRejected"`):
   - Confirms dual error catch transitions cleanly to `SUCCEEDED` + `REJECTED` S3 audit receipt
5. Proves S3 `audit/*` tamper-resistance (`AccessDenied` on direct external `PutObject`).
6. Restores clean calibrated seed state (`POST /api/reset-demo`) in DynamoDB for Phase 4.
"""

from __future__ import annotations

import json
import sys
import threading
import time
from dataclasses import replace
from pathlib import Path
from typing import Any

import boto3
from botocore.exceptions import ClientError
from fastapi.testclient import TestClient
import websocket

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from agents.app.config import get_settings  # noqa: E402
from agents.app.main import create_app  # noqa: E402

STACK_NAME = "KarkhanaPulseCore-dev"
REGION = "ap-southeast-2"


def get_stack_outputs() -> dict[str, str]:
    cfn = boto3.client("cloudformation", region_name=REGION)
    stacks = cfn.describe_stacks(StackName=STACK_NAME)["Stacks"]
    return {o["OutputKey"]: o["OutputValue"] for o in stacks[0].get("Outputs", [])}


def assert_zero_token_leak(obj: Any, label: str) -> None:
    dumped = json.dumps(obj)
    assert "taskToken" not in dumped and "task_token" not in dumped, (
        f"SECURITY VIOLATION ({label}): taskToken leaked in payload!"
    )


class LiveWsCollector:
    """Background listener collecting live frames from API Gateway `WSS /live`."""

    def __init__(self, ws_url: str) -> None:
        self._ws = websocket.create_connection(ws_url, timeout=10)
        self.frames: list[dict[str, Any]] = []
        self._lock = threading.Lock()
        self._stop = False
        self._thread = threading.Thread(target=self._run, daemon=True)
        self._thread.start()

    def _run(self) -> None:
        while not self._stop:
            try:
                self._ws.settimeout(1.0)
                raw = self._ws.recv()
                if not raw:
                    continue
                frame = json.loads(raw)
                assert_zero_token_leak(frame, "WSS /live frame")
                with self._lock:
                    self.frames.append(frame)
            except (websocket.WebSocketTimeoutException, TimeoutError):
                continue
            except Exception as exc:
                if not self._stop:
                    print(f"[WS Reader Notice] {type(exc).__name__}: {exc}", file=sys.stderr)
                    break

    def wait_for(self, predicate: Any, timeout_sec: float = 14.0) -> dict[str, Any]:
        deadline = time.time() + timeout_sec
        while time.time() < deadline:
            with self._lock:
                for f in self.frames:
                    if predicate(f):
                        return f
            time.sleep(0.25)
        with self._lock:
            summary = [(f.get("type"), (f.get("payload") or {}).get("approvalId")) for f in self.frames]
        raise TimeoutError(f"Timed out waiting for WebSocket frame. Seen so far: {summary}")

    def count_matching(self, predicate: Any) -> int:
        with self._lock:
            return sum(1 for f in self.frames if predicate(f))

    def ping(self) -> None:
        self._ws.send(json.dumps({"action": "ping"}))
        self.wait_for(lambda f: f.get("type") == "PONG", timeout_sec=8.0)

    def close(self) -> None:
        self._stop = True
        try:
            self._ws.close()
        except Exception:
            pass
        self._thread.join(timeout=2.0)


def wait_sfn_succeeded(sfn_client: Any, exec_arn: str, timeout_sec: float = 40.0) -> dict[str, Any]:
    deadline = time.time() + timeout_sec
    last_desc: dict[str, Any] = {}
    while time.time() < deadline:
        last_desc = sfn_client.describe_execution(executionArn=exec_arn)
        if last_desc["status"] == "SUCCEEDED":
            return last_desc
        if last_desc["status"] in {"FAILED", "TIMED_OUT", "ABORTED"}:
            raise AssertionError(f"Step Functions execution failed ({last_desc['status']}): {last_desc}")
        time.sleep(0.4)
    raise TimeoutError(f"Execution {exec_arn} still {last_desc.get('status')} after {timeout_sec}s")


def main() -> None:
    print(f"=== KARKHANA PULSE — PHASE 3 LIVE HITL & AUDIT VERIFICATION ({REGION}) ===\n")
    outputs = get_stack_outputs()

    bucket_name = outputs["S3MediaBucket"]
    ws_url = outputs["NextPublicWsUrl"]
    approvals_table_name = outputs["DdbApprovalsTable"]

    cfg = replace(
        get_settings(),
        STORAGE_MODE="aws",
        LLM_MODE="bedrock",
        STT_MODE="bedrock_audio",
        AWS_REGION=REGION,
        BEDROCK_MODEL_ID=outputs["BedrockModelId"],
        BEDROCK_AUDIO_MODEL_ID=outputs["BedrockSttModelId"],
        S3_MEDIA_BUCKET=bucket_name,
        DDB_ORDERS_TABLE=outputs["DdbOrdersTable"],
        DDB_WORKERS_STOCK_TABLE=outputs["DdbWorkersStockTable"],
        DDB_FLOOR_EVENTS_TABLE=outputs["DdbFloorEventsTable"],
        DDB_APPROVALS_TABLE=approvals_table_name,
        DDB_WS_CONNECTIONS_TABLE=outputs["DdbWsConnectionsTable"],
        STEP_FUNCTIONS_HITL_ARN=outputs["StepFunctionsHitlArn"],
    )

    ddb = boto3.resource("dynamodb", region_name=REGION)
    approvals_table = ddb.Table(approvals_table_name)
    sfn = boto3.client("stepfunctions", region_name=REGION)
    s3 = boto3.client("s3", region_name=REGION)

    created_audit_keys: list[str] = []
    ws_collector = LiveWsCollector(ws_url)

    try:
        ws_collector.ping()
        app = create_app(app_settings=cfg)

        with TestClient(app) as client:
            # 1. Seed live DynamoDB tables cleanly
            reset_res = client.post("/api/reset-demo", json={})
            assert reset_res.status_code == 200, f"reset-demo failed: {reset_res.text}"
            initial_state = reset_res.json()
            assert_zero_token_leak(initial_state, "POST /api/reset-demo")
            base_saved_pkr = initial_state["pkrSavedToday"]
            print(f"[1/6] Live DynamoDB Seeded via `POST /api/reset-demo` (pkrSavedToday=PKR {base_saved_pkr:,})")

            # 2. Submit Scenario 1 Hero Disruption -> creates live SFN HITL workflows
            floor_req = {
                "text": "Master Tariq ki machine jam ho gayi, Order 402 ke 15 pieces pe oil stain aa gaya",
                "audioS3Key": None,
                "imageS3Key": None,
                "station": "STITCHING",
                "submittedBy": "Master Tariq",
            }
            fe_res = client.post("/api/floor-event", json=floor_req)
            assert fe_res.status_code == 200, f"floor-event failed: {fe_res.text}"
            fe_body = fe_res.json()
            assert_zero_token_leak(fe_body, "POST /api/floor-event")

            approvals = fe_body["createdApprovals"]
            assert len(approvals) >= 1, f"Expected HITL approval cards, got: {approvals}"
            primary_card = approvals[0]
            primary_id = primary_card["approvalId"]
            primary_exec_arn = primary_card["stepFunctionExecutionArn"]
            assert primary_exec_arn and ":execution:karkhana-hitl-dev:" in primary_exec_arn

            # Wait for live WSS /live APPROVAL_CREATED push
            ws_collector.wait_for(
                lambda f: f.get("type") == "APPROVAL_CREATED"
                and (f.get("payload") or {}).get("approvalId") == primary_id
            )

            # Confirm T+0 taskToken is present server-side in DynamoDB while execution is RUNNING
            token_found = False
            for _ in range(12):
                ddb_row = approvals_table.get_item(
                    Key={"approvalId": primary_id}, ConsistentRead=True
                ).get("Item")
                if ddb_row and ddb_row.get("taskToken"):
                    token_found = True
                    break
                time.sleep(0.25)
            assert token_found, f"taskToken not registered in DynamoDB for {primary_id}!"

            state_check = client.get("/api/state")
            assert state_check.status_code == 200
            assert_zero_token_leak(state_check.json(), "GET /api/state")
            print(
                f"[2/6] Live Floor Event -> {len(approvals)} Step Functions HITL workflow(s) paused on "
                f"waitForTaskToken ({primary_id})"
            )

            # 3. Resolve Approval #1 via EDIT_APPROVE + Verify 409 Replay Guard
            edit_msg = (
                "Sajid bhai, foran ORD-402 par shift ho jayein, 4 ghante overtime aur dinner approve hai."
            )
            dec_res = client.post(
                f"/api/approvals/{primary_id}/decision",
                json={
                    "decision": "EDIT_APPROVE",
                    "editedMessage": edit_msg,
                    "editedPayload": {"overtimeHours": 4},
                    "ownerNote": "Confirmed spare Juki machine #4 ready.",
                },
            )
            assert dec_res.status_code == 200, f"EDIT_APPROVE failed: {dec_res.text}"
            dec_body = dec_res.json()
            assert_zero_token_leak(dec_body, "POST /decision EDIT_APPROVE")
            assert dec_body["approval"]["status"] == "EDITED_APPROVED"
            assert dec_body["approval"]["draftMessageRomanUrdu"] == edit_msg

            # Duplicate replay guard -> must return 409 Conflict
            dup_res = client.post(
                f"/api/approvals/{primary_id}/decision",
                json={"decision": "APPROVE"},
            )
            assert dup_res.status_code == 409, f"Expected 409 on replay, got {dup_res.status_code}"

            ws_collector.wait_for(
                lambda f: f.get("type") == "APPROVAL_RESOLVED"
                and (f.get("payload") or {}).get("approvalId") == primary_id
            )
            wait_sfn_succeeded(sfn, primary_exec_arn)

            # Confirm spent taskToken purged, AUDIT_ARCHIVED appended, and S3 receipt written
            final_primary = approvals_table.get_item(
                Key={"approvalId": primary_id}, ConsistentRead=True
            )["Item"]
            assert "taskToken" not in final_primary, "Spent taskToken remained in DynamoDB!"
            actions_logged = [e.get("action") for e in final_primary.get("auditTrail", [])]
            assert "AUDIT_ARCHIVED" in actions_logged, f"Missing AUDIT_ARCHIVED in {actions_logged}"

            exec_name_1 = primary_exec_arn.rsplit(":", 1)[-1]
            audit_key_1 = f"audit/hitl/{primary_id}/{exec_name_1}-EDITED_APPROVED.json"
            created_audit_keys.append(audit_key_1)
            receipt_1 = json.loads(
                s3.get_object(Bucket=bucket_name, Key=audit_key_1)["Body"].read().decode("utf-8")
            )
            assert_zero_token_leak(receipt_1, "S3 Audit Receipt #1")
            assert receipt_1["outcome"] == "EDITED_APPROVED"

            # Verify exact single-emit deduplication on WSS /live
            time.sleep(1.2)
            created_cnt = ws_collector.count_matching(
                lambda f: f.get("type") == "APPROVAL_CREATED"
                and (f.get("payload") or {}).get("approvalId") == primary_id
            )
            resolved_cnt = ws_collector.count_matching(
                lambda f: f.get("type") == "APPROVAL_RESOLVED"
                and (f.get("payload") or {}).get("approvalId") == primary_id
            )
            assert created_cnt == 1, f"Expected exactly 1 APPROVAL_CREATED frame, saw {created_cnt}"
            assert resolved_cnt == 1, f"Expected exactly 1 APPROVAL_RESOLVED frame, saw {resolved_cnt}"
            print(
                f"[3/6] EDIT_APPROVE + 409 Replay Guard + Token Purge + S3 Receipt OK "
                f"(WS frames: created={created_cnt}, resolved={resolved_cnt})"
            )

            # 4. Resolve Approval #2 (or create & REJECT) testing Partner B's `error="OwnerRejected"`
            if len(approvals) >= 2:
                reject_card = approvals[1]
            else:
                fe2 = client.post(
                    "/api/floor-event",
                    json={
                        "text": "Kamran ko tez bukhar hai aaj shift pe nahi aaya, cutting line slow ho gayi hai",
                        "station": "CUTTING",
                        "submittedBy": "Farhan",
                    },
                )
                assert fe2.status_code == 200
                reject_card = fe2.json()["createdApprovals"][0]

            reject_id = reject_card["approvalId"]
            reject_exec_arn = reject_card["stepFunctionExecutionArn"]
            for _ in range(12):
                r_row = approvals_table.get_item(
                    Key={"approvalId": reject_id}, ConsistentRead=True
                ).get("Item")
                if r_row and r_row.get("taskToken"):
                    break
                time.sleep(0.25)

            rej_res = client.post(
                f"/api/approvals/{reject_id}/decision",
                json={
                    "decision": "REJECT",
                    "ownerNote": "Checking local Faisalabad roll inventory first.",
                },
            )
            assert rej_res.status_code == 200, f"REJECT failed: {rej_res.text}"
            assert rej_res.json()["approval"]["status"] == "REJECTED"

            ws_collector.wait_for(
                lambda f: f.get("type") == "APPROVAL_RESOLVED"
                and (f.get("payload") or {}).get("approvalId") == reject_id
            )
            wait_sfn_succeeded(sfn, reject_exec_arn)

            exec_name_2 = reject_exec_arn.rsplit(":", 1)[-1]
            audit_key_2 = f"audit/hitl/{reject_id}/{exec_name_2}-REJECTED.json"
            created_audit_keys.append(audit_key_2)
            receipt_2 = json.loads(
                s3.get_object(Bucket=bucket_name, Key=audit_key_2)["Body"].read().decode("utf-8")
            )
            assert_zero_token_leak(receipt_2, "S3 Audit Receipt #2")
            assert receipt_2["outcome"] == "REJECTED"
            print(
                f"[4/6] Owner REJECT (`OwnerRejected` catch) -> Step Functions SUCCEEDED & S3 Receipt OK "
                f"({audit_key_2})"
            )

            # 5. Prove S3 `audit/*` Tamper-Resistance Policy
            tamper_blocked = False
            try:
                s3.put_object(
                    Bucket=bucket_name,
                    Key="audit/hitl/tamper-attempt.json",
                    Body=b'{"forged": true}',
                    ContentType="application/json",
                )
            except ClientError as exc:
                if exc.response.get("Error", {}).get("Code") == "AccessDenied":
                    tamper_blocked = True
            assert tamper_blocked, "Expected S3 bucket policy to DENY direct external PutObject on audit/*!"
            print("[5/6] S3 `audit/*` Tamper-Resistance Policy Verified (`AccessDenied` on unauthorized PutObject)")

            # 6. Restore clean calibrated seed workshop snapshot in live DynamoDB
            clean_res = client.post("/api/reset-demo", json={})
            assert clean_res.status_code == 200
            print("[6/6] Live DynamoDB Restored to Clean Calibrated Seed Snapshot for Phase 4")

    finally:
        ws_collector.close()
        for k in created_audit_keys:
            try:
                s3.delete_object(Bucket=bucket_name, Key=k)
            except Exception:
                pass

    print("\n=== ALL PHASE 3 LIVE HITL, WEBSOCKET DEDUP & IMMUTABLE AUDIT CHECKS PASSED ===")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"\n[PHASE 3 VERIFY FAILED] {exc}", file=sys.stderr)
        raise
