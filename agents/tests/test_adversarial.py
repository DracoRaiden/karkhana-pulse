"""Adversarial & Edge-Case Stress Test Suite for Karkhana Pulse API & Engines.

Covers 11 real-world failure modes:
  1. Heavy Roman Urdu typo phrasing
  2. Completely empty / whitespace floor-event submissions -> 400
  3. Unknown order reference ("ORD-999 ki machine ruk gayi") -> graceful, no 500
  4. Unrelated conversational noise ("chai le aao sab ke liye") -> zero bogus approvals
  5. Rapid duplicate & concurrent APPROVE clicks -> strict 409 + single PKR/wage credit
  6. REJECT followed by APPROVE -> strict 409
  7. EDIT_APPROVE with custom buyer/supplier message -> persisted in card & auditTrail, zero taskToken leak
  8. Path traversal on local-upload, local-media, URL-encoded keys, and floor-event imageS3Key
  9. Mid-session POST /api/reset-demo after Scenario 1 + approval -> exact seed restoration
 10. Malformed / sparse .txt chat bootstrap -> succeeds & enforces isSyntheticData: true
 11. Negative and absurd oversized quantities -> safely clamped/capped
"""

from __future__ import annotations

import json
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from agents.app.config import get_settings
from agents.app.main import create_app

REPO_ROOT = Path(__file__).resolve().parents[2]
DEMO_SCENARIOS_PATH = REPO_ROOT / "agents" / "fixtures" / "demo_scenarios.json"


def _assert_no_task_token(payload: Any) -> None:
    serialized = json.dumps(payload)
    assert "taskToken" not in serialized
    assert "task_token" not in serialized


@pytest.fixture()
def client(tmp_path: Path) -> TestClient:
    cfg = replace(get_settings(), LOCAL_UPLOAD_DIR=tmp_path / "uploads")
    app = create_app(app_settings=cfg)
    with TestClient(app) as test_client:
        yield test_client


# ---------------------------------------------------------------------------
# 1. Heavy Roman Urdu typo phrasing
# ---------------------------------------------------------------------------
def test_adversarial_heavy_roman_urdu_typos_oil_stain(client: TestClient) -> None:
    res = client.post(
        "/api/floor-event",
        json={
            "text": "order 402 me 12 shirt khrab ho gai oil lg gya",
            "station": "STITCHING",
            "submittedBy": "Master Tariq",
        },
    )
    assert res.status_code == 200
    body = res.json()
    _assert_no_task_token(body)

    parsed = body["parsedEvent"]
    assert parsed["orderCode"] == "ORD-402"
    assert parsed["goodQty"] == 0
    assert parsed["defectAssessment"] is not None
    assert parsed["defectAssessment"]["severity"] == "SCRAP"
    assert parsed["defectAssessment"]["defectQty"] == 12
    assert parsed["defectAssessment"]["defectType"] == "machine_oil_stain"
    assert parsed["defectAssessment"]["extraMaterialSku"] == "MAT-01"
    assert parsed["defectAssessment"]["extraMaterialQty"] == pytest.approx(9.0)

    # MAT-01 drops from 26.0m -> 17.0m (< 20.0m threshold) -> triggers SUPPLIER_PO
    mat_01 = next(s for s in body["updatedState"]["stock"] if s["sku"] == "MAT-01")
    assert mat_01["currentQty"] == pytest.approx(17.0)
    action_types = {c["actionType"] for c in body["createdApprovals"]}
    assert "SUPPLIER_PO" in action_types
    assert "WORKER_WAGE_REVIEW" in action_types


# ---------------------------------------------------------------------------
# 2. Completely empty / whitespace floor-event submissions -> 400
# ---------------------------------------------------------------------------
@pytest.mark.parametrize(
    "payload",
    [
        {
            "text": None,
            "audioS3Key": None,
            "imageS3Key": None,
            "station": "STITCHING",
            "submittedBy": "Master Tariq",
        },
        {
            "text": "   \t\n  ",
            "audioS3Key": "   ",
            "imageS3Key": "",
            "station": "CUTTING",
            "submittedBy": "Farhan",
        },
    ],
)
def test_adversarial_empty_floor_event_returns_400(
    client: TestClient, payload: dict[str, Any]
) -> None:
    res = client.post("/api/floor-event", json=payload)
    assert res.status_code == 400
    body = res.json()
    assert "detail" in body
    assert isinstance(body["detail"], str) and len(body["detail"]) > 10


