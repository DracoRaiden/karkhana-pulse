"""Workshop state repository abstraction and thread-safe local implementation."""

from __future__ import annotations

import json
import threading
from abc import ABC, abstractmethod
from datetime import datetime, timedelta, timezone
from pathlib import Path

from agents.app.config import settings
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
    OrderStatus,
    PriceCreepAlert,
    Worker,
    WorkshopStateSnapshot,
)

PKT = timezone(timedelta(hours=5))
DEFAULT_WORKSHOP_NAME = "Al-Faisal Stitching & Export Workshop (Synthetic Data)"


def now_pkt_iso() -> str:
    """Return current timestamp formatted in PKT (+05:00) ISO-8601."""
    return datetime.now(PKT).replace(microsecond=0).isoformat()


def compute_pkr_at_risk(orders: list[Order]) -> int:
    """Deterministically sum late penalties across all AT_RISK / DELAYED orders."""
    risk_statuses = {OrderStatus.AT_RISK.value, OrderStatus.DELAYED.value}
    return sum(
        order.late_penalty_pkr
        for order in orders
        if order.status in risk_statuses
    )


class WorkshopStateRepo(ABC):
    """Abstract repository interface for local memory or AWS DynamoDB state."""

    @abstractmethod
    def get_snapshot(self) -> WorkshopStateSnapshot:
        """Return a complete, public-safe workshop state snapshot."""

    @abstractmethod
    def save_snapshot(self, snapshot: WorkshopStateSnapshot) -> WorkshopStateSnapshot:
        """Persist a full snapshot while preserving internal server-side tokens."""

    @abstractmethod
    def reset_to_seed(self) -> WorkshopStateSnapshot:
        """Reload calibrated synthetic workshop state from seed JSON."""

    @abstractmethod
    def clear_workshop(self) -> WorkshopStateSnapshot:
        """Clear all operational entities to an empty synthetic workshop."""

    @abstractmethod
    def get_order(self, order_code: str) -> Order | None:
        """Fetch an order by its canonical order_code (e.g. ORD-402)."""

    @abstractmethod
    def upsert_order(self, order: Order) -> Order:
        """Insert or update an order and recompute summary risk metrics."""

    @abstractmethod
    def list_orders(self) -> list[Order]:
        """Return all orders in deterministic order."""

    @abstractmethod
    def get_worker(self, worker_id: str) -> Worker | None:
        """Fetch a karigar by worker_id (e.g. W-01)."""

    @abstractmethod
    def find_worker_by_name(self, name: str) -> Worker | None:
        """Find a karigar by case-insensitive exact or partial name match."""

    @abstractmethod
    def upsert_worker(self, worker: Worker) -> Worker:
        """Insert or update a karigar."""

    @abstractmethod
    def get_stock(self, sku: str) -> MaterialStock | None:
        """Fetch raw material inventory record by SKU."""

    @abstractmethod
    def upsert_stock(self, stock: MaterialStock) -> MaterialStock:
        """Insert or update a raw material SKU."""

    @abstractmethod
    def append_floor_event(self, event: FloorEventParsed) -> FloorEventParsed:
        """Append a parsed floor event to the chronological log."""

    @abstractmethod
    def save_internal_approval(
        self, record: InternalApprovalRecord
    ) -> InternalApprovalRecord:
        """Persist a server-side InternalApprovalRecord (including task_token)."""

    @abstractmethod
    def get_internal_approval(self, approval_id: str) -> InternalApprovalRecord | None:
        """Retrieve server-side InternalApprovalRecord by approval_id."""

    @abstractmethod
    def list_public_approvals(self) -> list[ApprovalCard]:
        """Return all approvals projected via `.to_public()` (never leaking taskToken)."""

    @abstractmethod
    def recompute_summary_metrics(self) -> WorkshopStateSnapshot:
        """Recompute workshop summary KPIs (e.g. pkr_at_risk) and return snapshot."""


