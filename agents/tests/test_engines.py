"""Deterministic unit tests for Phase 1 engines (Ripple, Wage/Stock, Profit Shield, HITL)."""

from __future__ import annotations

from datetime import datetime, timezone

import pytest

from agents.app.engines.profit_shield import generate_recovery_proposals
from agents.app.engines.ripple_engine import (
    apply_ripple_impact,
    calculate_ripple_impact,
    get_station_capacity,
)
from agents.app.engines.wage_stock_engine import (
    apply_defect_and_stock_deduction,
    apply_production_progress,
    execute_approved_action,
)
from agents.app.services.fallback_parser import DeterministicLocalParser
from agents.app.services.state_repo import LocalWorkshopStateRepo
from contracts.schemas import (
    ApprovalActionType,
    ApprovalDecision,
    ApprovalDecisionRequest,
    DefectSeverity,
    FloorEventRequest,
    Order,
    OrderStatus,
    ProductionStage,
)

# Fixed deterministic clock matching seed_workshop.json (2026-12-18 10:00:00 +05:00)
HERO_NOW_UTC = datetime(2026, 12, 18, 5, 0, 0, tzinfo=timezone.utc)


def _fresh_state():
    repo = LocalWorkshopStateRepo()
    return repo.get_snapshot()


def test_scenario_1_hero_disruption_ord_402_and_mat_01_calibration() -> None:
    state = _fresh_state()
    parser = DeterministicLocalParser()

    req = FloorEventRequest(
        text="Master Tariq ki machine jam ho gayi, Order 402 ke 15 pieces pe oil stain aa gaya",
        image_s3_key="fixtures/media/oil_stain_polo.jpg",
        station=ProductionStage.STITCHING,
        submitted_by="Master Tariq",
    )
    event = parser.parse_floor_event(req, state)

    assert event.order_code == "ORD-402"
    assert event.machine_down is True
    assert event.worker_name == "Master Tariq"
    assert event.defect_assessment is not None
    assert event.defect_assessment.severity == DefectSeverity.SCRAP.value
    assert event.defect_assessment.defect_qty == 15
    assert event.defect_assessment.extra_material_sku == "MAT-01"
    assert event.defect_assessment.extra_material_qty == pytest.approx(11.25)

    tariq_before = next(w for w in state.workers if w.worker_id == "W-01")
    initial_accrued_wage = tariq_before.accrued_wage_pkr

    # Apply wage & stock engine
    progress_res = apply_production_progress(state, event)
    assert progress_res.credited_qty == 0

    stock_res = apply_defect_and_stock_deduction(state, event)
    mat_01 = next(s for s in state.stock if s.sku == "MAT-01")
    ord_402 = next(o for o in state.orders if o.order_code == "ORD-402")
    tariq_after = next(w for w in state.workers if w.worker_id == "W-01")

    # MAT-01 drops from 26.0m -> 14.75m (< 20.0m reorder threshold)
    assert mat_01.current_qty == pytest.approx(14.75)
    assert stock_res.below_threshold is True
    assert stock_res.shortfall_qty == pytest.approx(5.25)
    assert stock_res.scrap_material_cost_pkr == 7313
    assert ord_402.defect_qty == 15

    # Fair Worker Guardrail (Hackathon Rule 3): NEVER auto-dock accrued_wage_pkr
    assert tariq_after.accrued_wage_pkr == initial_accrued_wage
    assert tariq_after.pending_rework_hold_pkr == 1575
    assert stock_res.rework_hold_pkr == 1575

    # Ripple-effect engine (explicit now_utc for zero wall-clock flakiness)
    ripple = calculate_ripple_impact(
        state,
        event,
        extra_scrap_cost_pkr=float(stock_res.scrap_material_cost_pkr),
        now_utc=HERO_NOW_UTC,
    )
    assert ripple.primary_order_code == "ORD-402"
    assert ripple.bottleneck_station == ProductionStage.STITCHING.value
    assert ripple.delay_hours >= 6.0
    assert ripple.delay_hours == pytest.approx(7.5)
    assert ripple.cutoff_breached is True
    assert ripple.penalty_at_risk_pkr == 45000
    assert ripple.scrap_material_cost_pkr == 7313
    assert ripple.total_pkr_at_risk == 52313
    assert "45,000" in ripple.summary
    assert "ORD-401" in ripple.cascaded_order_codes
    assert "ORD-405" in ripple.cascaded_order_codes

    apply_ripple_impact(state, ripple)
    assert ord_402.status == OrderStatus.DELAYED.value
    assert ord_402.estimated_hours_remaining == pytest.approx(19.5)

    # Profit Shield proposals
    proposals = generate_recovery_proposals(state, event, ripple, stock_res)
    by_type = {p.action_type: p for p in proposals}

    assert ApprovalActionType.OVERTIME_REASSIGN.value in by_type
    assert ApprovalActionType.SUPPLIER_PO.value in by_type
    assert ApprovalActionType.BUYER_DELAY_NOTICE.value in by_type
    assert ApprovalActionType.WORKER_WAGE_REVIEW.value in by_type

    ot_card = by_type[ApprovalActionType.OVERTIME_REASSIGN.value]
    assert ot_card.proposed_payload["fromOrderCode"] == "ORD-405"
    assert ot_card.proposed_payload["toOrderCode"] == "ORD-402"
    assert ot_card.proposed_payload["workerId"] == "W-04"
    assert ot_card.proposed_payload["overtimeHours"] == 4
    assert ot_card.fix_cost_pkr == 1680
    assert ot_card.pkr_protected == 45000
    assert ot_card.net_pkr_saved == 43320
    assert ot_card.net_pkr_saved > 40000
    assert ot_card.audit_trail[0].actor == "ProfitShieldEngine"
    assert ot_card.audit_trail[0].action == "PROPOSAL_CREATED"

    po_card = by_type[ApprovalActionType.SUPPLIER_PO.value]
    assert po_card.proposed_payload["sku"] == "MAT-01"
    assert po_card.proposed_payload["orderQty"] == pytest.approx(30.0)
    assert po_card.fix_cost_pkr == 19500

    wage_card = by_type[ApprovalActionType.WORKER_WAGE_REVIEW.value]
    assert wage_card.proposed_payload["workerId"] == "W-01"
    assert wage_card.proposed_payload["holdAmountPkr"] == 1575
    assert wage_card.proposed_payload["approvedDeductionPkr"] == 0


