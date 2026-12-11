"""Unit tests for Supplier Bill OCR + Price-Creep Alerts, Selfie Shift Attendance, & Cash Advances."""

from __future__ import annotations

from dataclasses import replace
from pathlib import Path

from fastapi.testclient import TestClient

from agents.app.config import get_settings
from agents.app.main import create_app


def _make_client(tmp_path: Path) -> TestClient:
    cfg = replace(
        get_settings(),
        STORAGE_MODE="local",
        LLM_MODE="local_fallback",
        STT_MODE="local_fallback",
        LOCAL_UPLOAD_DIR=tmp_path / "uploads",
    )
    return TestClient(create_app(app_settings=cfg))


def test_supplier_bill_restock_and_price_creep_alert(tmp_path: Path) -> None:
    with _make_client(tmp_path) as client:
        res = client.post(
            "/api/supplier-bill",
            json={
                "billText": (
                    "Vendor: Faisalabad Looms Co. (Synthetic)\n"
                    "MAT-01 Cotton Pique Fabric: 30 meters @ Rs 730\n"
                    "Cooking Oil: 10 liters @ Rs 560\n"
                )
            },
        )
        assert res.status_code == 200, res.text
        data = res.json()
        assert len(data["itemsProcessed"]) == 2
        assert len(data["priceCreepAlerts"]) == 1
        alert = data["priceCreepAlerts"][0]
        assert alert["sku"] == "MAT-01"
        assert alert["priceChangePct"] >= 12.0
        mat01 = next(s for s in data["updatedState"]["stock"] if s["sku"] == "MAT-01")
        assert mat01["currentQty"] == 56.0  # 26.0 + 30.0
        assert mat01["unitCostPkr"] == 730
        assert mat01["priceCreepAlert"] is True


def test_selfie_shift_clock_in_out_and_cash_advance(tmp_path: Path) -> None:
    with _make_client(tmp_path) as client:
        # Upload a synthetic selfie file locally
        up = client.post(
            "/api/upload-url",
            json={"filename": "bilal_selfie.jpg", "contentType": "image/jpeg", "mediaType": "image"},
        ).json()
        s3_key = up["s3Key"]
        client.put(f"/api/local-upload/{s3_key}", content=b"\xff\xd8\xff\xe0synthetic-selfie")

        # Enroll & Clock-In Bilal (W-02) with browser GPS
        enr = client.post("/api/attendance/enroll", json={"workerId": "W-02", "imageS3Key": s3_key})
        assert enr.status_code == 200, enr.text
        assert enr.json()["worker"]["faceEnrolled"] is True

        cin = client.post(
            "/api/attendance/clock",
            json={
                "imageS3Key": s3_key,
                "action": "CLOCK_IN",
                "latitude": 31.5204,
                "longitude": 74.3587,
                "workerIdHint": "W-02",
            },
        )
        assert cin.status_code == 200, cin.text
        assert cin.json()["log"]["action"] == "CLOCK_IN"
        assert cin.json()["log"]["gpsVerified"] is True
        assert cin.json()["worker"]["attendanceStatus"] == "CLOCKED_IN"

        # Clock-Out with 10h simulated shift (8h regular + 2h overtime)
        cout = client.post(
            "/api/attendance/clock",
            json={
                "imageS3Key": s3_key,
                "action": "CLOCK_OUT",
                "latitude": 31.5205,
                "longitude": 74.3588,
                "workerIdHint": "W-02",
                "simulatedShiftHours": 10.0,
            },
        )
        assert cout.status_code == 200, cout.text
        cout_data = cout.json()
        assert cout_data["log"]["overtimeHours"] == 2.0
        assert cout_data["log"]["wageEarnedPkr"] > 0
        assert cout_data["worker"]["hoursWorkedToday"] == 10.0

        # Chat for Cash Advance: "Gave Bilal 1,500 advance"
        adv = client.post("/api/payroll/advance", json={"text": "Gave Bilal 1,500 advance"})
        assert adv.status_code == 200, adv.text
        adv_data = adv.json()
        assert adv_data["advance"]["workerId"] == "W-02"
        assert adv_data["advance"]["amountPkr"] == 1500
        assert adv_data["worker"]["cashAdvancesPkr"] == 1500
        assert adv_data["netPayablePkr"] == adv_data["worker"]["accruedWagePkr"] - 1500


