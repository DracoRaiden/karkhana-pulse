"""AWS DynamoDB WorkshopStateRepo adapter for live STORAGE_MODE=aws execution.

Matches `contracts/API_CONTRACT.md` (Section 3) table & key schemas 1-to-1:
- `Orders` (`DDB_ORDERS_TABLE`): PK=`orderCode`
- `WorkersAndStock` (`DDB_WORKERS_STOCK_TABLE`): PK=`entityType` ("WORKER"|"STOCK"|"META"), SK=`entityId`
- `FloorEvents` (`DDB_FLOOR_EVENTS_TABLE`): PK=`workshopId`, SK=`createdAt#eventId`
- `PendingApprovals` (`DDB_APPROVALS_TABLE`): PK=`approvalId`

Security Invariant:
    `taskToken` is stored strictly server-side inside `PendingApprovals`.
    `save_internal_approval` never clobbers an existing `taskToken` written
    asynchronously by AWS Step Functions `waitForTaskToken`, and all public
    read methods (`get_snapshot`, `list_public_approvals`) strip `taskToken`
    via `.to_public()`.
"""

from __future__ import annotations

import json
import math
from decimal import Decimal
from pathlib import Path
from typing import Any

import boto3
from boto3.dynamodb.conditions import Key

from agents.app.config import Settings, settings as default_settings
from agents.app.services.state_repo import (
    DEFAULT_WORKSHOP_NAME,
    WorkshopStateRepo,
    compute_pkr_at_risk,
    now_pkt_iso,
)
from contracts.schemas import (
    ApprovalCard,
    ApprovalStatus,
    AttendanceLog,
    CashAdvanceRecord,
    ClientReceivable,
    FloorEventParsed,
    InternalApprovalRecord,
    LedgerEntry,
    MaterialStock,
    Order,
    PriceCreepAlert,
    Worker,
    WorkshopStateSnapshot,
)

DEFAULT_WORKSHOP_ID = "al-faisal-synthetic"
DEFAULT_FLOOR_EVENTS_SK_ATTR = "createdAt#eventId"
META_ENTITY_TYPE = "META"
META_ENTITY_ID = "WORKSHOP"


