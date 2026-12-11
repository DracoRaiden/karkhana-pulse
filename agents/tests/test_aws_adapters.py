"""Offline unit & integration tests for AWS DynamoDB and Step Functions adapters.

Uses lightweight in-memory DynamoDB Table and Step Functions client doubles so
all tests run deterministically with zero AWS credentials or network calls.
"""

from __future__ import annotations

import copy
import json
from decimal import Decimal
from typing import Any

import pytest
from fastapi.testclient import TestClient

from agents.app.config import Settings
from agents.app.main import create_app
from agents.app.services.aws_hitl_bridge import StepFunctionsHitlBridge
from agents.app.services.aws_state_repo import (
    DynamoDbWorkshopStateRepo,
    from_ddb_item,
    to_ddb_item,
)
from agents.app.services.hitl_bridge import (
    ApprovalAlreadyResolvedError,
    ApprovalNotFoundError,
    ApprovalTokenMissingError,
)
from contracts.schemas import (
    ApprovalActionType,
    ApprovalDecision,
    ApprovalDecisionRequest,
    ApprovalStatus,
    AuditEntry,
    FloorEventParsed,
    InternalApprovalRecord,
    MaterialStock,
    Order,
    OrderStatus,
    ProductionStage,
    Worker,
)


# ---------------------------------------------------------------------------
# In-Memory DynamoDB & Step Functions Doubles (Zero AWS Credentials Needed)
# ---------------------------------------------------------------------------


def _assert_no_python_floats(value: Any, path: str = "item") -> None:
    """Mimic boto3 DynamoDB strictness: raise TypeError if raw float is written."""
    if isinstance(value, float):
        raise TypeError(f"Float types are not supported by DynamoDB at {path}: {value!r}")
    if isinstance(value, dict):
        for k, v in value.items():
            _assert_no_python_floats(v, f"{path}.{k}")
    elif isinstance(value, list):
        for idx, elem in enumerate(value):
            _assert_no_python_floats(elem, f"{path}[{idx}]")


class FakeDynamoTable:
    """Minimal in-memory DynamoDB Table supporting put/get/update/delete/scan/query."""

    def __init__(self, name: str, key_attrs: tuple[str, ...]) -> None:
        self.name = name
        self._key_attrs = key_attrs
        self._items: dict[tuple[Any, ...], dict[str, Any]] = {}

    def _extract_key(self, data: dict[str, Any]) -> tuple[Any, ...]:
        return tuple(data[attr] for attr in self._key_attrs)

    def put_item(self, Item: dict[str, Any]) -> dict[str, Any]:
        _assert_no_python_floats(Item)
        key = self._extract_key(Item)
        self._items[key] = copy.deepcopy(Item)
        return {"ResponseMetadata": {"HTTPStatusCode": 200}}

    def get_item(self, Key: dict[str, Any]) -> dict[str, Any]:
        key = self._extract_key(Key)
        item = self._items.get(key)
        if item is None:
            return {}
        return {"Item": copy.deepcopy(item)}

    def delete_item(self, Key: dict[str, Any]) -> dict[str, Any]:
        key = self._extract_key(Key)
        self._items.pop(key, None)
        return {"ResponseMetadata": {"HTTPStatusCode": 200}}

    def update_item(
        self,
        Key: dict[str, Any],
        UpdateExpression: str,
        ExpressionAttributeNames: dict[str, str],
        ExpressionAttributeValues: dict[str, Any],
        ReturnValues: str = "NONE",
    ) -> dict[str, Any]:
        _assert_no_python_floats(ExpressionAttributeValues)
        key = self._extract_key(Key)
        existing = copy.deepcopy(self._items.get(key, dict(Key)))

        assert UpdateExpression.startswith("SET ")
        assignments = [part.strip() for part in UpdateExpression[4:].split(",")]
        for clause in assignments:
            lhs, rhs = [piece.strip() for piece in clause.split("=", 1)]
            attr_name = ExpressionAttributeNames.get(lhs, lhs)
            attr_val = ExpressionAttributeValues[rhs]
            existing[attr_name] = copy.deepcopy(attr_val)

        self._items[key] = existing
        if ReturnValues == "ALL_NEW":
            return {"Attributes": copy.deepcopy(existing)}
        return {}

    def scan(self, **kwargs: Any) -> dict[str, Any]:
        return {"Items": [copy.deepcopy(v) for v in self._items.values()]}

    def query(self, KeyConditionExpression: Any, **kwargs: Any) -> dict[str, Any]:
        # boto3 Key("pk").eq(val) exposes ._values = (Key(name), value)
        key_obj, expected_value = KeyConditionExpression._values
        pk_attr = key_obj.name
        matched = [
            copy.deepcopy(item)
            for item in self._items.values()
            if item.get(pk_attr) == expected_value
        ]
        return {"Items": matched}