# ---------------------------------------------------------------------------
# 3. Unknown order reference ("ORD-999 ki machine ruk gayi") -> no 500 crash
# ---------------------------------------------------------------------------
def test_adversarial_unknown_order_machine_down_graceful(client: TestClient) -> None:
    res = client.post(
        "/api/floor-event",
        json={
            "text": "ORD-999 ki machine ruk gayi",
            "station": "STITCHING",
            "submittedBy": "Master Tariq",
        },
    )
    assert res.status_code == 200
    body = res.json()
    _assert_no_task_token(body)

    assert body["parsedEvent"]["orderCode"] == "ORD-999"
    assert body["parsedEvent"]["machineDown"] is True
    assert body["rippleImpact"] is not None
    assert body["rippleImpact"]["primaryOrderCode"] == "ORD-999"
    assert body["rippleImpact"]["delayHours"] == pytest.approx(0.0)
    assert "No matching active order" in body["rippleImpact"]["summary"]
    assert body["createdApprovals"] == []
    # Event is still logged cleanly in floorEvents
    assert any(
        e["orderCode"] == "ORD-999" for e in body["updatedState"]["floorEvents"]
    )


# ---------------------------------------------------------------------------
# 4. Unrelated conversational noise -> graceful, zero bogus approvals
# ---------------------------------------------------------------------------
def test_adversarial_conversational_noise_zero_bogus_approvals(
    client: TestClient,
) -> None:
    before = client.get("/api/state").json()
    res = client.post(
        "/api/floor-event",
        json={
            "text": "chai le aao sab ke liye",
            "station": "STITCHING",
            "submittedBy": "Master Tariq",
        },
    )
    assert res.status_code == 200
    body = res.json()
    _assert_no_task_token(body)

    parsed = body["parsedEvent"]
    assert parsed["orderCode"] is None
    assert parsed["goodQty"] == 0
    assert parsed["defectAssessment"] is None
    assert parsed["machineDown"] is False
    assert parsed["workerAbsent"] is False
    assert body["rippleImpact"] is None
    assert body["createdApprovals"] == []
    assert body["updatedState"]["pkrAtRisk"] == before["pkrAtRisk"]
    assert body["updatedState"]["pkrSavedToday"] == before["pkrSavedToday"]
    assert body["updatedState"]["pendingApprovals"] == []


# ---------------------------------------------------------------------------
# 5. Rapid duplicate & concurrent APPROVE clicks -> 200 + 409, single credit
# ---------------------------------------------------------------------------
def test_adversarial_rapid_duplicate_approve_is_atomic(client: TestClient) -> None:
    scenarios = json.loads(DEMO_SCENARIOS_PATH.read_text(encoding="utf-8"))["scenarios"]
    s1_body = client.post("/api/floor-event", json=scenarios[0]["request"]).json()
    ot_card = next(
        c for c in s1_body["createdApprovals"] if c["actionType"] == "OVERTIME_REASSIGN"
    )
    approval_id = ot_card["approvalId"]
    sajid_before = next(
        w for w in s1_body["updatedState"]["workers"] if w["workerId"] == "W-04"
    )

    # Fire 4 rapid concurrent APPROVE requests against the same approvalId
    def _send_approve(_: int) -> int:
        r = client.post(
            f"/api/approvals/{approval_id}/decision",
            json={"decision": "APPROVE"},
        )
        return r.status_code

    with ThreadPoolExecutor(max_workers=4) as pool:
        statuses = list(pool.map(_send_approve, range(4)))

    assert statuses.count(200) == 1
    assert statuses.count(409) == 3

    # Verify pkrSavedToday and Sajid's overtime wage incremented EXACTLY ONCE
    final_state = client.get("/api/state").json()
    _assert_no_task_token(final_state)
    assert final_state["pkrSavedToday"] == 12500 + 43320
    sajid_after = next(w for w in final_state["workers"] if w["workerId"] == "W-04")
    assert sajid_after["accruedWagePkr"] == sajid_before["accruedWagePkr"] + 1680