def to_ddb_item(value: Any) -> Any:
    """Recursively convert Python structures into DynamoDB-safe values (`float` -> `Decimal`)."""
    if isinstance(value, bool):
        return value
    if isinstance(value, float):
        if math.isnan(value) or math.isinf(value):
            return Decimal("0")
        return Decimal(str(value))
    if isinstance(value, (int, Decimal)) or value is None or isinstance(value, str):
        return value
    if isinstance(value, dict):
        return {str(k): to_ddb_item(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [to_ddb_item(v) for v in value]
    return value


def from_ddb_item(value: Any) -> Any:
    """Recursively convert DynamoDB `Decimal` values back into Python `int`/`float`."""
    if isinstance(value, Decimal):
        if value == value.to_integral_value():
            return int(value)
        return float(value)
    if isinstance(value, dict):
        return {k: from_ddb_item(v) for k, v in value.items()}
    if isinstance(value, list):
        return [from_ddb_item(v) for v in value]
    return value


class DynamoDbWorkshopStateRepo(WorkshopStateRepo):
    """DynamoDB-backed WorkshopStateRepo with strict `camelCase` wire alignment."""

    def __init__(
        self,
        app_settings: Settings | None = None,
        dynamodb_resource: Any | None = None,
        seed_file_path: Path | None = None,
        workshop_id: str = DEFAULT_WORKSHOP_ID,
        floor_events_sk_attr: str = DEFAULT_FLOOR_EVENTS_SK_ATTR,
    ) -> None:
        self._settings = app_settings or default_settings
        self._seed_file_path = seed_file_path or self._settings.SEED_FILE_PATH
        self._workshop_id = workshop_id
        self._floor_events_sk_attr = floor_events_sk_attr

        orders_table_name = self._settings.DDB_ORDERS_TABLE
        workers_stock_table_name = self._settings.DDB_WORKERS_STOCK_TABLE
        floor_events_table_name = self._settings.DDB_FLOOR_EVENTS_TABLE
        approvals_table_name = self._settings.DDB_APPROVALS_TABLE

        if dynamodb_resource is None:
            missing = [
                env_name
                for env_name, val in (
                    ("DDB_ORDERS_TABLE", orders_table_name),
                    ("DDB_WORKERS_STOCK_TABLE", workers_stock_table_name),
                    ("DDB_FLOOR_EVENTS_TABLE", floor_events_table_name),
                    ("DDB_APPROVALS_TABLE", approvals_table_name),
                )
                if not val or not val.strip()
            ]
            if missing:
                raise ValueError(
                    f"Missing DynamoDB table configuration for STORAGE_MODE=aws: {', '.join(missing)}"
                )
            self._ddb = boto3.resource("dynamodb", region_name=self._settings.AWS_REGION)
        else:
            self._ddb = dynamodb_resource
            orders_table_name = orders_table_name or "Orders"
            workers_stock_table_name = workers_stock_table_name or "WorkersAndStock"
            floor_events_table_name = floor_events_table_name or "FloorEvents"
            approvals_table_name = approvals_table_name or "PendingApprovals"

        self._orders_table = self._ddb.Table(orders_table_name)
        self._workers_stock_table = self._ddb.Table(workers_stock_table_name)
        self._floor_events_table = self._ddb.Table(floor_events_table_name)
        self._approvals_table = self._ddb.Table(approvals_table_name)

    def load_seed_snapshot(self) -> WorkshopStateSnapshot:
        """Read and validate the calibrated seed snapshot without mutating DynamoDB."""
        raw = json.loads(self._seed_file_path.read_text(encoding="utf-8"))
        return WorkshopStateSnapshot.model_validate(raw)

    # ------------------------------------------------------------------
    # Internal DynamoDB Helpers
    # ------------------------------------------------------------------

    @staticmethod
    def _scan_all(table: Any) -> list[dict[str, Any]]:
        items: list[dict[str, Any]] = []
        response = table.scan()
        items.extend(response.get("Items", []))
        while "LastEvaluatedKey" in response:
            response = table.scan(ExclusiveStartKey=response["LastEvaluatedKey"])
            items.extend(response.get("Items", []))
        return items

    @staticmethod
    def _query_partition(table: Any, pk_name: str, pk_value: str) -> list[dict[str, Any]]:
        items: list[dict[str, Any]] = []
        kwargs: dict[str, Any] = {
            "KeyConditionExpression": Key(pk_name).eq(pk_value),
        }
        response = table.query(**kwargs)
        items.extend(response.get("Items", []))
        while "LastEvaluatedKey" in response:
            response = table.query(
                **kwargs,
                ExclusiveStartKey=response["LastEvaluatedKey"],
            )
            items.extend(response.get("Items", []))
        return items

    def _get_meta(self) -> dict[str, Any]:
        res = self._workers_stock_table.get_item(
            Key={"entityType": META_ENTITY_TYPE, "entityId": META_ENTITY_ID}
        )
        raw = res.get("Item")
        if not raw:
            return {
                "workshopName": DEFAULT_WORKSHOP_NAME,
                "pkrSavedToday": 0,
                "pkrAtRisk": 0,
                "lastUpdated": now_pkt_iso(),
            }
        return from_ddb_item(raw)

    def _put_meta(
        self,
        *,
        workshop_name: str,
        pkr_saved_today: int,
        pkr_at_risk: int,
        last_updated: str,
    ) -> None:
        item = to_ddb_item(
            {
                "entityType": META_ENTITY_TYPE,
                "entityId": META_ENTITY_ID,
                "workshopName": workshop_name,
                "pkrSavedToday": int(pkr_saved_today),
                "pkrAtRisk": int(pkr_at_risk),
                "lastUpdated": last_updated,
            }
        )
        self._workers_stock_table.put_item(Item=item)

    def _list_workers(self) -> list[Worker]:
        raw_items = self._query_partition(self._workers_stock_table, "entityType", "WORKER")
        workers: list[Worker] = []
        for raw in raw_items:
            cleaned = from_ddb_item(raw)
            cleaned.pop("entityType", None)
            cleaned.pop("entityId", None)
            workers.append(Worker.model_validate(cleaned))
        workers.sort(key=lambda w: w.worker_id)
        return workers

    def _list_stock(self) -> list[MaterialStock]:
        raw_items = self._query_partition(self._workers_stock_table, "entityType", "STOCK")
        stock_items: list[MaterialStock] = []
        for raw in raw_items:
            cleaned = from_ddb_item(raw)
            cleaned.pop("entityType", None)
            cleaned.pop("entityId", None)
            stock_items.append(MaterialStock.model_validate(cleaned))
        stock_items.sort(key=lambda s: s.sku)
        return stock_items

    def _list_price_creep_alerts(self) -> list[PriceCreepAlert]:
        raw_items = self._query_partition(self._workers_stock_table, "entityType", "PRICE_ALERT")
        alerts: list[PriceCreepAlert] = []
        for raw in raw_items:
            cleaned = from_ddb_item(raw)
            cleaned.pop("entityType", None)
            cleaned.pop("entityId", None)
            alerts.append(PriceCreepAlert.model_validate(cleaned))
        alerts.sort(key=lambda a: a.created_at, reverse=True)
        return alerts

    def _list_attendance_logs(self) -> list[AttendanceLog]:
        raw_items = self._query_partition(self._workers_stock_table, "entityType", "ATTENDANCE")
        logs: list[AttendanceLog] = []
        for raw in raw_items:
            cleaned = from_ddb_item(raw)
            cleaned.pop("entityType", None)
            cleaned.pop("entityId", None)
            logs.append(AttendanceLog.model_validate(cleaned))
        logs.sort(key=lambda l: l.timestamp, reverse=True)
        return logs

    def _list_cash_advances(self) -> list[CashAdvanceRecord]:
        raw_items = self._query_partition(self._workers_stock_table, "entityType", "ADVANCE")
        advances: list[CashAdvanceRecord] = []
        for raw in raw_items:
            cleaned = from_ddb_item(raw)
            cleaned.pop("entityType", None)
            cleaned.pop("entityId", None)
            advances.append(CashAdvanceRecord.model_validate(cleaned))
        advances.sort(key=lambda a: a.created_at, reverse=True)
        return advances

    def _list_ledger_entries(self) -> list[LedgerEntry]:
        raw_items = self._query_partition(self._workers_stock_table, "entityType", "LEDGER")
        entries: list[LedgerEntry] = []
        for raw in raw_items:
            cleaned = from_ddb_item(raw)
            cleaned.pop("entityType", None)
            cleaned.pop("entityId", None)
            entries.append(LedgerEntry.model_validate(cleaned))
        entries.sort(key=lambda e: e.created_at, reverse=True)
        return entries

    def _list_client_receivables(self) -> list[ClientReceivable]:
        raw_items = self._query_partition(self._workers_stock_table, "entityType", "RECEIVABLE")
        clients: list[ClientReceivable] = []
        for raw in raw_items:
            cleaned = from_ddb_item(raw)
            cleaned.pop("entityType", None)
            cleaned.pop("entityId", None)
            clients.append(ClientReceivable.model_validate(cleaned))
        clients.sort(key=lambda c: c.balance_due_pkr, reverse=True)
        return clients

    def _list_floor_events(self) -> list[FloorEventParsed]:
        raw_items = self._query_partition(
            self._floor_events_table, "workshopId", self._workshop_id
        )
        events: list[FloorEventParsed] = []
        for raw in raw_items:
            cleaned = from_ddb_item(raw)
            cleaned.pop("workshopId", None)
            cleaned.pop(self._floor_events_sk_attr, None)
            events.append(FloorEventParsed.model_validate(cleaned))
        events.sort(key=lambda e: (e.created_at, e.event_id))
        return events

    def _list_internal_approvals(self) -> list[InternalApprovalRecord]:
        raw_items = self._scan_all(self._approvals_table)
        records = [
            InternalApprovalRecord.model_validate(from_ddb_item(raw))
            for raw in raw_items
        ]
        records.sort(key=lambda r: (r.created_at, r.approval_id))
        return records

    def _clear_table_items(
        self,
        table: Any,
        items: list[dict[str, Any]],
        key_attrs: tuple[str, ...],
    ) -> None:
        if not items:
            return
        for item in items:
            key = {attr: item[attr] for attr in key_attrs if attr in item}
            if len(key) == len(key_attrs):
                table.delete_item(Key=key)

    # ------------------------------------------------------------------
    # WorkshopStateRepo Implementation
    # ------------------------------------------------------------------

    def get_snapshot(self) -> WorkshopStateSnapshot:
        orders = self.list_orders()
        workers = self._list_workers()
        stock = self._list_stock()
        floor_events = self._list_floor_events()
        price_creep_alerts = self._list_price_creep_alerts()
        attendance_logs = self._list_attendance_logs()
        cash_advances = self._list_cash_advances()
        ledger_entries = self._list_ledger_entries()
        client_receivables = self._list_client_receivables()
        meta = self._get_meta()

        pending_approvals: list[ApprovalCard] = []
        resolved_approvals: list[ApprovalCard] = []
        for record in self._list_internal_approvals():
            public_card = record.to_public()
            if public_card.status == ApprovalStatus.PENDING.value:
                pending_approvals.append(public_card)
            else:
                resolved_approvals.append(public_card)

        pkr_at_risk = compute_pkr_at_risk(orders)

        return WorkshopStateSnapshot(
            workshop_name=str(meta.get("workshopName") or DEFAULT_WORKSHOP_NAME),
            is_synthetic_data=True,
            orders=orders,
            workers=workers,
            stock=stock,
            pending_approvals=pending_approvals,
            resolved_approvals=resolved_approvals,
            floor_events=floor_events,
            price_creep_alerts=price_creep_alerts,
            attendance_logs=attendance_logs,
            cash_advances=cash_advances,
            ledger_entries=ledger_entries,
            client_receivables=client_receivables,
            pkr_saved_today=int(meta.get("pkrSavedToday", 0)),
            pkr_at_risk=pkr_at_risk,
            last_updated=str(meta.get("lastUpdated") or now_pkt_iso()),
        )

    def save_snapshot(self, snapshot: WorkshopStateSnapshot) -> WorkshopStateSnapshot:
        # 1. Reconcile Orders table
        existing_orders = self._scan_all(self._orders_table)
        target_order_codes = {o.order_code for o in snapshot.orders}
        stale_orders = [
            item
            for item in existing_orders
            if item.get("orderCode") not in target_order_codes
        ]
        self._clear_table_items(self._orders_table, stale_orders, ("orderCode",))
        for order in snapshot.orders:
            self._orders_table.put_item(
                Item=to_ddb_item(order.model_dump(by_alias=True, mode="json"))
            )

        # 2. Reconcile Workers & Stock partitions
        existing_workers = self._query_partition(
            self._workers_stock_table, "entityType", "WORKER"
        )
        target_worker_ids = {w.worker_id for w in snapshot.workers}
        stale_workers = [
            item
            for item in existing_workers
            if item.get("entityId") not in target_worker_ids
        ]
        self._clear_table_items(
            self._workers_stock_table, stale_workers, ("entityType", "entityId")
        )
        for worker in snapshot.workers:
            payload = worker.model_dump(by_alias=True, mode="json")
            payload["entityType"] = "WORKER"
            payload["entityId"] = worker.worker_id
            self._workers_stock_table.put_item(Item=to_ddb_item(payload))

        existing_stock = self._query_partition(
            self._workers_stock_table, "entityType", "STOCK"
        )
        target_skus = {s.sku for s in snapshot.stock}
        stale_stock = [
            item for item in existing_stock if item.get("entityId") not in target_skus
        ]
        self._clear_table_items(
            self._workers_stock_table, stale_stock, ("entityType", "entityId")
        )
        for item in snapshot.stock:
            payload = item.model_dump(by_alias=True, mode="json")
            payload["entityType"] = "STOCK"
            payload["entityId"] = item.sku
            self._workers_stock_table.put_item(Item=to_ddb_item(payload))

        # 2B. Reconcile PriceCreepAlerts, AttendanceLogs, CashAdvances, Ledger & Receivables
        for etype, records, id_attr in (
            ("PRICE_ALERT", snapshot.price_creep_alerts, "alert_id"),
            ("ATTENDANCE", snapshot.attendance_logs, "log_id"),
            ("ADVANCE", snapshot.cash_advances, "advance_id"),
            ("LEDGER", snapshot.ledger_entries, "entry_id"),
            ("RECEIVABLE", snapshot.client_receivables, "client_id"),
        ):
            existing_rows = self._query_partition(self._workers_stock_table, "entityType", etype)
            target_ids = {getattr(rec, id_attr) for rec in records}
            stale_rows = [r for r in existing_rows if r.get("entityId") not in target_ids]
            self._clear_table_items(
                self._workers_stock_table, stale_rows, ("entityType", "entityId")
            )
            for rec in records:
                payload = rec.model_dump(by_alias=True, mode="json")
                payload["entityType"] = etype
                payload["entityId"] = getattr(rec, id_attr)
                self._workers_stock_table.put_item(Item=to_ddb_item(payload))

        # 3. Reconcile FloorEvents partition
        existing_events = self._query_partition(
            self._floor_events_table, "workshopId", self._workshop_id
        )
        target_event_sks = {
            f"{evt.created_at}#{evt.event_id}" for evt in snapshot.floor_events
        }
        stale_events = [
            item
            for item in existing_events
            if item.get(self._floor_events_sk_attr) not in target_event_sks
        ]
        self._clear_table_items(
            self._floor_events_table,
            stale_events,
            ("workshopId", self._floor_events_sk_attr),
        )
        for evt in snapshot.floor_events:
            payload = evt.model_dump(by_alias=True, mode="json")
            payload["workshopId"] = self._workshop_id
            payload[self._floor_events_sk_attr] = f"{evt.created_at}#{evt.event_id}"
            self._floor_events_table.put_item(Item=to_ddb_item(payload))

        # 4. Reconcile PendingApprovals while strictly preserving server-side taskToken
        existing_approvals = self._scan_all(self._approvals_table)
        target_approval_ids = {
            card.approval_id
            for card in (*snapshot.pending_approvals, *snapshot.resolved_approvals)
        }
        stale_approvals = [
            item
            for item in existing_approvals
            if item.get("approvalId") not in target_approval_ids
        ]
        self._clear_table_items(
            self._approvals_table, stale_approvals, ("approvalId",)
        )
        for card in (*snapshot.pending_approvals, *snapshot.resolved_approvals):
            internal = InternalApprovalRecord.model_validate(
                {**card.model_dump(), "task_token": None}
            )
            # Uses merge-safe save_internal_approval so existing taskToken is NEVER clobbered
            self.save_internal_approval(internal)

        # 5. Persist Workshop META counters
        pkr_at_risk = compute_pkr_at_risk(snapshot.orders)
        self._put_meta(
            workshop_name=snapshot.workshop_name,
            pkr_saved_today=snapshot.pkr_saved_today,
            pkr_at_risk=pkr_at_risk,
            last_updated=snapshot.last_updated or now_pkt_iso(),
        )

        return self.get_snapshot()

    def reset_to_seed(self) -> WorkshopStateSnapshot:
        seed_snapshot = self.load_seed_snapshot()
        # Clear any lingering approvals before restoring seed state
        existing_approvals = self._scan_all(self._approvals_table)
        self._clear_table_items(
            self._approvals_table, existing_approvals, ("approvalId",)
        )
        return self.save_snapshot(seed_snapshot)

    def clear_workshop(self) -> WorkshopStateSnapshot:
        self._clear_table_items(
            self._orders_table, self._scan_all(self._orders_table), ("orderCode",)
        )
        existing_workers = self._query_partition(
            self._workers_stock_table, "entityType", "WORKER"
        )
        self._clear_table_items(
            self._workers_stock_table, existing_workers, ("entityType", "entityId")
        )
        existing_stock = self._query_partition(
            self._workers_stock_table, "entityType", "STOCK"
        )
        self._clear_table_items(
            self._workers_stock_table, existing_stock, ("entityType", "entityId")
        )
        existing_events = self._query_partition(
            self._floor_events_table, "workshopId", self._workshop_id
        )
        self._clear_table_items(
            self._floor_events_table,
            existing_events,
            ("workshopId", self._floor_events_sk_attr),
        )
        self._clear_table_items(
            self._approvals_table,
            self._scan_all(self._approvals_table),
            ("approvalId",),
        )

        ts = now_pkt_iso()
        self._put_meta(
            workshop_name=DEFAULT_WORKSHOP_NAME,
            pkr_saved_today=0,
            pkr_at_risk=0,
            last_updated=ts,
        )
        return self.get_snapshot()

    def get_order(self, order_code: str) -> Order | None:
        res = self._orders_table.get_item(Key={"orderCode": order_code.upper()})
        raw = res.get("Item")
        if not raw:
            return None
        return Order.model_validate(from_ddb_item(raw))

    def upsert_order(self, order: Order) -> Order:
        stored = order.model_copy(deep=True)
        self._orders_table.put_item(
            Item=to_ddb_item(stored.model_dump(by_alias=True, mode="json"))
        )
        orders = self.list_orders()
        meta = self._get_meta()
        self._put_meta(
            workshop_name=str(meta.get("workshopName") or DEFAULT_WORKSHOP_NAME),
            pkr_saved_today=int(meta.get("pkrSavedToday", 0)),
            pkr_at_risk=compute_pkr_at_risk(orders),
            last_updated=now_pkt_iso(),
        )
        return stored

    def list_orders(self) -> list[Order]:
        raw_items = self._scan_all(self._orders_table)
        orders = [Order.model_validate(from_ddb_item(raw)) for raw in raw_items]
        orders.sort(key=lambda o: o.order_code)
        return orders

    def get_worker(self, worker_id: str) -> Worker | None:
        res = self._workers_stock_table.get_item(
            Key={"entityType": "WORKER", "entityId": worker_id}
        )
        raw = res.get("Item")
        if not raw:
            return None
        cleaned = from_ddb_item(raw)
        cleaned.pop("entityType", None)
        cleaned.pop("entityId", None)
        return Worker.model_validate(cleaned)

    def find_worker_by_name(self, name: str) -> Worker | None:
        cleaned = name.strip().lower()
        if not cleaned:
            return None
        workers = self._list_workers()
        for worker in workers:
            if worker.name.lower() == cleaned:
                return worker
        for worker in workers:
            w_lower = worker.name.lower()
            if cleaned in w_lower or w_lower in cleaned:
                return worker
        return None

    def upsert_worker(self, worker: Worker) -> Worker:
        stored = worker.model_copy(deep=True)
        payload = stored.model_dump(by_alias=True, mode="json")
        payload["entityType"] = "WORKER"
        payload["entityId"] = stored.worker_id
        self._workers_stock_table.put_item(Item=to_ddb_item(payload))
        meta = self._get_meta()
        self._put_meta(
            workshop_name=str(meta.get("workshopName") or DEFAULT_WORKSHOP_NAME),
            pkr_saved_today=int(meta.get("pkrSavedToday", 0)),
            pkr_at_risk=int(meta.get("pkrAtRisk", 0)),
            last_updated=now_pkt_iso(),
        )
        return stored

    def get_stock(self, sku: str) -> MaterialStock | None:
        res = self._workers_stock_table.get_item(
            Key={"entityType": "STOCK", "entityId": sku.upper()}
        )
        raw = res.get("Item")
        if not raw:
            return None
        cleaned = from_ddb_item(raw)
        cleaned.pop("entityType", None)
        cleaned.pop("entityId", None)
        return MaterialStock.model_validate(cleaned)

    def upsert_stock(self, stock: MaterialStock) -> MaterialStock:
        stored = stock.model_copy(deep=True)
        payload = stored.model_dump(by_alias=True, mode="json")
        payload["entityType"] = "STOCK"
        payload["entityId"] = stored.sku
        self._workers_stock_table.put_item(Item=to_ddb_item(payload))
        meta = self._get_meta()
        self._put_meta(
            workshop_name=str(meta.get("workshopName") or DEFAULT_WORKSHOP_NAME),
            pkr_saved_today=int(meta.get("pkrSavedToday", 0)),
            pkr_at_risk=int(meta.get("pkrAtRisk", 0)),
            last_updated=now_pkt_iso(),
        )
        return stored

    def append_floor_event(self, event: FloorEventParsed) -> FloorEventParsed:
        stored = event.model_copy(deep=True)
        payload = stored.model_dump(by_alias=True, mode="json")
        payload["workshopId"] = self._workshop_id
        payload[self._floor_events_sk_attr] = f"{stored.created_at}#{stored.event_id}"
        self._floor_events_table.put_item(Item=to_ddb_item(payload))
        meta = self._get_meta()
        self._put_meta(
            workshop_name=str(meta.get("workshopName") or DEFAULT_WORKSHOP_NAME),
            pkr_saved_today=int(meta.get("pkrSavedToday", 0)),
            pkr_at_risk=int(meta.get("pkrAtRisk", 0)),
            last_updated=now_pkt_iso(),
        )
        return stored

    def save_internal_approval(
        self, record: InternalApprovalRecord
    ) -> InternalApprovalRecord:
        """Persist InternalApprovalRecord while preserving any Step Functions `taskToken`.

        When `record.task_token` is None, uses DynamoDB `update_item` excluding
        `taskToken` so a concurrent Step Functions `waitForTaskToken` write is
        never overwritten.
        """
        stored = record.model_copy(deep=True)
        serialized = to_ddb_item(stored.model_dump(by_alias=True, mode="json"))

        if stored.task_token is not None:
            self._approvals_table.put_item(Item=serialized)
        else:
            # Remove PK and taskToken so UpdateExpression never touches taskToken
            serialized.pop("approvalId", None)
            serialized.pop("taskToken", None)
            expr_names: dict[str, str] = {}
            expr_values: dict[str, Any] = {}
            set_clauses: list[str] = []
            for idx, (attr, val) in enumerate(serialized.items()):
                name_key = f"#a{idx}"
                val_key = f":v{idx}"
                expr_names[name_key] = attr
                expr_values[val_key] = val
                set_clauses.append(f"{name_key} = {val_key}")

            res = self._approvals_table.update_item(
                Key={"approvalId": stored.approval_id},
                UpdateExpression="SET " + ", ".join(set_clauses),
                ExpressionAttributeNames=expr_names,
                ExpressionAttributeValues=expr_values,
                ReturnValues="ALL_NEW",
            )
            updated_attrs = res.get("Attributes")
            if updated_attrs:
                stored = InternalApprovalRecord.model_validate(
                    from_ddb_item(updated_attrs)
                )

        meta = self._get_meta()
        self._put_meta(
            workshop_name=str(meta.get("workshopName") or DEFAULT_WORKSHOP_NAME),
            pkr_saved_today=int(meta.get("pkrSavedToday", 0)),
            pkr_at_risk=int(meta.get("pkrAtRisk", 0)),
            last_updated=now_pkt_iso(),
        )
        return stored

    def get_internal_approval(self, approval_id: str) -> InternalApprovalRecord | None:
        res = self._approvals_table.get_item(Key={"approvalId": approval_id})
        raw = res.get("Item")
        if not raw:
            return None
        return InternalApprovalRecord.model_validate(from_ddb_item(raw))

    def list_public_approvals(self) -> list[ApprovalCard]:
        return [record.to_public() for record in self._list_internal_approvals()]

    def recompute_summary_metrics(self) -> WorkshopStateSnapshot:
        orders = self.list_orders()
        meta = self._get_meta()
        self._put_meta(
            workshop_name=str(meta.get("workshopName") or DEFAULT_WORKSHOP_NAME),
            pkr_saved_today=int(meta.get("pkrSavedToday", 0)),
            pkr_at_risk=compute_pkr_at_risk(orders),
            last_updated=str(meta.get("lastUpdated") or now_pkt_iso()),
        )
        return self.get_snapshot()