class FakeDynamoResource:
    def __init__(self) -> None:
        self.tables: dict[str, FakeDynamoTable] = {
            "karkhana-orders": FakeDynamoTable("karkhana-orders", ("orderCode",)),
            "karkhana-workers-stock": FakeDynamoTable(
                "karkhana-workers-stock", ("entityType", "entityId")
            ),
            "karkhana-floor-events": FakeDynamoTable(
                "karkhana-floor-events", ("workshopId", "createdAt#eventId")
            ),
            "karkhana-approvals": FakeDynamoTable(
                "karkhana-approvals", ("approvalId",)
            ),
        }

    def Table(self, name: str) -> FakeDynamoTable:
        if name not in self.tables:
            raise KeyError(f"Unknown test DynamoDB table: {name}")
        return self.tables[name]


class FakeStepFunctionsClient:
    def __init__(self) -> None:
        self.started_executions: list[dict[str, Any]] = []
        self.task_successes: list[dict[str, Any]] = []
        self.task_failures: list[dict[str, Any]] = []

    def start_execution(
        self,
        stateMachineArn: str,
        name: str,
        input: str,
    ) -> dict[str, Any]:
        execution_arn = (
            f"arn:aws:states:us-east-1:123456789012:execution:karkhana-hitl:{name}"
        )
        self.started_executions.append(
            {
                "stateMachineArn": stateMachineArn,
                "name": name,
                "input": json.loads(input),
                "executionArn": execution_arn,
            }
        )
        return {"executionArn": execution_arn}

    def send_task_success(self, taskToken: str, output: str) -> dict[str, Any]:
        self.task_successes.append(
            {"taskToken": taskToken, "output": json.loads(output)}
        )
        return {}

    def send_task_failure(
        self, taskToken: str, error: str, cause: str
    ) -> dict[str, Any]:
        self.task_failures.append(
            {"taskToken": taskToken, "error": error, "cause": cause}
        )
        return {}


def _aws_settings() -> Settings:
    return Settings(
        STORAGE_MODE="aws",
        LLM_MODE="local_fallback",
        STT_MODE="local_fallback",
        S3_MEDIA_BUCKET="karkhana-pulse-media-test",
        DDB_ORDERS_TABLE="karkhana-orders",
        DDB_WORKERS_STOCK_TABLE="karkhana-workers-stock",
        DDB_FLOOR_EVENTS_TABLE="karkhana-floor-events",
        DDB_APPROVALS_TABLE="karkhana-approvals",
        STEP_FUNCTIONS_HITL_ARN="arn:aws:states:us-east-1:123456789012:stateMachine:karkhana-hitl",
    )


def _sample_internal_approval(
    approval_id: str = "apr-aws-001",
    task_token: str | None = None,
) -> InternalApprovalRecord:
    return InternalApprovalRecord(
        approval_id=approval_id,
        action_type=ApprovalActionType.OVERTIME_REASSIGN,
        status=ApprovalStatus.PENDING,
        order_code="ORD-402",
        title="Reassign Sajid (W-04) from ORD-405 + 4h Overtime on ORD-402",
        context_summary="Protects PKR 45,000 Nordic Wear penalty at PKR 1,680 overtime cost.",
        fix_cost_pkr=1680,
        pkr_protected=45000,
        net_pkr_saved=43320,
        draft_message_en="Sajid, please shift from ORD-405 to ORD-402 for 4h OT.",
        draft_message_roman_urdu="Sajid bhai, ORD-405 se ORD-402 par shift ho jayein (4h OT).",
        proposed_payload={
            "fromOrderCode": "ORD-405",
            "toOrderCode": "ORD-402",
            "workerId": "W-04",
            "overtimeHours": 4,
            "extraMeters": 11.25,
        },
        created_at="2026-12-18T10:15:00+05:00",
        audit_trail=[
            AuditEntry(
                timestamp="2026-12-18T10:15:00+05:00",
                actor="ProfitShieldEngine",
                action="APPROVAL_CREATED",
                details="Generated recovery option for ORD-402.",
            )
        ],
        task_token=task_token,
    )


# ---------------------------------------------------------------------------
# 1. Decimal <-> float/int Serialization Round-Trips
# ---------------------------------------------------------------------------