# ---------------------------------------------------------------------------
# 6. REJECT followed by APPROVE on the same approvalId -> 409 Conflict
# ---------------------------------------------------------------------------
def test_adversarial_reject_then_approve_returns_409(client: TestClient) -> None:
    scenarios = json.loads(DEMO_SCENARIOS_PATH.read_text(encoding="utf-8"))["scenarios"]
    s1_body = client.post("/api/floor-event", json=scenarios[0]["request"]).json()
    ot_card = next(
        c for c in s1_body["createdApprovals"] if c["actionType"] == "OVERTIME_REASSIGN"
    )
    approval_id = ot_card["approvalId"]

    rej_res = client.post(
        f"/api/approvals/{approval_id}/decision",
        json={"decision": "REJECT", "ownerNote": "Owner will handle manually"},
    )
    assert rej_res.status_code == 200
    rej_body = rej_res.json()
    assert rej_body["approval"]["status"] == "REJECTED"
    assert rej_body["updatedState"]["pkrSavedToday"] == 12500

    second_res = client.post(
        f"/api/approvals/{approval_id}/decision",
        json={"decision": "APPROVE"},
    )
    assert second_res.status_code == 409
    assert client.get("/api/state").json()["pkrSavedToday"] == 12500


# ---------------------------------------------------------------------------
# 7. EDIT_APPROVE with custom buyer/supplier message -> persisted & zero token leak
# ---------------------------------------------------------------------------
def test_adversarial_edit_approve_persists_message_and_never_leaks_token(
    client: TestClient,
) -> None:
    scenarios = json.loads(DEMO_SCENARIOS_PATH.read_text(encoding="utf-8"))["scenarios"]
    s1_body = client.post("/api/floor-event", json=scenarios[0]["request"]).json()
    buyer_card = next(
        c for c in s1_body["createdApprovals"] if c["actionType"] == "BUYER_DELAY_NOTICE"
    )
    approval_id = buyer_card["approvalId"]
    custom_message = (
        "Nordic Wear team: we replaced all 15 stained polos and request a 2-hour "
        "cargo cutoff extension at zero penalty."
    )

    res = client.post(
        f"/api/approvals/{approval_id}/decision",
        json={
            "decision": "EDIT_APPROVE",
            "editedMessage": custom_message,
            "ownerNote": "Sent after calling Nordic Wear merchandiser.",
        },
    )
    assert res.status_code == 200
    body = res.json()
    _assert_no_task_token(body)

    card = body["approval"]
    assert card["status"] == "EDITED_APPROVED"
    assert card["draftMessageRomanUrdu"] == custom_message
    assert any(custom_message in entry["details"] for entry in card["auditTrail"])

    # Verify persisted state snapshot also reflects edited message without taskToken
    state_body = client.get("/api/state").json()
    _assert_no_task_token(state_body)
    resolved = next(
        c for c in state_body["resolvedApprovals"] if c["approvalId"] == approval_id
    )
    assert resolved["draftMessageRomanUrdu"] == custom_message
    assert any(custom_message in entry["details"] for entry in resolved["auditTrail"])


# ---------------------------------------------------------------------------
# 8. Path traversal attacks on upload/media routes and floor-event keys
# ---------------------------------------------------------------------------
def test_adversarial_path_traversal_rejected(client: TestClient) -> None:
    put_direct = client.put("/api/local-upload/../../etc/passwd", content=b"pwn")
    assert put_direct.status_code in (400, 404)

    get_direct = client.get("/api/local-media/../../.env")
    assert get_direct.status_code in (400, 404)

    put_encoded = client.put(
        "/api/local-upload/%2e%2e%2f%2e%2e%2fetc%2fpasswd",
        content=b"pwn",
    )
    assert put_encoded.status_code in (400, 404)

    get_encoded = client.get("/api/local-media/%2e%2e%2f%2e%2e%2f.env")
    assert get_encoded.status_code in (400, 404)

    # Also block traversal keys passed inside POST /api/floor-event
    bad_event = client.post(
        "/api/floor-event",
        json={
            "text": "Order 402 photo",
            "imageS3Key": "../../.env",
            "station": "STITCHING",
            "submittedBy": "Master Tariq",
        },
    )
    assert bad_event.status_code == 400


