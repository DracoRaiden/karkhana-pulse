"""Pure deterministic Karigar Wage, Raw-Material Stock & HITL Execution Engine.

Enforces Hackathon Rule 3 (Fair Worker Guardrail):
    Reporting defects NEVER auto-deducts from `worker.accrued_wage_pkr`.
    Disputed rework amounts are isolated into `worker.pending_rework_hold_pkr`
    and require explicit owner sign-off via a `WORKER_WAGE_REVIEW` HITL card.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from agents.app.engines.ripple_engine import (
    STATION_BASE_PIECES_PER_HOUR,
    round_pkr,
)
from contracts.schemas import (
    ApprovalActionType,
    ApprovalDecision,
    ApprovalDecisionRequest,
    DefectSeverity,
    FloorEventParsed,
    InternalApprovalRecord,
    MaterialStock,
    Order,
    OrderStatus,
    ProductionStage,
    Worker,
    WorkshopStateSnapshot,
)

# Fallback material usage per SCRAP piece if not explicitly provided on DefectAssessment
ORDER_DEFAULT_MATERIAL_MAP: dict[str, tuple[str, float]] = {
    "ORD-401": ("MAT-02", 1.2),   # Cotton Fleece Hoodies (meters/piece)
    "ORD-402": ("MAT-01", 0.75),  # Navy Pique Polo Shirts (meters/piece) -> 15 * 0.75 = 11.25m
    "ORD-403": ("MAT-03", 1.0),   # Track Jackets (zippers/piece)
    "ORD-404": ("MAT-05", 0.25),  # Crewneck Sweatshirts (cones/piece)
    "ORD-405": ("MAT-01", 0.65),  # Basic Jersey T-Shirts
    "ORD-406": ("MAT-04", 1.0),   # Chino Shorts
}


@dataclass(frozen=True)
class ProductionProgressResult:
    """Typed output of `apply_production_progress`."""

    order_code: str | None = None
    worker_id: str | None = None
    worker_name: str | None = None
    credited_qty: int = 0
    wage_delta_pkr: int = 0
    stage_changed: bool = False
    order_completed: bool = False
    worker_marked_absent: bool = False


@dataclass(frozen=True)
class StockDeductionResult:
    """Typed output of `apply_defect_and_stock_deduction`."""

    order_code: str | None = None
    sku: str | None = None
    material_name: str | None = None
    deducted_qty: float = 0.0
    remaining_qty: float = 0.0
    reorder_threshold: float = 0.0
    below_threshold: bool = False
    shortfall_qty: float = 0.0
    recommended_po_qty: float = 0.0
    scrap_material_cost_pkr: int = 0
    estimated_po_cost_pkr: int = 0
    worker_id: str | None = None
    worker_name: str | None = None
    rework_hold_pkr: int = 0


@dataclass(frozen=True)
class ActionExecutionResult:
    """Typed output of `execute_approved_action`."""

    action_type: str
    decision: str
    mutated_order_codes: tuple[str, ...] = ()
    mutated_worker_ids: tuple[str, ...] = ()
    mutated_skus: tuple[str, ...] = ()
    pkr_saved_delta: int = 0
    details: str = ""


def _find_order(state: WorkshopStateSnapshot, order_code: str | None) -> Order | None:
    if not order_code:
        return None
    needle = order_code.strip().upper()
    for order in state.orders:
        if order.order_code.upper() == needle:
            return order
    return None


def _find_worker_by_id(state: WorkshopStateSnapshot, worker_id: str | None) -> Worker | None:
    if not worker_id:
        return None
    for worker in state.workers:
        if worker.worker_id == worker_id:
            return worker
    return None


def _find_worker_by_name(state: WorkshopStateSnapshot, name: str | None) -> Worker | None:
    if not name or not name.strip():
        return None
    needle = name.strip().lower()
    for worker in state.workers:
        if worker.name.lower() == needle:
            return worker
    for worker in state.workers:
        w_lower = worker.name.lower()
        if needle in w_lower or w_lower in needle:
            return worker
    return None


def _resolve_event_worker(
    state: WorkshopStateSnapshot,
    event: FloorEventParsed,
    order: Order | None,
) -> Worker | None:
    worker = _find_worker_by_name(state, event.worker_name)
    if worker is not None:
        return worker
    worker = _find_worker_by_name(state, event.submitted_by)
    if worker is not None:
        return worker
    if order and order.assigned_worker_ids:
        return _find_worker_by_id(state, order.assigned_worker_ids[0])
    return None


def _find_stock(state: WorkshopStateSnapshot, sku: str | None) -> MaterialStock | None:
    if not sku:
        return None
    needle = sku.strip().upper()
    for item in state.stock:
        if item.sku.upper() == needle:
            return item
    return None


def apply_production_progress(
    state: WorkshopStateSnapshot,
    event: FloorEventParsed,
) -> ProductionProgressResult:
    """Apply completed piece progress, stage handoff, worker absence, and piece-rate wages."""
    order = _find_order(state, event.order_code)
    worker = _resolve_event_worker(state, event, order)

    worker_marked_absent = False
    if event.worker_absent and worker is not None:
        worker.is_available = False
        worker_marked_absent = True

    credited_qty = 0
    wage_delta_pkr = 0
    stage_changed = False
    order_completed = False

    if event.good_qty > 0 and order is not None:
        credited_qty = event.good_qty
        order.completed_qty = min(order.total_qty, order.completed_qty + event.good_qty)

        # Reduce remaining hours proportionally to completed work
        station_val = (
            event.station.value
            if isinstance(event.station, ProductionStage)
            else str(event.station)
        )
        rate = STATION_BASE_PIECES_PER_HOUR.get(station_val, 5.0)
        hours_worked = round(event.good_qty / rate, 2)
        order.estimated_hours_remaining = round(
            max(0.0, order.estimated_hours_remaining - hours_worked),
            2,
        )

        if event.stage_to is not None:
            target_stage = (
                event.stage_to.value
                if isinstance(event.stage_to, ProductionStage)
                else str(event.stage_to)
            )
            if order.current_stage != target_stage:
                order.current_stage = ProductionStage(target_stage)
                stage_changed = True
                # Reserve realistic downstream QC / Dispatch hours if stage moved forward
                if target_stage == ProductionStage.QC.value and order.estimated_hours_remaining < 2.0:
                    order.estimated_hours_remaining = 2.0

        if (
            order.current_stage == ProductionStage.DISPATCH.value
            and order.completed_qty >= order.total_qty
        ):
            order.status = OrderStatus.COMPLETED
            order.estimated_hours_remaining = 0.0
            order_completed = True

        if worker is not None:
            worker.pieces_completed_today += credited_qty
            wage_delta_pkr = credited_qty * worker.piece_rate_pkr
            worker.accrued_wage_pkr += wage_delta_pkr

    return ProductionProgressResult(
        order_code=order.order_code if order else event.order_code,
        worker_id=worker.worker_id if worker else None,
        worker_name=worker.name if worker else None,
        credited_qty=credited_qty,
        wage_delta_pkr=wage_delta_pkr,
        stage_changed=stage_changed,
        order_completed=order_completed,
        worker_marked_absent=worker_marked_absent,
    )


def apply_defect_and_stock_deduction(
    state: WorkshopStateSnapshot,
    event: FloorEventParsed,
) -> StockDeductionResult:
    """Apply defect counts, replacement stock deduction for SCRAP, and fair rework holds.

    Hackathon Rule 3: NEVER auto-deducts from `worker.accrued_wage_pkr`.
    """
    defect = event.defect_assessment
    if (
        defect is None
        or defect.defect_qty <= 0
        or defect.severity == DefectSeverity.NONE.value
    ):
        return StockDeductionResult(order_code=event.order_code)

    order = _find_order(state, event.order_code)
    if order is not None:
        order.defect_qty += defect.defect_qty

    worker = _resolve_event_worker(state, event, order)
    rework_hold_pkr = 0
    if worker is not None:
        # Hold 50% of piece-rate on defective units pending owner review; NEVER dock accrued_wage_pkr
        rework_hold_pkr = round_pkr(defect.defect_qty * worker.piece_rate_pkr * 0.5)
        worker.pending_rework_hold_pkr += rework_hold_pkr

    # Determine replacement material usage (primarily for SCRAP defects)
    target_sku = defect.extra_material_sku
    required_qty = defect.extra_material_qty

    if defect.severity == DefectSeverity.SCRAP.value:
        default_sku, default_per_piece = ORDER_DEFAULT_MATERIAL_MAP.get(
            order.order_code if order else "",
            ("MAT-01", 0.75),
        )
        if not target_sku:
            target_sku = default_sku
        if required_qty <= 0.0:
            required_qty = round(defect.defect_qty * default_per_piece, 2)

    stock = _find_stock(state, target_sku) if target_sku else None
    if stock is None or required_qty <= 0.0:
        return StockDeductionResult(
            order_code=order.order_code if order else event.order_code,
            worker_id=worker.worker_id if worker else None,
            worker_name=worker.name if worker else None,
            rework_hold_pkr=rework_hold_pkr,
        )

    deducted_qty = round(min(stock.current_qty, required_qty), 2)
    stock.current_qty = round(max(0.0, stock.current_qty - required_qty), 2)
    scrap_material_cost_pkr = round_pkr(required_qty * stock.unit_cost_pkr)

    below_threshold = stock.current_qty < stock.reorder_threshold
    shortfall_qty = round(max(0.0, stock.reorder_threshold - stock.current_qty), 2)
    recommended_po_qty = 0.0
    estimated_po_cost_pkr = 0
    if below_threshold:
        # Order enough to comfortably clear reorder threshold + safety buffer
        recommended_po_qty = round(
            max(stock.reorder_threshold * 1.5, shortfall_qty + stock.reorder_threshold),
            2,
        )
        estimated_po_cost_pkr = round_pkr(recommended_po_qty * stock.unit_cost_pkr)

    return StockDeductionResult(
        order_code=order.order_code if order else event.order_code,
        sku=stock.sku,
        material_name=stock.name,
        deducted_qty=deducted_qty,
        remaining_qty=stock.current_qty,
        reorder_threshold=stock.reorder_threshold,
        below_threshold=below_threshold,
        shortfall_qty=shortfall_qty,
        recommended_po_qty=recommended_po_qty,
        scrap_material_cost_pkr=scrap_material_cost_pkr,
        estimated_po_cost_pkr=estimated_po_cost_pkr,
        worker_id=worker.worker_id if worker else None,
        worker_name=worker.name if worker else None,
        rework_hold_pkr=rework_hold_pkr,
    )


def execute_approved_action(
    state: WorkshopStateSnapshot,
    approval: InternalApprovalRecord,
    decision_req: ApprovalDecisionRequest,
) -> ActionExecutionResult:
    """Deterministically execute (or safely reject) an owner HITL approval decision."""
    action_type = (
        approval.action_type.value
        if isinstance(approval.action_type, ApprovalActionType)
        else str(approval.action_type)
    )
    decision = (
        decision_req.decision.value
        if isinstance(decision_req.decision, ApprovalDecision)
        else str(decision_req.decision)
    )

    effective_payload: dict[str, Any] = dict(approval.proposed_payload)
    if (
        decision == ApprovalDecision.EDIT_APPROVE.value
        and decision_req.edited_payload
    ):
        effective_payload.update(decision_req.edited_payload)

    # REJECT: leave operational orders/stock/accrued wages untouched
    if decision == ApprovalDecision.REJECT.value:
        mutated_workers: list[str] = []
        if action_type == ApprovalActionType.WORKER_WAGE_REVIEW.value:
            worker = _find_worker_by_id(state, effective_payload.get("workerId"))
            hold_amount = int(effective_payload.get("holdAmountPkr", 0))
            if worker is not None and hold_amount > 0:
                worker.pending_rework_hold_pkr = max(
                    0, worker.pending_rework_hold_pkr - hold_amount
                )
                mutated_workers.append(worker.worker_id)
        return ActionExecutionResult(
            action_type=action_type,
            decision=decision,
            mutated_worker_ids=tuple(mutated_workers),
            details="Owner rejected proposal; operational workshop state left unchanged.",
        )

    # APPROVE or EDIT_APPROVE
    if action_type == ApprovalActionType.OVERTIME_REASSIGN.value:
        to_code = effective_payload.get("toOrderCode") or approval.order_code
        from_code = effective_payload.get("fromOrderCode")
        worker_id = effective_payload.get("workerId")
        overtime_hours = float(effective_payload.get("overtimeHours", 4))

        to_order = _find_order(state, to_code)
        from_order = _find_order(state, from_code)
        worker = _find_worker_by_id(state, worker_id)

        mutated_orders: list[str] = []
        mutated_workers: list[str] = []

        if to_order is not None:
            if worker_id and worker_id not in to_order.assigned_worker_ids:
                to_order.assigned_worker_ids.append(worker_id)
            recovery_hours = round(overtime_hours * 1.5 + 2.0, 2)
            to_order.estimated_hours_remaining = round(
                max(2.0, to_order.estimated_hours_remaining - recovery_hours),
                2,
            )
            to_order.status = OrderStatus.ON_TRACK
            worker_label = worker.name if worker else (worker_id or "Backup karigar")
            note_suffix = (
                f" [Rescued: {worker_label} reassigned +{overtime_hours:g}h OT]"
            )
            if note_suffix not in to_order.notes:
                to_order.notes = f"{to_order.notes}{note_suffix}".strip()
            mutated_orders.append(to_order.order_code)

        if (
            from_order is not None
            and worker_id
            and worker_id in from_order.assigned_worker_ids
            and len(from_order.assigned_worker_ids) > 1
        ):
            from_order.assigned_worker_ids.remove(worker_id)
            mutated_orders.append(from_order.order_code)

        ot_pay = 0
        if worker is not None:
            ot_pay = round_pkr(overtime_hours * worker.overtime_hourly_pkr)
            worker.accrued_wage_pkr += ot_pay
            mutated_workers.append(worker.worker_id)

        effective_fix_cost = ot_pay if ot_pay > 0 else approval.fix_cost_pkr
        net_saved = max(0, approval.pkr_protected - effective_fix_cost)
        approval.fix_cost_pkr = effective_fix_cost
        approval.net_pkr_saved = net_saved
        state.pkr_saved_today += net_saved

        return ActionExecutionResult(
            action_type=action_type,
            decision=decision,
            mutated_order_codes=tuple(mutated_orders),
            mutated_worker_ids=tuple(mutated_workers),
            pkr_saved_delta=net_saved,
            details=(
                f"Reassigned {worker.name if worker else worker_id} to {to_code} "
                f"for {overtime_hours:g}h OT (PKR {effective_fix_cost:,}); "
                f"order restored to ON_TRACK, PKR {net_saved:,} net saved."
            ),
        )

    if action_type == ApprovalActionType.SUPPLIER_PO.value:
        sku = effective_payload.get("sku")
        order_qty = float(effective_payload.get("orderQty", 0.0))
        stock = _find_stock(state, sku)
        mutated_skus: list[str] = []
        if stock is not None and order_qty > 0.0:
            stock.current_qty = round(stock.current_qty + order_qty, 2)
            mutated_skus.append(stock.sku)
        return ActionExecutionResult(
            action_type=action_type,
            decision=decision,
            mutated_skus=tuple(mutated_skus),
            details=(
                f"Dispatched supplier PO for {order_qty:g} {stock.unit if stock else 'units'} "
                f"of {sku}; stock updated to {stock.current_qty:g}."
                if stock
                else f"Dispatched supplier PO for {sku}."
            ),
        )

    if action_type == ApprovalActionType.BUYER_DELAY_NOTICE.value:
        order_code = effective_payload.get("orderCode") or approval.order_code
        order = _find_order(state, order_code)
        mutated_orders = []
        if order is not None:
            note_msg = decision_req.edited_message or approval.draft_message_en
            order.notes = f"{order.notes} [Buyer Notified: {note_msg[:120]}]".strip()
            if order.status == OrderStatus.DELAYED.value:
                order.status = OrderStatus.AT_RISK
            mutated_orders.append(order.order_code)
        return ActionExecutionResult(
            action_type=action_type,
            decision=decision,
            mutated_order_codes=tuple(mutated_orders),
            details=f"Sent owner-approved proactive buyer update for {order_code}.",
        )

    if action_type == ApprovalActionType.WORKER_WAGE_REVIEW.value:
        worker_id = effective_payload.get("workerId")
        hold_amount = int(effective_payload.get("holdAmountPkr", 0))
        approved_deduction = max(0, int(effective_payload.get("approvedDeductionPkr", 0)))
        worker = _find_worker_by_id(state, worker_id)
        mutated_workers = []
        if worker is not None:
            worker.pending_rework_hold_pkr = max(
                0, worker.pending_rework_hold_pkr - hold_amount
            )
            if approved_deduction > 0:
                actual_deduction = min(worker.accrued_wage_pkr, approved_deduction)
                worker.accrued_wage_pkr -= actual_deduction
            mutated_workers.append(worker.worker_id)
        return ActionExecutionResult(
            action_type=action_type,
            decision=decision,
            mutated_worker_ids=tuple(mutated_workers),
            details=(
                f"Resolved rework wage hold (PKR {hold_amount:,}) for "
                f"{worker.name if worker else worker_id} with owner-approved "
                f"deduction PKR {approved_deduction:,}."
            ),
        )

    return ActionExecutionResult(
        action_type=action_type,
        decision=decision,
        details=f"Completed decision {decision} for {action_type}.",
    )