def test_decimal_roundtrip_serialization_for_core_models() -> None:
    order = Order(
        order_id="order-402",
        order_code="ORD-402",
        client_name="Nordic Wear Co. (Synthetic)",
        product_name="Cotton Polo Shirts",
        total_qty=200,
        completed_qty=145,
        defect_qty=15,
        current_stage=ProductionStage.STITCHING,
        status=OrderStatus.AT_RISK,
        deadline_iso="2026-12-19T04:00:00+05:00",
        late_penalty_pkr=45000,
        unit_price_pkr=1450,
        assigned_worker_ids=["W-01"],
        estimated_hours_remaining=19.5,
        notes="Test float precision",
    )
    worker = Worker(
        worker_id="W-01",
        name="Master Tariq",
        role="Senior Stitching Master",
        station=ProductionStage.STITCHING,
        piece_rate_pkr=210,
        overtime_hourly_pkr=500,
        pieces_completed_today=28,
        accrued_wage_pkr=5880,
        pending_rework_hold_pkr=1575,
        is_available=True,
        phone_synthetic="+92-300-0000101",
    )
    stock = MaterialStock(
        sku="MAT-01",
        name="Cotton Pique Fabric — Navy",
        unit="meters",
        current_qty=14.75,
        reorder_threshold=20.0,
        unit_cost_pkr=650,
        supplier_name="Faisalabad Looms Co. (Synthetic)",
        supplier_phone_synthetic="+92-300-0000201",
    )
    approval = _sample_internal_approval(task_token="secret-token-xyz")

    for model_cls, instance in (
        (Order, order),
        (Worker, worker),
        (MaterialStock, stock),
        (InternalApprovalRecord, approval),
    ):
        raw_json = instance.model_dump(by_alias=True, mode="json")
        ddb_item = to_ddb_item(raw_json)
        # Strictly verify no raw Python floats survive into DynamoDB payload
        _assert_no_python_floats(ddb_item)

        restored_dict = from_ddb_item(ddb_item)
        restored_model = model_cls.model_validate(restored_dict)
        assert restored_model == instance

    # Verify fractional floats become Decimal in DDB and restore as float
    ddb_stock = to_ddb_item(stock.model_dump(by_alias=True, mode="json"))
    assert isinstance(ddb_stock["currentQty"], Decimal)
    assert ddb_stock["currentQty"] == Decimal("14.75")
    assert from_ddb_item(ddb_stock)["currentQty"] == 14.75
    assert isinstance(from_ddb_item(ddb_stock)["unitCostPkr"], int)


# ---------------------------------------------------------------------------
# 2. DynamoDbWorkshopStateRepo Operations & Strict taskToken Isolation
# ---------------------------------------------------------------------------


def test_dynamodb_repo_seed_snapshot_crud_and_token_isolation() -> None:
    ddb = FakeDynamoResource()
    repo = DynamoDbWorkshopStateRepo(app_settings=_aws_settings(), dynamodb_resource=ddb)

    # Seed from contracts/seed_workshop.json
    seeded = repo.reset_to_seed()
    assert seeded.is_synthetic_data is True
    assert len(seeded.orders) == 6
    assert len(seeded.workers) == 8
    assert len(seeded.stock) == 5
    assert seeded.pkr_saved_today == 12500
    assert seeded.pkr_at_risk == 0

    # Verify exact DynamoDB PK/SK layout
    assert ("ORD-402",) in ddb.tables["karkhana-orders"]._items
    assert ("WORKER", "W-01") in ddb.tables["karkhana-workers-stock"]._items
    assert ("STOCK", "MAT-01") in ddb.tables["karkhana-workers-stock"]._items
    assert ("META", "WORKSHOP") in ddb.tables["karkhana-workers-stock"]._items

    # Upsert fractional stock value (Decimal handling)
    mat01 = repo.get_stock("MAT-01")
    assert mat01 is not None
    mat01.current_qty = 14.75
    repo.upsert_stock(mat01)
    assert repo.get_stock("MAT-01").current_qty == 14.75  # type: ignore[union-attr]

    # Upsert order AT_RISK updates pkr_at_risk in META
    ord402 = repo.get_order("ORD-402")
    assert ord402 is not None
    ord402.status = OrderStatus.AT_RISK
    repo.upsert_order(ord402)
    assert repo.get_snapshot().pkr_at_risk == 45000

    # Append floor event
    evt = FloorEventParsed(
        event_id="evt-aws-001",
        raw_text="Machine jam on ORD-402",
        station=ProductionStage.STITCHING,
        submitted_by="Master Tariq",
        order_code="ORD-402",
        created_at="2026-12-18T10:20:00+05:00",
    )
    repo.append_floor_event(evt)
    assert any(e.event_id == "evt-aws-001" for e in repo.get_snapshot().floor_events)

    # Save approval WITH secret taskToken, then save update WITHOUT taskToken -> token preserved!
    rec = _sample_internal_approval(approval_id="apr-token-test", task_token="sfn-secret-999")
    repo.save_internal_approval(rec)
    assert repo.get_internal_approval("apr-token-test").task_token == "sfn-secret-999"  # type: ignore[union-attr]

    # Simulate concurrent save where incoming record has task_token=None
    rec_without_token = rec.model_copy(update={"task_token": None, "title": "Updated Title"})
    merged = repo.save_internal_approval(rec_without_token)
    assert merged.title == "Updated Title"
    assert merged.task_token == "sfn-secret-999"
    assert repo.get_internal_approval("apr-token-test").task_token == "sfn-secret-999"  # type: ignore[union-attr]

    # Public projections MUST NEVER leak taskToken
    public_cards = repo.list_public_approvals()
    for card in public_cards:
        dumped = card.model_dump(by_alias=True)
        assert "taskToken" not in dumped
        assert "task_token" not in dumped

    snap_json = json.dumps(repo.get_snapshot().model_dump(by_alias=True))
    assert "taskToken" not in snap_json
    assert "sfn-secret-999" not in snap_json

    # Clear workshop resets cleanly
    cleared = repo.clear_workshop()
    assert cleared.orders == []
    assert cleared.workers == []
    assert cleared.stock == []
    assert cleared.pkr_saved_today == 0


