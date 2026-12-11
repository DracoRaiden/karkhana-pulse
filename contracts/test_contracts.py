"""Contract validation suite for Karkhana Pulse Phase 0.

Verifies:
1. Calibrated `seed_workshop.json` parses cleanly into `WorkshopStateSnapshot`.
2. Strict synthetic-data compliance (Rule 4): `isSyntheticData: true` and
   `+92-300-0000XXX` phone numbers enforced on models and seed data.
3. Round-trip `model_dump(by_alias=True)` produces pure `camelCase` JSON keys
   matching `contracts/types.ts` 1-to-1.
4. Security isolation: `ApprovalCard` never exposes Step Functions `taskToken`.
5. Synthetic fixtures (`al_faisal_chat_export.txt`, `demo_scenarios.json`,
   `media/README.md`) exist, parse cleanly, and conform to `FloorEventRequest`.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import pytest
from pydantic import ValidationError

from contracts.schemas import (
    ApprovalActionType,
    ApprovalCard,
    ApprovalDecisionRequest,
    ApprovalDecisionResponse,
    ApprovalStatus,
    AuditEntry,
    BootstrapRequest,
    BootstrapResponse,
    DefectAssessment,
    FloorEventParsed,
    FloorEventRequest,
    FloorEventResponse,
    InternalApprovalRecord,
    MaterialStock,
    Order,
    ProductionStage,
    RippleImpact,
    SYNTHETIC_PHONE_PATTERN,
    UploadUrlRequest,
    UploadUrlResponse,
    WebSocketDelta,
    Worker,
    WorkshopStateSnapshot,
)

REPO_ROOT = Path(__file__).resolve().parent.parent
CONTRACTS_DIR = REPO_ROOT / "contracts"
FIXTURES_DIR = REPO_ROOT / "agents" / "fixtures"
SEED_PATH = CONTRACTS_DIR / "seed_workshop.json"
TYPES_TS_PATH = CONTRACTS_DIR / "types.ts"
CHAT_EXPORT_PATH = FIXTURES_DIR / "al_faisal_chat_export.txt"
DEMO_SCENARIOS_PATH = FIXTURES_DIR / "demo_scenarios.json"
MEDIA_README_PATH = FIXTURES_DIR / "media" / "README.md"

CAMEL_KEY_RE = re.compile(r"^[a-z][a-zA-Z0-9]*$")


def _assert_all_keys_camel_case(obj: Any, path: str = "root") -> None:
    """Recursively verify every dictionary key uses strict camelCase."""
    if isinstance(obj, dict):
        for key, value in obj.items():
            assert CAMEL_KEY_RE.match(key), (
                f"Non-camelCase key '{key}' found at {path}"
            )
            _assert_all_keys_camel_case(value, f"{path}.{key}")
    elif isinstance(obj, list):
        for idx, item in enumerate(obj):
            _assert_all_keys_camel_case(item, f"{path}[{idx}]")


def _extract_ts_interface_fields(ts_source: str, interface_name: str) -> set[str]:
    """Extract top-level property names from a TypeScript interface block."""
    pattern = re.compile(
        rf"export interface {re.escape(interface_name)}\s*\{{(.*?)\n\}}",
        re.DOTALL,
    )
    match = pattern.search(ts_source)
    assert match is not None, f"Interface '{interface_name}' not found in types.ts"
    body = match.group(1)
    fields: set[str] = set()
    for line in body.splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("//") or stripped.startswith("*"):
            continue
        field_match = re.match(r"^([a-zA-Z0-9_]+)\??:", stripped)
        if field_match:
            fields.add(field_match.group(1))
    return fields


def test_seed_workshop_parses_and_is_demo_calibrated() -> None:
    raw = json.loads(SEED_PATH.read_text(encoding="utf-8"))
    snapshot = WorkshopStateSnapshot.model_validate(raw)

    assert snapshot.is_synthetic_data is True
    assert "(Synthetic Data)" in snapshot.workshop_name
    assert len(snapshot.orders) == 6
    assert len(snapshot.workers) == 8
    assert len(snapshot.stock) == 5
    assert 2 <= len(snapshot.floor_events) <= 5
    assert snapshot.pkr_saved_today == 12500

    # Verify stage coverage across all 4 production stages
    stages_present = {order.current_stage for order in snapshot.orders}
    assert stages_present == {
        ProductionStage.CUTTING.value,
        ProductionStage.STITCHING.value,
        ProductionStage.QC.value,
        ProductionStage.DISPATCH.value,
    }

    # Verify Hero Order ORD-402 calibration
    orders_by_code = {o.order_code: o for o in snapshot.orders}
    ord_402 = orders_by_code["ORD-402"]
    assert ord_402.total_qty == 200
    assert ord_402.completed_qty == 145
    assert ord_402.late_penalty_pkr == 45000
    assert ord_402.current_stage == ProductionStage.STITCHING.value
    assert ord_402.estimated_hours_remaining == pytest.approx(12.0)
    assert "W-01" in ord_402.assigned_worker_ids

    # Verify slack order ORD-405 exists with lower penalty and comfortable deadline
    ord_405 = orders_by_code["ORD-405"]
    assert ord_405.late_penalty_pkr < ord_402.late_penalty_pkr
    assert len(ord_405.assigned_worker_ids) >= 1

    # Verify MAT-01 calibration triggers reorder on 15-piece oil stain (11.25m)
    stock_by_sku = {item.sku: item for item in snapshot.stock}
    mat_01 = stock_by_sku["MAT-01"]
    assert mat_01.current_qty == pytest.approx(26.0)
    assert mat_01.reorder_threshold == pytest.approx(20.0)
    assert mat_01.unit_cost_pkr == 650
    assert mat_01.current_qty - 11.25 < mat_01.reorder_threshold

    # Verify karigar wage consistency
    for worker in snapshot.workers:
        assert 140 <= worker.piece_rate_pkr <= 220
        assert 350 <= worker.overtime_hourly_pkr <= 500
        assert worker.accrued_wage_pkr == (
            worker.pieces_completed_today * worker.piece_rate_pkr
        )


def test_synthetic_data_compliance_and_phone_guards() -> None:
    raw = json.loads(SEED_PATH.read_text(encoding="utf-8"))
    snapshot = WorkshopStateSnapshot.model_validate(raw)

    phone_re = re.compile(SYNTHETIC_PHONE_PATTERN)
    assert snapshot.is_synthetic_data is True

    for worker in snapshot.workers:
        assert phone_re.match(worker.phone_synthetic), (
            f"Worker {worker.worker_id} phone is not synthetic: {worker.phone_synthetic}"
        )

    for material in snapshot.stock:
        assert phone_re.match(material.supplier_phone_synthetic), (
            f"Material {material.sku} supplier phone is not synthetic: "
            f"{material.supplier_phone_synthetic}"
        )

    # Confirm non-synthetic values fail validation
    bad_snapshot = dict(raw)
    bad_snapshot["isSyntheticData"] = False
    with pytest.raises(ValidationError):
        WorkshopStateSnapshot.model_validate(bad_snapshot)

    bad_worker = dict(raw["workers"][0])
    bad_worker["phoneSynthetic"] = "+92-321-5551234"
    with pytest.raises(ValidationError):
        Worker.model_validate(bad_worker)


def test_round_trip_camel_case_and_typescript_parity() -> None:
    raw = json.loads(SEED_PATH.read_text(encoding="utf-8"))
    snapshot = WorkshopStateSnapshot.model_validate(raw)
    dumped = snapshot.model_dump(by_alias=True)

    _assert_all_keys_camel_case(dumped)
    assert dumped == raw

    # Verify 1-to-1 field parity between every public Pydantic model and types.ts
    ts_source = TYPES_TS_PATH.read_text(encoding="utf-8")
    public_models = [
        Order,
        Worker,
        MaterialStock,
        DefectAssessment,
        FloorEventParsed,
        RippleImpact,
        AuditEntry,
        ApprovalCard,
        UploadUrlRequest,
        UploadUrlResponse,
        WorkshopStateSnapshot,
        BootstrapRequest,
        BootstrapResponse,
        FloorEventRequest,
        FloorEventResponse,
        ApprovalDecisionRequest,
        ApprovalDecisionResponse,
        WebSocketDelta,
    ]
    for model_cls in public_models:
        schema_props = set(model_cls.model_json_schema(by_alias=True)["properties"].keys())
        ts_fields = _extract_ts_interface_fields(ts_source, model_cls.__name__)
        assert schema_props == ts_fields, (
            f"Schema/TS mismatch for {model_cls.__name__}: "
            f"python_only={schema_props - ts_fields}, ts_only={ts_fields - schema_props}"
        )


def test_approval_card_never_exposes_task_token() -> None:
    internal = InternalApprovalRecord(
        approval_id="apr-sec-001",
        action_type=ApprovalActionType.OVERTIME_REASSIGN,
        status=ApprovalStatus.PENDING,
        step_function_execution_arn=(
            "arn:aws:states:us-east-1:000000000000:execution:karkhana-hitl:sec-001"
        ),
        order_code="ORD-402",
        title="Reassign Sajid to ORD-402",
        context_summary="Protects PKR 45,000 penalty.",
        fix_cost_pkr=1680,
        pkr_protected=45000,
        net_pkr_saved=43320,
        draft_message_en="Sajid, please shift to ORD-402.",
        draft_message_roman_urdu="Sajid bhai, ORD-402 par shift ho jayein.",
        proposed_payload={"workerId": "W-04", "overtimeHours": 4},
        created_at="2026-12-18T10:15:00+05:00",
        task_token="SECRET_STEP_FUNCTIONS_TASK_TOKEN_DO_NOT_LEAK",
    )

    # 1. Server-side internal dump DOES carry taskToken
    internal_dump = internal.model_dump(by_alias=True)
    assert internal_dump["taskToken"] == "SECRET_STEP_FUNCTIONS_TASK_TOKEN_DO_NOT_LEAK"

    # 2. Explicit to_public() projection MUST strip taskToken
    public_card = internal.to_public()
    public_dump = public_card.model_dump(by_alias=True)
    assert isinstance(public_card, ApprovalCard)
    assert not isinstance(public_card, InternalApprovalRecord)
    assert "taskToken" not in public_dump
    assert "task_token" not in public_dump
    assert public_dump["stepFunctionExecutionArn"] == internal.step_function_execution_arn

    # 3. Direct ApprovalCard validation from internal dict MUST ignore taskToken
    projected = ApprovalCard.model_validate(internal_dump)
    projected_dump = projected.model_dump(by_alias=True)
    assert "taskToken" not in projected_dump
    assert "task_token" not in projected_dump

    # 4. TypeScript ApprovalCard interface MUST NOT declare taskToken
    ts_fields = _extract_ts_interface_fields(
        TYPES_TS_PATH.read_text(encoding="utf-8"),
        "ApprovalCard",
    )
    assert "taskToken" not in ts_fields


def test_demo_fixtures_exist_and_parse_cleanly() -> None:
    assert CHAT_EXPORT_PATH.exists()
    chat_lines = [
        line
        for line in CHAT_EXPORT_PATH.read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]
    assert len(chat_lines) >= 40
    assert "(Synthetic Data)" in "\n".join(chat_lines)

    assert DEMO_SCENARIOS_PATH.exists()
    scenarios_doc = json.loads(DEMO_SCENARIOS_PATH.read_text(encoding="utf-8"))
    assert scenarios_doc["isSyntheticData"] is True
    assert len(scenarios_doc["scenarios"]) == 3

    for scenario in scenarios_doc["scenarios"]:
        req = FloorEventRequest.model_validate(scenario["request"])
        assert req.text is not None and len(req.text.strip()) > 0
        assert req.submitted_by

    assert MEDIA_README_PATH.exists()
    media_readme = MEDIA_README_PATH.read_text(encoding="utf-8")
    for expected_file in (
        "oil_stain_polo.jpg",
        "torn_seam_hoodie.jpg",
        "handwritten_parchi.jpg",
        "scenario1_stain.webm",
        "scenario2_batch_done.webm",
        "scenario3_absent.webm",
    ):
        assert expected_file in media_readme
