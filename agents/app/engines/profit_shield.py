"""Deterministic Profit Shield & HITL Approval Proposal Generator.

Generates rupee-quantified `InternalApprovalRecord` drafts for every risky
operational action (overtime reassignment, supplier PO, buyer delay notice,
and fair worker wage review) without any LLM math.
"""

from __future__ import annotations

import math
from datetime import datetime, timezone
from uuid import uuid4

from agents.app.engines.wage_stock_engine import StockDeductionResult
from agents.app.services.state_repo import PKT, now_pkt_iso
from contracts.schemas import (
    ApprovalActionType,
    ApprovalStatus,
    AuditEntry,
    FloorEventParsed,
    InternalApprovalRecord,
    MaterialStock,
    Order,
    OrderStatus,
    ProductionStage,
    RippleImpact,
    Worker,
    WorkshopStateSnapshot,
)


def _parse_iso_utc(iso_str: str) -> datetime:
    dt = datetime.fromisoformat(iso_str)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=PKT)
    return dt.astimezone(timezone.utc)


def _find_order(state: WorkshopStateSnapshot, order_code: str | None) -> Order | None:
    if not order_code:
        return None
    needle = order_code.strip().upper()
    for order in state.orders:
        if order.order_code.upper() == needle:
            return order
    return None


def _find_stock(state: WorkshopStateSnapshot, sku: str | None) -> MaterialStock | None:
    if not sku:
        return None
    needle = sku.strip().upper()
    for item in state.stock:
        if item.sku.upper() == needle:
            return item
    return None


def _find_worker_by_id(state: WorkshopStateSnapshot, worker_id: str | None) -> Worker | None:
    if not worker_id:
        return None
    for worker in state.workers:
        if worker.worker_id == worker_id:
            return worker
    return None


def select_optimal_slack_worker(
    state: WorkshopStateSnapshot,
    target_order: Order | None,
    bottleneck_station: str,
) -> tuple[Worker, Order | None] | None:
    """Dynamically pick the best available slack karigar for reassignment.

    Ranks candidates by:
    1. Same production stage match (prefers stitching-to-stitching, etc.)
    2. Donor order has >= 2 workers (so donor order keeps moving)
    3. Latest donor deadline (most schedule slack)
    4. Lowest donor late penalty
    5. Highest karigar skill / piece rate on the slack donor order
    """
    excluded_ids = set(target_order.assigned_worker_ids) if target_order else set()
    target_code = target_order.order_code if target_order else None

    # Map each worker to their current active assigned order (if any)
    worker_to_order: dict[str, Order] = {}
    for order in state.orders:
        if order.status == OrderStatus.COMPLETED.value or order.order_code == target_code:
            continue
        for wid in order.assigned_worker_ids:
            worker_to_order[wid] = order

    candidates: list[tuple[tuple[int, int, float, int, int], Worker, Order | None]] = []
    for worker in state.workers:
        if not worker.is_available or worker.worker_id in excluded_ids:
            continue

        donor_order = worker_to_order.get(worker.worker_id)
        same_station = 1 if worker.station == bottleneck_station else 0

        if donor_order is None:
            # Completely unassigned available worker has maximum slack
            has_spare_headcount = 1
            deadline_ts = float("inf")
            neg_penalty = 0
        else:
            has_spare_headcount = 1 if len(donor_order.assigned_worker_ids) >= 2 else 0
            deadline_ts = _parse_iso_utc(donor_order.deadline_iso).timestamp()
            neg_penalty = -donor_order.late_penalty_pkr

        score = (
            same_station,
            has_spare_headcount,
            deadline_ts,
            neg_penalty,
            worker.piece_rate_pkr,
        )
        candidates.append((score, worker, donor_order))

    if not candidates:
        return None

    candidates.sort(key=lambda item: item[0], reverse=True)
    _, chosen_worker, chosen_donor = candidates[0]
    return chosen_worker, chosen_donor


def _new_approval_id(prefix: str) -> str:
    return f"apr-{prefix}-{uuid4().hex[:8]}"