# ---------------------------------------------------------------------------
# 3. StepFunctionsHitlBridge Start, Success, Failure, Duplicate & Polling
# ---------------------------------------------------------------------------


def test_step_functions_bridge_start_approve_and_duplicate_guard() -> None:
    ddb = FakeDynamoResource()
    sfn = FakeStepFunctionsClient()
    cfg = _aws_settings()
    repo = DynamoDbWorkshopStateRepo(app_settings=cfg, dynamodb_resource=ddb)
    repo.reset_to_seed()

    # Mark ORD-402 AT_RISK to match Scenario 1 before approving recovery
    ord402 = repo.get_order("ORD-402")
    assert ord402 is not None
    ord402.status = OrderStatus.AT_RISK
    repo.upsert_order(ord402)

    bridge = StepFunctionsHitlBridge(
        state_repo=repo,
        app_settings=cfg,
        sfn_client=sfn,
        poll_retries=2,
        poll_interval_seconds=0.0,
    )

    rec = _sample_internal_approval(approval_id="apr-sfn-001", task_token=None)
    started = bridge.start_approval_workflow(rec)

    assert len(sfn.started_executions) == 1
    started_call = sfn.started_executions[0]
    assert started_call["stateMachineArn"] == cfg.STEP_FUNCTIONS_HITL_ARN
    assert started_call["input"]["approvalId"] == "apr-sfn-001"
    assert started_call["input"]["pkrProtected"] == 45000
    assert started.step_function_execution_arn == started_call["executionArn"]
    assert any(a.action == "EXECUTION_STARTED" for a in started.audit_trail)

    # Simulate Partner A's Step Functions waitForTaskToken Lambda writing taskToken into DynamoDB
    ddb.tables["karkhana-approvals"]._items[("apr-sfn-001",)]["taskToken"] = "real-sfn-token-abc"

    # Owner EDIT_APPROVEs
    card, updated_state = bridge.resolve_approval(
        "apr-sfn-001",
        ApprovalDecisionRequest(
            decision=ApprovalDecision.EDIT_APPROVE,
            edited_message="Sajid bhai, 4h OT + dinner approved.",
            edited_payload={"overtimeHours": 4},
            owner_note="Juki #4 ready",
        ),
    )

    assert card.status == ApprovalStatus.EDITED_APPROVED.value
    assert "taskToken" not in card.model_dump(by_alias=True)
    assert updated_state.pkr_at_risk == 0
    assert updated_state.pkr_saved_today == 12500 + 43320

    assert len(sfn.task_successes) == 1
    success_call = sfn.task_successes[0]
    assert success_call["taskToken"] == "real-sfn-token-abc"
    assert success_call["output"]["decision"] == "EDIT_APPROVE"
    assert success_call["output"]["status"] == "EDITED_APPROVED"
    assert success_call["output"]["finalMessage"] == "Sajid bhai, 4h OT + dinner approved."

    # Duplicate decision MUST raise ApprovalAlreadyResolvedError (409)
    with pytest.raises(ApprovalAlreadyResolvedError):
        bridge.resolve_approval(
            "apr-sfn-001",
            ApprovalDecisionRequest(decision=ApprovalDecision.APPROVE),
        )

    # Missing approval MUST raise ApprovalNotFoundError (404)
    with pytest.raises(ApprovalNotFoundError):
        bridge.resolve_approval(
            "apr-does-not-exist",
            ApprovalDecisionRequest(decision=ApprovalDecision.APPROVE),
        )