def test_scenario_2_piece_rate_credit_bilal_ord_401() -> None:
    state = _fresh_state()
    parser = DeterministicLocalParser()

    bilal_before = next(w for w in state.workers if w.worker_id == "W-02")
    ord_401_before = next(o for o in state.orders if o.order_code == "ORD-401")
    initial_wage = bilal_before.accrued_wage_pkr
    initial_pieces = bilal_before.pieces_completed_today
    assert ord_401_before.completed_qty == 120

    req = FloorEventRequest(
        text="Order 401 ke 40 hoodies ki stitching Bilal ne complete kar di, QC bhej rahe hain",
        station=ProductionStage.STITCHING,
        submitted_by="Bilal",
    )
    event = parser.parse_floor_event(req, state)
    assert event.order_code == "ORD-401"
    assert event.good_qty == 40
    assert event.stage_to == ProductionStage.QC.value
    assert event.defect_assessment is None

    progress_res = apply_production_progress(state, event)
    stock_res = apply_defect_and_stock_deduction(state, event)
    ripple = calculate_ripple_impact(state, event, now_utc=HERO_NOW_UTC)
    proposals = generate_recovery_proposals(state, event, ripple, stock_res)

    bilal_after = next(w for w in state.workers if w.worker_id == "W-02")
    ord_401_after = next(o for o in state.orders if o.order_code == "ORD-401")

    assert progress_res.credited_qty == 40
    assert progress_res.wage_delta_pkr == 40 * bilal_before.piece_rate_pkr
    assert progress_res.wage_delta_pkr == 8800
    assert ord_401_after.completed_qty == 160
    assert ord_401_after.current_stage == ProductionStage.QC.value
    assert bilal_after.pieces_completed_today == initial_pieces + 40
    assert bilal_after.accrued_wage_pkr == initial_wage + 8800
    assert ripple.delay_hours == pytest.approx(0.0)
    assert proposals == []


