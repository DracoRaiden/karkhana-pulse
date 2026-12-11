"""Live End-to-End Cutover Smoke Verifier for Karkhana Pulse.

Runs the full production demo journey against either:
  - A live local or AWS API Gateway / App Runner URL:
      python -m agents.scripts.smoke_test_e2e --api-url http://127.0.0.1:8000
      python -m agents.scripts.smoke_test_e2e --api-url https://<aws-api-domain>
  - An in-process FastAPI instance (zero external server required for CI/offline):
      python -m agents.scripts.smoke_test_e2e --in-process
"""

from __future__ import annotations

import argparse
import json
import struct
import sys
import tempfile
import time
import zlib
from dataclasses import dataclass, replace
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx

REPO_ROOT = Path(__file__).resolve().parents[2]
FIXTURE_PNG_PATH = REPO_ROOT / "agents" / "fixtures" / "media" / "oil_stain_polo.png"
SCENARIO_1_TEXT = (
    "Master Tariq ki machine jam ho gayi, Order 402 ke 15 pieces pe oil stain aa gaya"
)


@dataclass
class StepOutcome:
    step: str
    passed: bool
    latency_ms: float
    detail: str


def _generate_fallback_png() -> bytes:
    """Generate a tiny valid 8x8 navy PNG if the fixture file is absent."""
    w, h = 8, 8
    raw = b"".join(b"\x00" + (b"\x16\x28\x4a" * w) for _ in range(h))

    def _chunk(tag: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    ihdr = struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + _chunk(b"IHDR", ihdr)
        + _chunk(b"IDAT", zlib.compress(raw))
        + _chunk(b"IEND", b"")
    )


def _load_sample_png() -> bytes:
    if FIXTURE_PNG_PATH.is_file():
        data = FIXTURE_PNG_PATH.read_bytes()
        if data.startswith(b"\x89PNG\r\n\x1a\n"):
            return data
    return _generate_fallback_png()


def _has_leaked_token(payload: Any) -> bool:
    serialized = json.dumps(payload)
    return ("taskToken" in serialized) or ("task_token" in serialized)


def _print_summary_table(outcomes: list[StepOutcome], target_label: str) -> None:
    print("\n" + "=" * 86)
    print(f"KARKHANA PULSE — E2E CUTOVER SMOKE SUMMARY ({target_label})")
    print("=" * 86)
    print(f"{'STATUS':<8} | {'STEP':<32} | {'LATENCY':>10} | DETAIL")
    print("-" * 86)
    for item in outcomes:
        status_str = "PASS" if item.passed else "FAIL"
        print(
            f"{status_str:<8} | {item.step:<32} | {item.latency_ms:>7.1f} ms | {item.detail}"
        )
    print("-" * 86)
    passed_count = sum(1 for o in outcomes if o.passed)
    total_ms = sum(o.latency_ms for o in outcomes)
    overall = "ALL CHECKS PASSED" if passed_count == len(outcomes) else "FAILURES DETECTED"
    print(
        f"RESULT: {overall} ({passed_count}/{len(outcomes)} passed, total {total_ms:.1f} ms)"
    )
    print("=" * 86)