def test_step_functions_bridge_reject_sends_task_failure() -> None:
    ddb = FakeDynamoResource()
    sfn = FakeStepFunctionsClient()
    cfg = _aws_settings()
    repo = DynamoDbWorkshopStateRepo(app_settings=cfg, dynamodb_resource=ddb)
    repo.reset_to_seed()

    bridge = StepFunctionsHitlBridge(
        state_repo=repo,
        app_settings=cfg,
        sfn_client=sfn,
        poll_retries=1,
        poll_interval_seconds=0.0,
    )

    rec = _sample_internal_approval(approval_id="apr-reject-001", task_token=None)
    bridge.start_approval_workflow(rec)
    ddb.tables["karkhana-approvals"]._items[("apr-reject-001",)]["taskToken"] = "tok-reject-1"

    card, _ = bridge.resolve_approval(
        "apr-reject-001",
        ApprovalDecisionRequest(
            decision=ApprovalDecision.REJECT,
            owner_note="Will handle in-house tomorrow",
        ),
    )

    assert card.status == ApprovalStatus.REJECTED.value
    assert len(sfn.task_failures) == 1
    assert sfn.task_failures[0] == {
        "taskToken": "tok-reject-1",
        "error": "OwnerRejected",
        "cause": "Will handle in-house tomorrow",
    }


def test_step_functions_bridge_polls_briefly_for_delayed_task_token() -> None:
    ddb = FakeDynamoResource()
    sfn = FakeStepFunctionsClient()
    cfg = _aws_settings()
    repo = DynamoDbWorkshopStateRepo(app_settings=cfg, dynamodb_resource=ddb)
    repo.reset_to_seed()

    rec = _sample_internal_approval(approval_id="apr-lag-001", task_token=None)
    bridge = StepFunctionsHitlBridge(
        state_repo=repo,
        app_settings=cfg,
        sfn_client=sfn,
        poll_retries=3,
        poll_interval_seconds=0.0,
    )
    bridge.start_approval_workflow(rec)

    # Case A: token lands on the 2nd poll attempt
    original_get = repo.get_internal_approval
    calls = {"count": 0}

    def delayed_get(approval_id: str) -> InternalApprovalRecord | None:
        calls["count"] += 1
        if calls["count"] >= 3:
            ddb.tables["karkhana-approvals"]._items[("apr-lag-001",)]["taskToken"] = (
                "delayed-token-ok"
            )
        return original_get(approval_id)

    repo.get_internal_approval = delayed_get  # type: ignore[method-assign]

    card, _ = bridge.resolve_approval(
        "apr-lag-001",
        ApprovalDecisionRequest(decision=ApprovalDecision.APPROVE),
    )
    assert card.status == ApprovalStatus.APPROVED.value
    assert calls["count"] == 3
    assert sfn.task_successes[0]["taskToken"] == "delayed-token-ok"

    # Case B: token never arrives -> raises ApprovalTokenMissingError (mapped to 409)
    repo.get_internal_approval = original_get  # type: ignore[method-assign]
    rec2 = _sample_internal_approval(approval_id="apr-missing-tok", task_token=None)
    bridge.start_approval_workflow(rec2)
    with pytest.raises(ApprovalTokenMissingError):
        bridge.resolve_approval(
            "apr-missing-tok",
            ApprovalDecisionRequest(decision=ApprovalDecision.APPROVE),
        )


# ---------------------------------------------------------------------------
# 4. FastAPI STORAGE_MODE=aws Factory & /health awsReady Wiring
# ---------------------------------------------------------------------------


def test_fastapi_aws_storage_mode_factory_and_health_flag() -> None:
    ddb = FakeDynamoResource()
    sfn = FakeStepFunctionsClient()
    cfg = _aws_settings()

    app = create_app(
        app_settings=cfg,
        dynamodb_resource=ddb,
        sfn_client=sfn,
    )
    assert isinstance(app.state.repo, DynamoDbWorkshopStateRepo)
    assert isinstance(app.state.hitl_bridge, StepFunctionsHitlBridge)

    with TestClient(app) as client:
        health = client.get("/health")
        assert health.status_code == 200
        body = health.json()
        assert body["storageMode"] == "aws"
        assert body["awsReady"] is True

        # Reset demo populates DynamoDB tables cleanly
        reset_res = client.post("/api/reset-demo", json={})
        assert reset_res.status_code == 200
        assert len(reset_res.json()["orders"]) == 6