# ---------------------------------------------------------------------------
# 9. Mid-session POST /api/reset-demo restores exact baseline state
# ---------------------------------------------------------------------------
def test_adversarial_mid_session_reset_restores_exact_seed(client: TestClient) -> None:
    initial_state = client.get("/api/state").json()
    initial_resolved_ids = [c["approvalId"] for c in initial_state["resolvedApprovals"]]
    initial_event_count = len(initial_state["floorEvents"])

    scenarios = json.loads(DEMO_SCENARIOS_PATH.read_text(encoding="utf-8"))["scenarios"]
    s1_body = client.post("/api/floor-event", json=scenarios[0]["request"]).json()
    ot_card = next(
        c for c in s1_body["createdApprovals"] if c["actionType"] == "OVERTIME_REASSIGN"
    )
    dec_res = client.post(
        f"/api/approvals/{ot_card['approvalId']}/decision",
        json={"decision": "APPROVE"},
    )
    assert dec_res.status_code == 200
    assert dec_res.json()["updatedState"]["pkrSavedToday"] == 55820

    # Reset mid-session
    reset_res = client.post("/api/reset-demo", json={})
    assert reset_res.status_code == 200
    reset_body = reset_res.json()
    _assert_no_task_token(reset_body)

    assert reset_body["pkrSavedToday"] == 12500
    assert reset_body["pkrAtRisk"] == 0
    assert reset_body["pendingApprovals"] == []
    assert [c["approvalId"] for c in reset_body["resolvedApprovals"]] == initial_resolved_ids
    assert len(reset_body["floorEvents"]) == initial_event_count

    mat_01 = next(s for s in reset_body["stock"] if s["sku"] == "MAT-01")
    assert mat_01["currentQty"] == pytest.approx(26.0)

    ord_402 = next(o for o in reset_body["orders"] if o["orderCode"] == "ORD-402")
    assert ord_402["status"] == "ON_TRACK"
    assert ord_402["defectQty"] == 0


# ---------------------------------------------------------------------------
# 10. Malformed / sparse .txt chat bootstrap -> clean & isSyntheticData: true
# ---------------------------------------------------------------------------
def test_adversarial_malformed_sparse_chat_bootstrap(client: TestClient) -> None:
    malformed_chat = (
        "??? random broken line !!!\n"
        "[bad-date] :::: \n"
        "maybe ord-402 or something ###\n"
        "   \n"
    )
    res = client.post(
        "/api/bootstrap",
        json={
            "chatText": malformed_chat,
            "imageS3Key": None,
            "useSampleFixture": False,
        },
    )
    assert res.status_code == 200
    body = res.json()
    _assert_no_task_token(body)
    assert body["ordersSeeded"] >= 1
    assert body["workersSeeded"] >= 1
    assert body["stockSeeded"] >= 1
    assert body["state"]["isSyntheticData"] is True


# ---------------------------------------------------------------------------
# 11. Negative & oversized quantities safely clamped/capped
# ---------------------------------------------------------------------------
def test_adversarial_negative_and_oversized_quantities_clamped(
    client: TestClient,
) -> None:
    # Negative quantity -> clamped to 0 (never subtracts wages or completedQty)
    before = client.get("/api/state").json()
    bilal_before = next(w for w in before["workers"] if w["workerId"] == "W-02")

    neg_res = client.post(
        "/api/floor-event",
        json={
            "text": "Order 401 ke -25 hoodies complete Bilal ne kar diye",
            "station": "STITCHING",
            "submittedBy": "Bilal",
        },
    )
    assert neg_res.status_code == 200
    neg_body = neg_res.json()
    assert neg_body["parsedEvent"]["goodQty"] == 0
    bilal_after_neg = next(
        w for w in neg_body["updatedState"]["workers"] if w["workerId"] == "W-02"
    )
    assert bilal_after_neg["accruedWagePkr"] == bilal_before["accruedWagePkr"]

    # Absurdly oversized typo quantity -> safely capped & order completedQty bounded by totalQty
    big_res = client.post(
        "/api/floor-event",
        json={
            "text": "Order 401 ke 999999 hoodies complete Bilal ne kar diye",
            "station": "STITCHING",
            "submittedBy": "Bilal",
        },
    )
    assert big_res.status_code == 200
    big_body = big_res.json()
    assert 0 < big_body["parsedEvent"]["goodQty"] <= 1000
    ord_401 = next(
        o for o in big_body["updatedState"]["orders"] if o["orderCode"] == "ORD-401"
    )
    assert ord_401["completedQty"] <= ord_401["totalQty"]