def run_smoke_suite(
    client: Any,
    *,
    target_label: str,
    in_process: bool = False,
    timeout_seconds: float = 45.0,
) -> int:
    outcomes: list[StepOutcome] = []
    uploaded_s3_key: str | None = None
    ot_approval_id: str | None = None

    # ------------------------------------------------------------------
    # 1. GET /health
    # ------------------------------------------------------------------
    t0 = time.perf_counter()
    try:
        res = client.get("/health")
        elapsed = (time.perf_counter() - t0) * 1000.0
        assert res.status_code == 200, f"HTTP {res.status_code}: {res.text}"
        body = res.json()
        assert body.get("status") == "ok", f"Unexpected health status: {body}"
        detail = (
            f"storage={body.get('storageMode')}, llm={body.get('llmMode')}, "
            f"stt={body.get('sttMode')}, awsReady={body.get('awsReady')}"
        )
        print(f"[INFO] Active Runtime Modes: {detail}")
        outcomes.append(StepOutcome("1. GET /health", True, elapsed, detail))
    except Exception as exc:
        elapsed = (time.perf_counter() - t0) * 1000.0
        outcomes.append(StepOutcome("1. GET /health", False, elapsed, str(exc)))

    # ------------------------------------------------------------------
    # 2. POST /api/reset-demo (baseline seed verification)
    # ------------------------------------------------------------------
    t0 = time.perf_counter()
    try:
        res = client.post("/api/reset-demo", json={})
        elapsed = (time.perf_counter() - t0) * 1000.0
        assert res.status_code == 200, f"HTTP {res.status_code}: {res.text}"
        body = res.json()
        assert len(body["orders"]) == 6, f"Expected 6 orders, got {len(body['orders'])}"
        assert len(body["workers"]) == 8, f"Expected 8 workers, got {len(body['workers'])}"
        assert len(body["stock"]) == 5, f"Expected 5 stock SKUs, got {len(body['stock'])}"
        assert body["isSyntheticData"] is True, "isSyntheticData must be True"
        assert not _has_leaked_token(body), "taskToken leaked in reset-demo response"
        detail = (
            f"6 orders, 8 workers, 5 SKUs, pkrSavedToday={body['pkrSavedToday']}, "
            f"isSyntheticData=True"
        )
        outcomes.append(StepOutcome("2. POST /api/reset-demo", True, elapsed, detail))
    except Exception as exc:
        elapsed = (time.perf_counter() - t0) * 1000.0
        outcomes.append(StepOutcome("2. POST /api/reset-demo", False, elapsed, str(exc)))

    # ------------------------------------------------------------------
    # 3. POST /api/bootstrap (useSampleFixture: true)
    # ------------------------------------------------------------------
    t0 = time.perf_counter()
    try:
        res = client.post("/api/bootstrap", json={"useSampleFixture": True})
        elapsed = (time.perf_counter() - t0) * 1000.0
        assert res.status_code == 200, f"HTTP {res.status_code}: {res.text}"
        body = res.json()
        assert body["ordersSeeded"] >= 1, "Expected seeded orders >= 1"
        assert body["workersSeeded"] >= 1, "Expected seeded workers >= 1"
        assert body["stockSeeded"] >= 1, "Expected seeded stock >= 1"
        assert body["state"]["isSyntheticData"] is True, "Bootstrap must enforce synthetic data"
        assert not _has_leaked_token(body), "taskToken leaked in bootstrap response"
        detail = (
            f"orders={body['ordersSeeded']}, workers={body['workersSeeded']}, "
            f"stock={body['stockSeeded']}, isSyntheticData=True"
        )
        outcomes.append(StepOutcome("3. POST /api/bootstrap", True, elapsed, detail))
        # Restore exact calibrated seed before Scenario 1 (important if LLM_MODE=bedrock)
        client.post("/api/reset-demo", json={})
    except Exception as exc:
        elapsed = (time.perf_counter() - t0) * 1000.0
        outcomes.append(StepOutcome("3. POST /api/bootstrap", False, elapsed, str(exc)))

    # ------------------------------------------------------------------
    # 4. POST /api/upload-url + PUT oil_stain_polo.png
    # ------------------------------------------------------------------
    t0 = time.perf_counter()
    try:
        png_bytes = _load_sample_png()
        url_res = client.post(
            "/api/upload-url",
            json={
                "filename": "oil_stain_polo.png",
                "contentType": "image/png",
                "mediaType": "image",
            },
        )
        assert url_res.status_code == 200, f"HTTP {url_res.status_code}: {url_res.text}"
        url_body = url_res.json()
        upload_url = url_body["uploadUrl"]
        uploaded_s3_key = url_body["s3Key"]

        if in_process:
            parsed_url = urlparse(upload_url)
            put_res = client.put(
                parsed_url.path,
                content=png_bytes,
                headers={"Content-Type": "image/png"},
            )
        else:
            with httpx.Client(timeout=timeout_seconds) as uploader:
                put_res = uploader.put(
                    upload_url,
                    content=png_bytes,
                    headers={"Content-Type": "image/png"},
                )

        elapsed = (time.perf_counter() - t0) * 1000.0
        assert put_res.status_code in (200, 201, 204), (
            f"PUT failed HTTP {put_res.status_code}: {put_res.text}"
        )
        detail = f"s3Key={uploaded_s3_key} ({len(png_bytes):,} bytes)"
        outcomes.append(StepOutcome("4. Upload URL + PUT PNG", True, elapsed, detail))
    except Exception as exc:
        elapsed = (time.perf_counter() - t0) * 1000.0
        outcomes.append(StepOutcome("4. Upload URL + PUT PNG", False, elapsed, str(exc)))

    # ------------------------------------------------------------------
    # 5. POST /api/floor-event (Scenario 1 Hero Disruption + Defect Photo)
    # ------------------------------------------------------------------
    t0 = time.perf_counter()
    try:
        res = client.post(
            "/api/floor-event",
            json={
                "text": SCENARIO_1_TEXT,
                "audioS3Key": None,
                "imageS3Key": uploaded_s3_key,
                "station": "STITCHING",
                "submittedBy": "Master Tariq",
            },
        )
        elapsed = (time.perf_counter() - t0) * 1000.0
        assert res.status_code == 200, f"HTTP {res.status_code}: {res.text}"
        body = res.json()
        assert not _has_leaked_token(body), "SECURITY FAILURE: taskToken leaked in floor-event!"

        ord_402 = next(
            (o for o in body["updatedState"]["orders"] if o["orderCode"] == "ORD-402"),
            None,
        )
        assert ord_402 is not None, "ORD-402 missing from updatedState"
        assert ord_402["status"] in ("DELAYED", "AT_RISK"), (
            f"Expected ORD-402 DELAYED/AT_RISK, got {ord_402['status']}"
        )

        mat_01 = next(
            (s for s in body["updatedState"]["stock"] if s["sku"] == "MAT-01"),
            None,
        )
        assert mat_01 is not None, "MAT-01 missing from updatedState"
        assert mat_01["currentQty"] < 20.0, (
            f"Expected MAT-01 < 20.0m, got {mat_01['currentQty']}"
        )

        ot_card = next(
            (
                c
                for c in body["createdApprovals"]
                if c["actionType"] == "OVERTIME_REASSIGN"
            ),
            None,
        )
        assert ot_card is not None, "Missing OVERTIME_REASSIGN approval card"
        ot_approval_id = ot_card["approvalId"]

        detail = (
            f"ORD-402={ord_402['status']}, MAT-01={mat_01['currentQty']}m, "
            f"pkrAtRisk={body['updatedState']['pkrAtRisk']:,}, "
            f"approvals={len(body['createdApprovals'])}, no taskToken"
        )
        outcomes.append(StepOutcome("5. Scenario 1 /api/floor-event", True, elapsed, detail))
    except Exception as exc:
        elapsed = (time.perf_counter() - t0) * 1000.0
        outcomes.append(StepOutcome("5. Scenario 1 /api/floor-event", False, elapsed, str(exc)))

    # ------------------------------------------------------------------
    # 6. POST /api/approvals/{id}/decision (Approve OVERTIME_REASSIGN)
    # ------------------------------------------------------------------
    t0 = time.perf_counter()
    try:
        assert ot_approval_id is not None, "Skipped because Step 5 did not produce an approvalId"
        res = client.post(
            f"/api/approvals/{ot_approval_id}/decision",
            json={
                "decision": "APPROVE",
                "ownerNote": "Smoke test E2E approval verification.",
            },
        )
        elapsed = (time.perf_counter() - t0) * 1000.0
        assert res.status_code == 200, f"HTTP {res.status_code}: {res.text}"
        body = res.json()
        assert not _has_leaked_token(body), "SECURITY FAILURE: taskToken leaked in decision!"
        assert body["approval"]["status"] == "APPROVED"

        saved_today = body["updatedState"]["pkrSavedToday"]
        assert saved_today == 55820, (
            f"Expected pkrSavedToday == 55820 (12500 + 43320), got {saved_today}"
        )
        ord_402 = next(
            o for o in body["updatedState"]["orders"] if o["orderCode"] == "ORD-402"
        )
        assert ord_402["status"] == "ON_TRACK", (
            f"Expected ORD-402 restored to ON_TRACK, got {ord_402['status']}"
        )

        detail = (
            f"status=APPROVED, ORD-402=ON_TRACK, pkrSavedToday={saved_today:,}, "
            f"pkrAtRisk={body['updatedState']['pkrAtRisk']}"
        )
        outcomes.append(StepOutcome("6. Approve OVERTIME_REASSIGN", True, elapsed, detail))
    except Exception as exc:
        elapsed = (time.perf_counter() - t0) * 1000.0
        outcomes.append(StepOutcome("6. Approve OVERTIME_REASSIGN", False, elapsed, str(exc)))

    _print_summary_table(outcomes, target_label)
    return 0 if all(o.passed for o in outcomes) else 1


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Run Karkhana Pulse end-to-end cutover smoke verification."
    )
    parser.add_argument(
        "--api-url",
        default="http://127.0.0.1:8000",
        help="Target FastAPI / AWS API Gateway base URL (default: http://127.0.0.1:8000).",
    )
    parser.add_argument(
        "--in-process",
        action="store_true",
        help="Run against an ephemeral in-process FastAPI TestClient (offline/CI mode).",
    )
    parser.add_argument(
        "--timeout",
        type=float,
        default=45.0,
        help="HTTP request timeout in seconds for live URL checks (default: 45).",
    )
    args = parser.parse_args(argv)

    if args.in_process:
        from fastapi.testclient import TestClient

        from agents.app.config import get_settings
        from agents.app.main import create_app

        with tempfile.TemporaryDirectory(prefix="kp-smoke-") as tmp_dir:
            cfg = replace(
                get_settings(),
                STORAGE_MODE="local",
                LLM_MODE="local_fallback",
                STT_MODE="local_fallback",
                LOCAL_UPLOAD_DIR=Path(tmp_dir) / "uploads",
            )
            app = create_app(app_settings=cfg)
            with TestClient(app) as client:
                return run_smoke_suite(
                    client,
                    target_label="in-process ASGI (local_fallback)",
                    in_process=True,
                    timeout_seconds=args.timeout,
                )

    base_url = args.api_url.rstrip("/")
    with httpx.Client(base_url=base_url, timeout=args.timeout) as client:
        return run_smoke_suite(
            client,
            target_label=base_url,
            in_process=False,
            timeout_seconds=args.timeout,
        )


if __name__ == "__main__":
    sys.exit(main())