class LocalWorkshopStateRepo(WorkshopStateRepo):
    """Thread-safe in-memory WorkshopStateRepo seeded from `contracts/seed_workshop.json`."""

    def __init__(self, seed_file_path: Path | None = None) -> None:
        self._lock = threading.RLock()
        self._seed_file_path = seed_file_path or settings.SEED_FILE_PATH
        self._workshop_name: str = DEFAULT_WORKSHOP_NAME
        self._orders: dict[str, Order] = {}
        self._workers: dict[str, Worker] = {}
        self._stock: dict[str, MaterialStock] = {}
        self._floor_events: list[FloorEventParsed] = []
        self._price_creep_alerts: list[PriceCreepAlert] = []
        self._attendance_logs: list[AttendanceLog] = []
        self._cash_advances: list[CashAdvanceRecord] = []
        self._ledger_entries: list[LedgerEntry] = []
        self._client_receivables: list[ClientReceivable] = []
        self._approvals: dict[str, InternalApprovalRecord] = {}
        self._pkr_saved_today: int = 0
        self._pkr_at_risk: int = 0
        self._last_updated: str = now_pkt_iso()
        self.reset_to_seed()

    def load_seed_snapshot(self) -> WorkshopStateSnapshot:
        """Read and validate the calibrated seed snapshot without mutating repo state."""
        raw = json.loads(self._seed_file_path.read_text(encoding="utf-8"))
        return WorkshopStateSnapshot.model_validate(raw)

    def _build_snapshot_unlocked(self) -> WorkshopStateSnapshot:
        orders = [order.model_copy(deep=True) for order in self._orders.values()]
        workers = [worker.model_copy(deep=True) for worker in self._workers.values()]
        stock = [item.model_copy(deep=True) for item in self._stock.values()]
        floor_events = [evt.model_copy(deep=True) for evt in self._floor_events]

        pending_approvals: list[ApprovalCard] = []
        resolved_approvals: list[ApprovalCard] = []
        for record in self._approvals.values():
            public_card = record.to_public()
            if public_card.status == ApprovalStatus.PENDING.value:
                pending_approvals.append(public_card)
            else:
                resolved_approvals.append(public_card)

        self._pkr_at_risk = compute_pkr_at_risk(orders)

        return WorkshopStateSnapshot(
            workshop_name=self._workshop_name,
            is_synthetic_data=True,
            orders=orders,
            workers=workers,
            stock=stock,
            pending_approvals=pending_approvals,
            resolved_approvals=resolved_approvals,
            floor_events=floor_events,
            price_creep_alerts=[
                a.model_copy(deep=True) for a in self._price_creep_alerts
            ],
            attendance_logs=[
                log.model_copy(deep=True) for log in self._attendance_logs
            ],
            cash_advances=[
                adv.model_copy(deep=True) for adv in self._cash_advances
            ],
            ledger_entries=[
                entry.model_copy(deep=True) for entry in self._ledger_entries
            ],
            client_receivables=[
                rec.model_copy(deep=True) for rec in self._client_receivables
            ],
            pkr_saved_today=self._pkr_saved_today,
            pkr_at_risk=self._pkr_at_risk,
            last_updated=self._last_updated,
        )

    def get_snapshot(self) -> WorkshopStateSnapshot:
        with self._lock:
            return self._build_snapshot_unlocked()

    def save_snapshot(self, snapshot: WorkshopStateSnapshot) -> WorkshopStateSnapshot:
        with self._lock:
            self._workshop_name = snapshot.workshop_name
            self._orders = {
                order.order_code: order.model_copy(deep=True)
                for order in snapshot.orders
            }
            self._workers = {
                worker.worker_id: worker.model_copy(deep=True)
                for worker in snapshot.workers
            }
            self._stock = {
                item.sku: item.model_copy(deep=True) for item in snapshot.stock
            }
            self._floor_events = [
                evt.model_copy(deep=True) for evt in snapshot.floor_events
            ]
            self._price_creep_alerts = [
                a.model_copy(deep=True) for a in snapshot.price_creep_alerts
            ]
            self._attendance_logs = [
                log.model_copy(deep=True) for log in snapshot.attendance_logs
            ]
            self._cash_advances = [
                adv.model_copy(deep=True) for adv in snapshot.cash_advances
            ]
            self._ledger_entries = [
                entry.model_copy(deep=True) for entry in snapshot.ledger_entries
            ]
            self._client_receivables = [
                rec.model_copy(deep=True) for rec in snapshot.client_receivables
            ]

            # Preserve any server-side task_token already stored for matching approvals
            existing_tokens = {
                approval_id: rec.task_token
                for approval_id, rec in self._approvals.items()
            }
            merged_approvals: dict[str, InternalApprovalRecord] = {}
            for card in (*snapshot.pending_approvals, *snapshot.resolved_approvals):
                existing_token = existing_tokens.get(card.approval_id)
                internal = InternalApprovalRecord.model_validate(
                    {
                        **card.model_dump(),
                        "task_token": existing_token,
                    }
                )
                merged_approvals[internal.approval_id] = internal
            self._approvals = merged_approvals

            self._pkr_saved_today = snapshot.pkr_saved_today
            self._last_updated = snapshot.last_updated or now_pkt_iso()
            self._pkr_at_risk = compute_pkr_at_risk(list(self._orders.values()))
            return self._build_snapshot_unlocked()

    def reset_to_seed(self) -> WorkshopStateSnapshot:
        with self._lock:
            seed_snapshot = self.load_seed_snapshot()
            self._approvals = {}
            return self.save_snapshot(seed_snapshot)

    def clear_workshop(self) -> WorkshopStateSnapshot:
        with self._lock:
            self._workshop_name = DEFAULT_WORKSHOP_NAME
            self._orders = {}
            self._workers = {}
            self._stock = {}
            self._floor_events = []
            self._price_creep_alerts = []
            self._attendance_logs = []
            self._cash_advances = []
            self._ledger_entries = []
            self._client_receivables = []
            self._approvals = {}
            self._pkr_saved_today = 0
            self._pkr_at_risk = 0
            self._last_updated = now_pkt_iso()
            return self._build_snapshot_unlocked()

    def get_order(self, order_code: str) -> Order | None:
        with self._lock:
            order = self._orders.get(order_code.upper())
            return order.model_copy(deep=True) if order else None

    def upsert_order(self, order: Order) -> Order:
        with self._lock:
            stored = order.model_copy(deep=True)
            self._orders[stored.order_code] = stored
            self._pkr_at_risk = compute_pkr_at_risk(list(self._orders.values()))
            self._last_updated = now_pkt_iso()
            return stored.model_copy(deep=True)

    def list_orders(self) -> list[Order]:
        with self._lock:
            return [order.model_copy(deep=True) for order in self._orders.values()]

    def get_worker(self, worker_id: str) -> Worker | None:
        with self._lock:
            worker = self._workers.get(worker_id)
            return worker.model_copy(deep=True) if worker else None

    def find_worker_by_name(self, name: str) -> Worker | None:
        cleaned = name.strip().lower()
        if not cleaned:
            return None
        with self._lock:
            # 1. Exact case-insensitive match
            for worker in self._workers.values():
                if worker.name.lower() == cleaned:
                    return worker.model_copy(deep=True)
            # 2. Substring match (e.g., "Tariq" matches "Master Tariq")
            for worker in self._workers.values():
                w_lower = worker.name.lower()
                if cleaned in w_lower or w_lower in cleaned:
                    return worker.model_copy(deep=True)
            return None

    def upsert_worker(self, worker: Worker) -> Worker:
        with self._lock:
            stored = worker.model_copy(deep=True)
            self._workers[stored.worker_id] = stored
            self._last_updated = now_pkt_iso()
            return stored.model_copy(deep=True)

    def get_stock(self, sku: str) -> MaterialStock | None:
        with self._lock:
            item = self._stock.get(sku.upper())
            return item.model_copy(deep=True) if item else None

    def upsert_stock(self, stock: MaterialStock) -> MaterialStock:
        with self._lock:
            stored = stock.model_copy(deep=True)
            self._stock[stored.sku] = stored
            self._last_updated = now_pkt_iso()
            return stored.model_copy(deep=True)

    def append_floor_event(self, event: FloorEventParsed) -> FloorEventParsed:
        with self._lock:
            stored = event.model_copy(deep=True)
            self._floor_events.append(stored)
            self._last_updated = now_pkt_iso()
            return stored.model_copy(deep=True)

    def save_internal_approval(
        self, record: InternalApprovalRecord
    ) -> InternalApprovalRecord:
        with self._lock:
            stored = record.model_copy(deep=True)
            self._approvals[stored.approval_id] = stored
            self._last_updated = now_pkt_iso()
            return stored.model_copy(deep=True)

    def get_internal_approval(self, approval_id: str) -> InternalApprovalRecord | None:
        with self._lock:
            record = self._approvals.get(approval_id)
            return record.model_copy(deep=True) if record else None

    def list_public_approvals(self) -> list[ApprovalCard]:
        with self._lock:
            return [record.to_public() for record in self._approvals.values()]

    def recompute_summary_metrics(self) -> WorkshopStateSnapshot:
        with self._lock:
            self._pkr_at_risk = compute_pkr_at_risk(list(self._orders.values()))
            return self._build_snapshot_unlocked()