def test_scenario_3_worker_absence_kamran_cutting_bottleneck() -> None:
    state = _fresh_state()
    parser = DeterministicLocalParser()

    cap_before = get_station_capacity(state, ProductionStage.CUTTING)
    assert cap_before.active_workers == 2
    assert cap_before.effective_pieces_per_hour == pytest.approx(12.0)

    # Add a second CUTTING order to verify peer cascade detection at CUTTING
    state.orders.append(
        Order(
            order_id="order-407",
            order_code="ORD-407",
            client_name="Test Peer Buyer (Synthetic)",
            product_name="Fleece Track Pants",
            total_qty=60,
            completed_qty=10,
            defect_qty=0,
            current_stage=ProductionStage.CUTTING,
            status=OrderStatus.ON_TRACK,
            deadline_iso="2026-12-21T12:00:00+05:00",
            late_penalty_pkr=10000,
            unit_price_pkr=1200,
            assigned_worker_ids=["W-06"],
            estimated_hours_remaining=8.0,
        )
    )

    req = FloorEventRequest(
        text="Kamran ko tez bukhar hai aaj shift pe nahi aaya, cutting line slow ho gayi hai",
        station=ProductionStage.CUTTING,
        submitted_by="Farhan",
    )
    event = parser.parse_floor_event(req, state)
    assert event.worker_name == "Kamran"
    assert event.worker_absent is True
    assert event.order_code == "ORD-403"

    progress_res = apply_production_progress(state, event)
    assert progress_res.worker_marked_absent is True

    kamran = next(w for w in state.workers if w.worker_id == "W-03")
    assert kamran.is_available is False

    cap_after = get_station_capacity(state, ProductionStage.CUTTING)
    assert cap_after.active_workers == 1
    assert cap_after.effective_pieces_per_hour == pytest.approx(6.0)

    ripple = calculate_ripple_impact(state, event, now_utc=HERO_NOW_UTC)
    assert ripple.primary_order_code == "ORD-403"
    assert ripple.bottleneck_station == ProductionStage.CUTTING.value
    assert ripple.delay_hours == pytest.approx(8.0)
    assert "ORD-407" in ripple.cascaded_order_codes

    apply_ripple_impact(state, ripple)
    ord_403 = next(o for o in state.orders if o.order_code == "ORD-403")
    assert ord_403.status == OrderStatus.AT_RISK.value

    proposals = generate_recovery_proposals(state, event, ripple, None)
    action_types = [p.action_type for p in proposals]
    assert ApprovalActionType.OVERTIME_REASSIGN.value in action_types