def test_new_employee_three_photo_permanent_enrollment(tmp_path: Path) -> None:
    """Verify new employee creation with 3 camera photos and metadata persistence."""
    with _make_client(tmp_path) as client:
        client.post("/api/reset-demo")
        enroll_resp = client.post(
            "/api/attendance/enroll",
            json={
                "name": "Usman Tariq",
                "role": "Master Cutter",
                "station": "CUTTING",
                "pieceRatePkr": 95,
                "overtimeHourlyPkr": 450,
                "imageS3Keys": [
                    "fixtures/media/oil_stain_polo.png",
                    "fixtures/media/oil_stain_polo.png",
                    "fixtures/media/oil_stain_polo.png",
                ],
            },
        )
        assert enroll_resp.status_code == 200, enroll_resp.text
        data = enroll_resp.json()
        assert data["photosIndexed"] == 3
        assert len(data["faceIds"]) == 3
        worker = data["worker"]
        assert worker["name"] == "Usman Tariq"
        assert worker["role"] == "Master Cutter"
        assert worker["station"] == "CUTTING"
        assert worker["faceEnrolled"] is True
        assert len(worker["faceIds"]) == 3
        assert len(worker["enrolledPhotoS3Keys"]) == 3
        assert worker["enrolledAtIso"] is not None


def test_daily_chat_copilot_qa_and_confirm_commit_flow(tmp_path: Path) -> None:
    """Verify Q&A (net profit + who owes most) and Confirm-before-save credit sale + WhatsApp actions."""
    with _make_client(tmp_path) as client:
        client.post("/api/reset-demo")

        # 1. Q&A: Who owes me the most?
        qa1 = client.post("/api/daily-chat/parse", json={"text": "Who owes me the most?"})
        assert qa1.status_code == 200, qa1.text
        d1 = qa1.json()
        assert d1["intent"] == "QA_ANSWER"
        assert "Al-Rehman Exports" in d1["replyText"]
        assert len(d1["whatsappActions"]) >= 1
        assert d1["whatsappActions"][0]["actionType"] == "PAYMENT_REMINDER"

        # 2. Q&A: True net profit today
        qa2 = client.post("/api/daily-chat/parse", json={"text": "What is my true net profit today?"})
        assert qa2.status_code == 200, qa2.text
        d2 = qa2.json()
        assert d2["intent"] == "QA_ANSWER"
        assert "True Net Profit" in d2["replyText"]
        assert d2["whatsappActions"][0]["actionType"] == "DAILY_SUMMARY"

        # 3. Parse credit sale -> returns PROPOSAL without mutating DB yet
        before_state = client.get("/api/state").json()
        before_bal = next(c["balanceDuePkr"] for c in before_state["clientReceivables"] if c["clientName"] == "Al-Rehman Exports")
        prop_resp = client.post(
            "/api/daily-chat/parse",
            json={"text": "Sold 40 polo shirts to Al-Rehman Exports on credit for 48,000"},
        )
        assert prop_resp.status_code == 200, prop_resp.text
        prop_data = prop_resp.json()
        assert prop_data["intent"] == "PROPOSAL"
        assert prop_data["proposal"]["entryType"] == "CREDIT_SALE"
        assert prop_data["proposal"]["amountPkr"] == 48000

        mid_state = client.get("/api/state").json()
        mid_bal = next(c["balanceDuePkr"] for c in mid_state["clientReceivables"] if c["clientName"] == "Al-Rehman Exports")
        assert mid_bal == before_bal  # Zero corruption before Confirm!

        # 4. Confirm & Commit -> updates receivable and returns WhatsApp invoice action
        commit_resp = client.post(
            "/api/daily-chat/commit",
            json={
                "entryType": "CREDIT_SALE",
                "partyName": "Al-Rehman Exports",
                "amountPkr": 48000,
                "category": "Garment Credit Sale",
                "itemSummary": "40 polo shirts on credit",
            },
        )
        assert commit_resp.status_code == 200, commit_resp.text
        cd = commit_resp.json()
        assert cd["entry"]["amountPkr"] == 48000
        assert any(a["actionType"] == "INVOICE" for a in cd["whatsappActions"])
        after_bal = next(c["balanceDuePkr"] for c in cd["updatedState"]["clientReceivables"] if c["clientName"] == "Al-Rehman Exports")
        assert after_bal == before_bal + 48000
