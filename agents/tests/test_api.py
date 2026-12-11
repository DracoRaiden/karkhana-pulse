"""Integration tests for Karkhana Pulse FastAPI routes, camelCase wire parity,
WebSocket live broadcasts, and strict Step Functions taskToken isolation.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from agents.app.main import create_app

REPO_ROOT = Path(__file__).resolve().parents[2]
DEMO_SCENARIOS_PATH = REPO_ROOT / "agents" / "fixtures" / "demo_scenarios.json"
CAMEL_KEY_RE = re.compile(r"^[a-z][a-zA-Z0-9]*$")


def _assert_camel_case_and_no_task_token(obj: Any, path: str = "root") -> None:
    """Recursively verify every JSON key is strict camelCase and never leaks taskToken."""
    if isinstance(obj, dict):
        for key, value in obj.items():
            assert key not in ("taskToken", "task_token"), (
                f"SECURITY VIOLATION: '{key}' leaked at {path}"
            )
            assert CAMEL_KEY_RE.match(key), (
                f"Non-camelCase key '{key}' found at {path}"
            )
            _assert_camel_case_and_no_task_token(value, f"{path}.{key}")
    elif isinstance(obj, list):
        for idx, item in enumerate(obj):
            _assert_camel_case_and_no_task_token(item, f"{path}[{idx}]")


@pytest.fixture()
def client() -> TestClient:
    app = create_app()
    with TestClient(app) as test_client:
        yield test_client


def test_health_and_state_and_upload_url(client: TestClient) -> None:
    health_res = client.get("/health")
    assert health_res.status_code == 200
    health_body = health_res.json()
    _assert_camel_case_and_no_task_token(health_body)
    assert health_body["status"] == "ok"
    assert health_body["storageMode"] == "local"
    assert health_body["isSyntheticData"] is True

    state_res = client.get("/api/state")
    assert state_res.status_code == 200
    state_body = state_res.json()
    _assert_camel_case_and_no_task_token(state_body)
    assert state_body["isSyntheticData"] is True
    assert len(state_body["orders"]) == 6
    assert len(state_body["workers"]) == 8
    assert len(state_body["stock"]) == 5

    upload_res = client.post(
        "/api/upload-url",
        json={
            "filename": "oil_stain_polo.jpg",
            "contentType": "image/jpeg",
            "mediaType": "image",
        },
    )
    assert upload_res.status_code == 200
    upload_body = upload_res.json()
    _assert_camel_case_and_no_task_token(upload_body)
    assert upload_body["expiresInSeconds"] == 300
    assert upload_body["s3Key"].startswith("uploads/image/")
    assert upload_body["uploadUrl"].endswith(upload_body["s3Key"])

    # Exercise local dev upload helper
    put_res = client.put(
        f"/api/local-upload/{upload_body['s3Key']}",
        content=b"synthetic-jpeg-bytes",
    )
    assert put_res.status_code == 200
    put_body = put_res.json()
    _assert_camel_case_and_no_task_token(put_body)
    assert put_body["sizeBytes"] == len(b"synthetic-jpeg-bytes")


def test_bootstrap_and_reset_demo(client: TestClient) -> None:
    boot_res = client.post(
        "/api/bootstrap",
        json={
            "chatText": None,
            "imageS3Key": None,
            "useSampleFixture": True,
        },
    )
    assert boot_res.status_code == 200
    boot_body = boot_res.json()
    _assert_camel_case_and_no_task_token(boot_body)
    assert boot_body["ordersSeeded"] == 6
    assert boot_body["workersSeeded"] == 8
    assert boot_body["stockSeeded"] == 5
    assert boot_body["state"]["isSyntheticData"] is True

    reset_res = client.post("/api/reset-demo", json={})
    assert reset_res.status_code == 200
    reset_body = reset_res.json()
    _assert_camel_case_and_no_task_token(reset_body)
    assert reset_body["pkrSavedToday"] == 12500
    assert reset_body["pkrAtRisk"] == 0


def test_end_to_end_scenarios_approvals_duplicate_guard_and_ws_broadcasts(
    client: TestClient,
) -> None:
    scenarios = json.loads(DEMO_SCENARIOS_PATH.read_text(encoding="utf-8"))["scenarios"]
    scenario_1 = scenarios[0]["request"]
    scenario_2 = scenarios[1]["request"]
    scenario_3 = scenarios[2]["request"]

    with client.websocket_connect("/ws/live") as ws:
        # 1. Hero Disruption (Scenario 1)
        res1 = client.post("/api/floor-event", json=scenario_1)
        assert res1.status_code == 200
        body1 = res1.json()
        _assert_camel_case_and_no_task_token(body1)

        assert body1["parsedEvent"]["orderCode"] == "ORD-402"
        assert body1["rippleImpact"]["cutoffBreached"] is True
        assert body1["rippleImpact"]["penaltyAtRiskPkr"] == 45000
        assert body1["updatedState"]["pkrAtRisk"] == 45000

        created_types = {c["actionType"] for c in body1["createdApprovals"]}
        assert "OVERTIME_REASSIGN" in created_types
        assert "SUPPLIER_PO" in created_types
        assert "WORKER_WAGE_REVIEW" in created_types

        # Drain and inspect all WS frames emitted by Scenario 1
        # Expect: 1 FLOOR_EVENT_LOGGED + 3 ORDER_UPDATED (401,402,405) + 1 STOCK_UPDATED
        # + 1 WAGE_UPDATED + len(createdApprovals) APPROVAL_CREATED
        expected_frame_count = 1 + 3 + 1 + 1 + len(body1["createdApprovals"])
        ws_frames = [ws.receive_json() for _ in range(expected_frame_count)]
        ws_types = [frame["type"] for frame in ws_frames]
        for frame in ws_frames:
            _assert_camel_case_and_no_task_token(frame)
        assert "FLOOR_EVENT_LOGGED" in ws_types
        assert "ORDER_UPDATED" in ws_types
        assert "STOCK_UPDATED" in ws_types
        assert "WAGE_UPDATED" in ws_types
        assert "APPROVAL_CREATED" in ws_types

        # Verify GET /api/state never exposes taskToken
        state_after_s1 = client.get("/api/state").json()
        _assert_camel_case_and_no_task_token(state_after_s1)
        assert len(state_after_s1["pendingApprovals"]) == len(body1["createdApprovals"])

        # 2. Owner approves OVERTIME_REASSIGN via EDIT_APPROVE
        ot_card = next(
            c for c in body1["createdApprovals"] if c["actionType"] == "OVERTIME_REASSIGN"
        )
        approval_id = ot_card["approvalId"]

        dec_res = client.post(
            f"/api/approvals/{approval_id}/decision",
            json={
                "decision": "EDIT_APPROVE",
                "editedMessage": "Sajid bhai, foran ORD-402 par shift ho jayein, 4h OT + dinner approve hai.",
                "editedPayload": {"overtimeHours": 4},
                "ownerNote": "Spare Juki #4 confirmed ready.",
            },
        )
        assert dec_res.status_code == 200
        dec_body = dec_res.json()
        _assert_camel_case_and_no_task_token(dec_body)
        assert dec_body["approval"]["status"] == "EDITED_APPROVED"
        assert dec_body["updatedState"]["pkrAtRisk"] == 0
        assert dec_body["updatedState"]["pkrSavedToday"] == 12500 + 43320

        # Drain WS frames from approval resolution: APPROVAL_RESOLVED + 2 ORDER_UPDATED + 1 WAGE_UPDATED
        resolved_frames = [ws.receive_json() for _ in range(4)]
        for frame in resolved_frames:
            _assert_camel_case_and_no_task_token(frame)
        resolved_types = [f["type"] for f in resolved_frames]
        assert "APPROVAL_RESOLVED" in resolved_types
        assert "ORDER_UPDATED" in resolved_types
        assert "WAGE_UPDATED" in resolved_types

        # 3. Duplicate approval decision MUST return 409 Conflict
        dup_res = client.post(
            f"/api/approvals/{approval_id}/decision",
            json={"decision": "APPROVE"},
        )
        assert dup_res.status_code == 409

        # 4. Unknown approval ID MUST return 404
        not_found_res = client.post(
            "/api/approvals/apr-does-not-exist/decision",
            json={"decision": "APPROVE"},
        )
        assert not_found_res.status_code == 404

        # 5. Reset demo over WS emits WORKSHOP_RESET
        reset_res = client.post("/api/reset-demo", json={})
        assert reset_res.status_code == 200
        reset_frame = ws.receive_json()
        _assert_camel_case_and_no_task_token(reset_frame)
        assert reset_frame["type"] == "WORKSHOP_RESET"

    # 6. Scenario 2 (Piece-rate credit) & Scenario 3 (Worker absence)
    res2 = client.post("/api/floor-event", json=scenario_2)
    assert res2.status_code == 200
    body2 = res2.json()
    _assert_camel_case_and_no_task_token(body2)
    assert body2["parsedEvent"]["goodQty"] == 40
    assert body2["createdApprovals"] == []
    assert body2["rippleImpact"] is None
    bilal = next(w for w in body2["updatedState"]["workers"] if w["workerId"] == "W-02")
    assert bilal["accruedWagePkr"] == 5280 + 8800

    res3 = client.post("/api/floor-event", json=scenario_3)
    assert res3.status_code == 200
    body3 = res3.json()
    _assert_camel_case_and_no_task_token(body3)
    assert body3["parsedEvent"]["workerAbsent"] is True
    kamran = next(w for w in body3["updatedState"]["workers"] if w["workerId"] == "W-03")
    assert kamran["isAvailable"] is False
    assert any(
        c["actionType"] == "OVERTIME_REASSIGN" for c in body3["createdApprovals"]
    )


def test_validation_and_unknown_order_safety(client: TestClient) -> None:
    # Empty floor event payload returns 400
    bad_res = client.post(
        "/api/floor-event",
        json={
            "text": "   ",
            "audioS3Key": None,
            "imageS3Key": None,
            "station": "STITCHING",
            "submittedBy": "Master Tariq",
        },
    )
    assert bad_res.status_code == 400

    # Unknown order code never crashes the server
    unknown_res = client.post(
        "/api/floor-event",
        json={
            "text": "Order 999 ke 10 pieces complete ho gaye",
            "station": "STITCHING",
            "submittedBy": "Master Tariq",
        },
    )
    assert unknown_res.status_code == 200
    unknown_body = unknown_res.json()
    _assert_camel_case_and_no_task_token(unknown_body)
    assert unknown_body["parsedEvent"]["orderCode"] == "ORD-999"