def test_approval_execution_approve_edit_approve_and_reject() -> None:
    state = _fresh_state()
    parser = DeterministicLocalParser()

    req = FloorEventRequest(
        text="Master Tariq ki machine jam ho gayi, Order 402 ke 15 pieces pe oil stain aa gaya",
        station=ProductionStage.STITCHING,
        submitted_by="Master Tariq",
    )
    event = parser.parse_floor_event(req, state)
    stock_res = apply_defect_and_stock_deduction(state, event)
    ripple = calculate_ripple_impact(
        state,
        event,
        extra_scrap_cost_pkr=float(stock_res.scrap_material_cost_pkr),
        now_utc=HERO_NOW_UTC,
    )
    apply_ripple_impact(state, ripple)
    proposals = generate_recovery_proposals(state, event, ripple, stock_res)
    by_type = {p.action_type: p for p in proposals}

    # 1. REJECT on OVERTIME_REASSIGN leaves operational state untouched
    state_for_reject = state.model_copy(deep=True)
    ot_reject = by_type[ApprovalActionType.OVERTIME_REASSIGN.value].model_copy(deep=True)
    reject_res = execute_approved_action(
        state_for_reject,
        ot_reject,
        ApprovalDecisionRequest(decision=ApprovalDecision.REJECT, owner_note="Will wait"),
    )
    assert reject_res.pkr_saved_delta == 0
    assert state_for_reject.pkr_saved_today == state.pkr_saved_today
    ord_402_rej = next(o for o in state_for_reject.orders if o.order_code == "ORD-402")
    assert ord_402_rej.status == OrderStatus.DELAYED.value

    # 2. APPROVE on OVERTIME_REASSIGN restores ORD-402 to ON_TRACK & increments pkr_saved_today
    state_for_approve = state.model_copy(deep=True)
    ot_approve = by_type[ApprovalActionType.OVERTIME_REASSIGN.value].model_copy(deep=True)
    sajid_before = next(w for w in state_for_approve.workers if w.worker_id == "W-04")
    sajid_wage_before = sajid_before.accrued_wage_pkr
    saved_before = state_for_approve.pkr_saved_today

    approve_res = execute_approved_action(
        state_for_approve,
        ot_approve,
        ApprovalDecisionRequest(decision=ApprovalDecision.APPROVE),
    )
    ord_402_ok = next(o for o in state_for_approve.orders if o.order_code == "ORD-402")
    sajid_after = next(w for w in state_for_approve.workers if w.worker_id == "W-04")

    assert ord_402_ok.status == OrderStatus.ON_TRACK.value
    assert "W-04" in ord_402_ok.assigned_worker_ids
    assert sajid_after.accrued_wage_pkr == sajid_wage_before + 1680
    assert approve_res.pkr_saved_delta == 43320
    assert state_for_approve.pkr_saved_today == saved_before + 43320

    # 3. EDIT_APPROVE with custom overtimeHours=3 recalculates OT pay & net savings
    state_for_edit = state.model_copy(deep=True)
    ot_edit = by_type[ApprovalActionType.OVERTIME_REASSIGN.value].model_copy(deep=True)
    edit_res = execute_approved_action(
        state_for_edit,
        ot_edit,
        ApprovalDecisionRequest(
            decision=ApprovalDecision.EDIT_APPROVE,
            edited_payload={"overtimeHours": 3},
            owner_note="3h OT sufficient with spare Juki",
        ),
    )
    assert edit_res.pkr_saved_delta == 45000 - (3 * 420)
    assert ot_edit.fix_cost_pkr == 1260

    # 4. APPROVE on SUPPLIER_PO replenishes MAT-01 above threshold
    po_card = by_type[ApprovalActionType.SUPPLIER_PO.value].model_copy(deep=True)
    execute_approved_action(
        state_for_approve,
        po_card,
        ApprovalDecisionRequest(decision=ApprovalDecision.APPROVE),
    )
    mat_01 = next(s for s in state_for_approve.stock if s.sku == "MAT-01")
    assert mat_01.current_qty == pytest.approx(44.75)

    # 5. APPROVE on WORKER_WAGE_REVIEW clears pending_rework_hold_pkr without docking wage
    wage_card = by_type[ApprovalActionType.WORKER_WAGE_REVIEW.value].model_copy(deep=True)
    tariq_before_review = next(w for w in state_for_approve.workers if w.worker_id == "W-01")
    accrued_before_review = tariq_before_review.accrued_wage_pkr
    execute_approved_action(
        state_for_approve,
        wage_card,
        ApprovalDecisionRequest(decision=ApprovalDecision.APPROVE),
    )
    tariq_after_review = next(w for w in state_for_approve.workers if w.worker_id == "W-01")
    assert tariq_after_review.pending_rework_hold_pkr == 0
    assert tariq_after_review.accrued_wage_pkr == accrued_before_review