def generate_recovery_proposals(
    state: WorkshopStateSnapshot,
    event: FloorEventParsed,
    ripple_impact: RippleImpact | None,
    stock_result: StockDeductionResult | None,
    now_iso: str | None = None,
) -> list[InternalApprovalRecord]:
    """Generate rupee-quantified HITL approval drafts for all applicable risky actions."""
    ts = now_iso or now_pkt_iso()
    proposals: list[InternalApprovalRecord] = []

    target_order_code = (
        ripple_impact.primary_order_code
        if ripple_impact and ripple_impact.primary_order_code != "UNASSIGNED"
        else event.order_code
    )
    target_order = _find_order(state, target_order_code)
    image_preview_url = (
        event.defect_assessment.image_preview_url
        if event.defect_assessment is not None
        else None
    )

    station_val = (
        ripple_impact.bottleneck_station.value
        if ripple_impact and isinstance(ripple_impact.bottleneck_station, ProductionStage)
        else (
            str(ripple_impact.bottleneck_station)
            if ripple_impact
            else (
                event.station.value
                if isinstance(event.station, ProductionStage)
                else str(event.station)
            )
        )
    )

    # 1. OVERTIME_REASSIGN when cutoff is breached or delay >= 2.0 hours
    if ripple_impact is not None and (
        ripple_impact.cutoff_breached or ripple_impact.delay_hours >= 2.0
    ):
        selection = select_optimal_slack_worker(state, target_order, station_val)
        if selection is not None:
            worker, donor_order = selection
            overtime_hours = max(2, min(6, math.ceil(ripple_impact.delay_hours / 2.0)))
            fix_cost_pkr = overtime_hours * worker.overtime_hourly_pkr
            pkr_protected = (
                ripple_impact.penalty_at_risk_pkr
                if ripple_impact.penalty_at_risk_pkr > 0
                else (target_order.late_penalty_pkr if target_order else 0)
            )
            net_pkr_saved = max(0, pkr_protected - fix_cost_pkr)
            donor_code = donor_order.order_code if donor_order else None

            from_clause_en = f"from {donor_code} " if donor_code else ""
            from_clause_ur = f"{donor_code} se shift ho kar " if donor_code else ""
            order_label = target_order.order_code if target_order else (target_order_code or "bottleneck order")
            client_label = target_order.client_name if target_order else "priority client"

            proposals.append(
                InternalApprovalRecord(
                    approval_id=_new_approval_id("ot"),
                    action_type=ApprovalActionType.OVERTIME_REASSIGN,
                    status=ApprovalStatus.PENDING,
                    order_code=order_label,
                    title=(
                        f"Reassign {worker.name} ({worker.worker_id}) "
                        f"{from_clause_en}+ {overtime_hours}h Overtime on {order_label}"
                    ),
                    context_summary=(
                        f"Protects PKR {pkr_protected:,} {client_label} late penalty "
                        f"at PKR {fix_cost_pkr:,} overtime cost "
                        f"(net PKR {net_pkr_saved:,} saved)."
                    ),
                    fix_cost_pkr=fix_cost_pkr,
                    pkr_protected=pkr_protected,
                    net_pkr_saved=net_pkr_saved,
                    draft_message_en=(
                        f"{worker.name}, please shift {from_clause_en}to {order_label} "
                        f"immediately with {overtime_hours}h approved overtime "
                        f"(PKR {fix_cost_pkr:,}) to protect the shipment deadline."
                    ),
                    draft_message_roman_urdu=(
                        f"{worker.name} bhai, foran {from_clause_ur}{order_label} par lag jayein, "
                        f"{overtime_hours} ghante overtime (PKR {fix_cost_pkr:,}) approve kar diya gaya hai "
                        f"taake shipment deadline miss na ho."
                    ),
                    proposed_payload={
                        "fromOrderCode": donor_code,
                        "toOrderCode": order_label,
                        "workerId": worker.worker_id,
                        "workerName": worker.name,
                        "overtimeHours": overtime_hours,
                    },
                    image_preview_url=image_preview_url,
                    created_at=ts,
                    audit_trail=[
                        AuditEntry(
                            timestamp=ts,
                            actor="ProfitShieldEngine",
                            action="PROPOSAL_CREATED",
                            details=(
                                f"Selected slack karigar {worker.name} ({worker.worker_id}) "
                                f"to recover {ripple_impact.delay_hours:.1f}h delay on {order_label}."
                            ),
                        )
                    ],
                )
            )

    # 2. SUPPLIER_PO when raw material drops below reorder threshold
    if (
        stock_result is not None
        and stock_result.below_threshold
        and stock_result.sku is not None
    ):
        stock = _find_stock(state, stock_result.sku)
        if stock is not None:
            pkr_protected = target_order.late_penalty_pkr if target_order else 0
            fix_cost_pkr = stock_result.estimated_po_cost_pkr
            net_pkr_saved = max(0, pkr_protected - fix_cost_pkr)

            proposals.append(
                InternalApprovalRecord(
                    approval_id=_new_approval_id("po"),
                    action_type=ApprovalActionType.SUPPLIER_PO,
                    status=ApprovalStatus.PENDING,
                    order_code=target_order.order_code if target_order else target_order_code,
                    title=(
                        f"Send Restock PO: {stock_result.recommended_po_qty:g} {stock.unit} "
                        f"{stock.sku} ({stock.name})"
                    ),
                    context_summary=(
                        f"{stock.sku} fell to {stock.current_qty:g} {stock.unit} "
                        f"(below {stock.reorder_threshold:g} {stock.unit} threshold after "
                        f"{stock_result.deducted_qty:g} {stock.unit} scrap replacement). "
                        f"PO cost PKR {fix_cost_pkr:,} with {stock.supplier_name}."
                    ),
                    fix_cost_pkr=fix_cost_pkr,
                    pkr_protected=pkr_protected,
                    net_pkr_saved=net_pkr_saved,
                    draft_message_en=(
                        f"Hello {stock.supplier_name}, please dispatch an urgent restock of "
                        f"{stock_result.recommended_po_qty:g} {stock.unit} of {stock.name} "
                        f"({stock.sku}) at PKR {stock.unit_cost_pkr:,}/{stock.unit} "
                        f"(total PKR {fix_cost_pkr:,}) to Al-Faisal Workshop today."
                    ),
                    draft_message_roman_urdu=(
                        f"Assalam o Alaikum {stock.supplier_name}, humein aaj urgent "
                        f"{stock_result.recommended_po_qty:g} {stock.unit} {stock.name} ({stock.sku}) "
                        f"chahiye (PKR {fix_cost_pkr:,}). Baraye meherbani foran delivery confirm karein."
                    ),
                    proposed_payload={
                        "sku": stock.sku,
                        "materialName": stock.name,
                        "orderQty": stock_result.recommended_po_qty,
                        "unit": stock.unit,
                        "supplierName": stock.supplier_name,
                        "supplierPhoneSynthetic": stock.supplier_phone_synthetic,
                        "estimatedCostPkr": fix_cost_pkr,
                    },
                    image_preview_url=image_preview_url,
                    created_at=ts,
                    audit_trail=[
                        AuditEntry(
                            timestamp=ts,
                            actor="ProfitShieldEngine",
                            action="PROPOSAL_CREATED",
                            details=(
                                f"{stock.sku} dropped to {stock.current_qty:g} {stock.unit} "
                                f"(< {stock.reorder_threshold:g}); drafted urgent PO."
                            ),
                        )
                    ],
                )
            )

    # 3. BUYER_DELAY_NOTICE as an alternative proactive option when cutoff is breached
    if (
        ripple_impact is not None
        and ripple_impact.cutoff_breached
        and target_order is not None
    ):
        proposals.append(
            InternalApprovalRecord(
                approval_id=_new_approval_id("buyer"),
                action_type=ApprovalActionType.BUYER_DELAY_NOTICE,
                status=ApprovalStatus.PENDING,
                order_code=target_order.order_code,
                title=f"Send Proactive Cutoff Update to {target_order.client_name}",
                context_summary=(
                    f"Alternative to overtime: proactively notify {target_order.client_name} "
                    f"about the {ripple_impact.delay_hours:.1f}h disruption on {target_order.order_code} "
                    f"to negotiate a grace window on PKR {ripple_impact.penalty_at_risk_pkr:,} penalty."
                ),
                fix_cost_pkr=0,
                pkr_protected=ripple_impact.penalty_at_risk_pkr,
                net_pkr_saved=ripple_impact.penalty_at_risk_pkr,
                draft_message_en=(
                    f"Dear {target_order.client_name} team, we identified a stitching machine oil "
                    f"issue affecting {event.defect_assessment.defect_qty if event.defect_assessment else 0} "
                    f"units on {target_order.order_code} ({target_order.product_name}). "
                    f"We are replacing all affected pieces to uphold AQL 1.5 quality and request "
                    f"confirmation on our revised handoff window."
                ),
                draft_message_roman_urdu=(
                    f"Mohtaram {target_order.client_name}, {target_order.order_code} ki stitching line par "
                    f"machine issue ki wajah se defective pieces replace kiye ja rahe hain taake AQL 1.5 quality "
                    f"barkarar rahe. Hum aap ko updated dispatch timing share kar rahe hain."
                ),
                proposed_payload={
                    "orderCode": target_order.order_code,
                    "clientName": target_order.client_name,
                    "delayHours": ripple_impact.delay_hours,
                },
                image_preview_url=image_preview_url,
                created_at=ts,
                audit_trail=[
                    AuditEntry(
                        timestamp=ts,
                        actor="ProfitShieldEngine",
                        action="PROPOSAL_CREATED",
                        details=(
                            f"Cutoff breached on {target_order.order_code}; drafted proactive "
                            f"buyer communication option."
                        ),
                    )
                ],
            )
        )

    # 4. WORKER_WAGE_REVIEW (Fair Worker Guardrail — never auto-dock accrued wages)
    if (
        event.defect_assessment is not None
        and event.defect_assessment.defect_qty > 0
        and stock_result is not None
        and stock_result.worker_id is not None
        and stock_result.rework_hold_pkr > 0
    ):
        worker = _find_worker_by_id(state, stock_result.worker_id)
        if worker is not None:
            order_label = target_order.order_code if target_order else (event.order_code or "N/A")
            defect_qty = event.defect_assessment.defect_qty
            hold_pkr = stock_result.rework_hold_pkr
            machine_note = (
                " Machine fault detected — waiving deduction is recommended."
                if event.machine_down
                else ""
            )

            proposals.append(
                InternalApprovalRecord(
                    approval_id=_new_approval_id("wage"),
                    action_type=ApprovalActionType.WORKER_WAGE_REVIEW,
                    status=ApprovalStatus.PENDING,
                    order_code=order_label,
                    title=(
                        f"Fair Wage Review: {worker.name} — PKR {hold_pkr:,} Rework Hold "
                        f"({defect_qty} pcs)"
                    ),
                    context_summary=(
                        f"Held PKR {hold_pkr:,} separately in pendingReworkHoldPkr for "
                        f"{defect_qty} defective units on {order_label}. {worker.name}'s accrued wage "
                        f"(PKR {worker.accrued_wage_pkr:,}) was NOT auto-deducted.{machine_note}"
                    ),
                    fix_cost_pkr=0,
                    pkr_protected=hold_pkr,
                    net_pkr_saved=hold_pkr,
                    draft_message_en=(
                        f"{worker.name}, {defect_qty} defective units on {order_label} were logged "
                        f"for owner review. Your accrued wages remain protected pending review."
                    ),
                    draft_message_roman_urdu=(
                        f"{worker.name} bhai, {order_label} ke {defect_qty} defective pieces owner review "
                        f"ke liye log hue hain; aap ki kamayi (PKR {worker.accrued_wage_pkr:,}) mehfooz hai."
                    ),
                    proposed_payload={
                        "workerId": worker.worker_id,
                        "workerName": worker.name,
                        "orderCode": order_label,
                        "defectQty": defect_qty,
                        "holdAmountPkr": hold_pkr,
                        "approvedDeductionPkr": 0,
                    },
                    image_preview_url=image_preview_url,
                    created_at=ts,
                    audit_trail=[
                        AuditEntry(
                            timestamp=ts,
                            actor="ProfitShieldEngine",
                            action="PROPOSAL_CREATED",
                            details=(
                                f"Placed PKR {hold_pkr:,} into pendingReworkHoldPkr for "
                                f"{worker.name} ({worker.worker_id}) without auto-docking accrued pay."
                            ),
                        )
                    ],
                )
            )

    return proposals
