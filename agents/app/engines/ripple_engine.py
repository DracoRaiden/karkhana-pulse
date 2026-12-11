"""Pure deterministic Ripple-Effect & Schedule Cascade Engine.

Zero LLM math: every ETA shift, capacity calculation, cutoff-breach check,
and PKR risk calculation runs deterministically from explicit formulas and
an optional `now_utc` timestamp.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP

from contracts.schemas import (
    DefectSeverity,
    FloorEventParsed,
    Order,
    OrderStatus,
    ProductionStage,
    RippleImpact,
    WorkshopStateSnapshot,
)

PKT = timezone(timedelta(hours=5))

# Calibrated hackathon seed anchor: 2026-12-18 10:00:00 +05:00 (18h before ORD-402 deadline)
SEED_ANCHOR_UTC = datetime(2026, 12, 18, 5, 0, 0, tzinfo=timezone.utc)
SEED_WINDOW_START_UTC = datetime(2026, 12, 17, 19, 0, 0, tzinfo=timezone.utc)
SEED_WINDOW_END_UTC = datetime(2026, 12, 23, 0, 0, 0, tzinfo=timezone.utc)

# Baseline deterministic station throughput (pieces per hour per active karigar)
STATION_BASE_PIECES_PER_HOUR: dict[str, float] = {
    ProductionStage.CUTTING.value: 6.0,
    ProductionStage.STITCHING.value: 5.0,
    ProductionStage.QC.value: 10.0,
    ProductionStage.DISPATCH.value: 20.0,
}

MACHINE_DOWN_REPAIR_HOURS = 4.0
SCRAP_RECUT_SETUP_HOURS = 0.5
SINGLE_SHIFT_HOURS = 8.0


def round_pkr(amount: float) -> int:
    """Deterministic half-up integer rounding for PKR values."""
    return int(Decimal(str(amount)).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


@dataclass(frozen=True)
class StationCapacity:
    """Throughput snapshot for a single workshop production stage."""

    station: str
    total_workers: int
    active_workers: int
    base_pieces_per_hour_per_worker: float
    effective_pieces_per_hour: float


def get_station_capacity(
    state: WorkshopStateSnapshot,
    station: ProductionStage | str,
) -> StationCapacity:
    """Compute active karigar capacity and effective pieces/hr for a station."""
    station_val = station.value if isinstance(station, ProductionStage) else str(station)
    station_workers = [w for w in state.workers if w.station == station_val]
    active_workers = sum(1 for w in station_workers if w.is_available)
    base_rate = STATION_BASE_PIECES_PER_HOUR.get(station_val, 5.0)
    return StationCapacity(
        station=station_val,
        total_workers=len(station_workers),
        active_workers=active_workers,
        base_pieces_per_hour_per_worker=base_rate,
        effective_pieces_per_hour=round(active_workers * base_rate, 2),
    )


def _parse_iso_utc(iso_str: str) -> datetime:
    dt = datetime.fromisoformat(iso_str)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=PKT)
    return dt.astimezone(timezone.utc)


def _resolve_reference_now_utc(
    state: WorkshopStateSnapshot,
    primary_order: Order | None,
    now_utc: datetime | None,
) -> datetime:
    """Resolve deterministic reference clock.

    - If `now_utc` is explicitly passed, honor it strictly.
    - Otherwise, if the workshop uses synthetic seed deadlines inside the Dec 18–22, 2026
      calibrated window and wall-clock time is outside that day, anchor to the seed clock
      (`2026-12-18T10:00:00+05:00`) so live demos behave identically on any calendar day.
    """
    if now_utc is not None:
        if now_utc.tzinfo is None:
            return now_utc.replace(tzinfo=timezone.utc)
        return now_utc.astimezone(timezone.utc)

    real_now = datetime.now(timezone.utc)
    if primary_order is not None and state.is_synthetic_data:
        try:
            deadline_dt = _parse_iso_utc(primary_order.deadline_iso)
            in_seed_deadlines = SEED_WINDOW_START_UTC <= deadline_dt <= SEED_WINDOW_END_UTC
            real_in_demo_day = (
                SEED_WINDOW_START_UTC <= real_now <= (SEED_ANCHOR_UTC + timedelta(hours=18))
            )
            if in_seed_deadlines and not real_in_demo_day:
                return SEED_ANCHOR_UTC
        except ValueError:
            pass
    return real_now


def _find_worker(state: WorkshopStateSnapshot, name: str | None) -> str | None:
    if not name or not name.strip():
        return None
    needle = name.strip().lower()
    for worker in state.workers:
        if worker.name.lower() == needle:
            return worker.worker_id
    for worker in state.workers:
        w_lower = worker.name.lower()
        if needle in w_lower or w_lower in needle:
            return worker.worker_id
    return None


def _resolve_primary_order(
    state: WorkshopStateSnapshot,
    event: FloorEventParsed,
) -> Order | None:
    if event.order_code:
        for order in state.orders:
            if order.order_code.upper() == event.order_code.upper():
                return order
        # Explicit order_code was specified but does not exist in this workshop
        return None

    worker_id = _find_worker(state, event.worker_name or event.submitted_by)
    active_orders = [
        o for o in state.orders if o.status != OrderStatus.COMPLETED.value
    ]

    # Prefer active order assigned to the affected worker
    if worker_id:
        assigned = [o for o in active_orders if worker_id in o.assigned_worker_ids]
        if assigned:
            assigned.sort(key=lambda o: _parse_iso_utc(o.deadline_iso))
            return assigned[0]

    # Fall back to earliest-deadline active order at the event's station
    station_val = (
        event.station.value if isinstance(event.station, ProductionStage) else str(event.station)
    )
    at_station = [o for o in active_orders if o.current_stage == station_val]
    if at_station:
        at_station.sort(key=lambda o: _parse_iso_utc(o.deadline_iso))
        return at_station[0]

    return None


def calculate_ripple_impact(
    state: WorkshopStateSnapshot,
    event: FloorEventParsed,
    extra_scrap_cost_pkr: float = 0.0,
    now_utc: datetime | None = None,
) -> RippleImpact:
    """Pure deterministic schedule ripple & cutoff-breach calculator.

    Does not mutate `state`; call `apply_ripple_impact` separately to write
    updated ETAs and statuses onto a mutable snapshot.
    """
    station_val = (
        event.station.value if isinstance(event.station, ProductionStage) else str(event.station)
    )
    primary_order = _resolve_primary_order(state, event)
    scrap_cost_int = max(0, round_pkr(extra_scrap_cost_pkr))

    if primary_order is None:
        return RippleImpact(
            primary_order_code=event.order_code or "UNASSIGNED",
            bottleneck_station=ProductionStage(station_val),
            delay_hours=0.0,
            cutoff_breached=False,
            cascaded_order_codes=[],
            penalty_at_risk_pkr=0,
            scrap_material_cost_pkr=scrap_cost_int,
            total_pkr_at_risk=scrap_cost_int,
            summary="No matching active order found for floor event.",
        )

    capacity = get_station_capacity(state, station_val)
    base_rate = capacity.base_pieces_per_hour_per_worker
    delay_hours = 0.0
    delay_reasons: list[str] = []

    # 1. Machine downtime repair overhead
    if event.machine_down:
        delay_hours += MACHINE_DOWN_REPAIR_HOURS
        delay_reasons.append(f"{MACHINE_DOWN_REPAIR_HOURS:.1f}h machine repair")

    # 2. Worker absence throughput loss at the bottleneck station
    if event.worker_absent:
        absent_worker_id = _find_worker(state, event.worker_name)
        assigned_count = max(1, len(primary_order.assigned_worker_ids))
        absent_worker_obj = next(
            (w for w in state.workers if w.worker_id == absent_worker_id),
            None,
        )
        # Handle cleanly whether caller flipped is_available before or after ripple calc
        if absent_worker_obj is not None and not absent_worker_obj.is_available:
            active_after = max(0, capacity.active_workers)
            active_before = active_after + 1
        else:
            active_before = max(1, capacity.active_workers)
            active_after = max(0, active_before - 1)

        if assigned_count >= 2:
            # Losing 1 worker on a 2-karigar order loses one full shift of station throughput
            absence_delay = round(SINGLE_SHIFT_HOURS * (1.0 / max(1, assigned_count - 1)), 2)
        else:
            # Sole worker absent: full shift delay scaled by station sparsity
            sparsity = active_before / max(1, active_after)
            absence_delay = round(min(12.0, SINGLE_SHIFT_HOURS * min(1.5, sparsity)), 2)

        delay_hours += absence_delay
        worker_label = event.worker_name or "karigar"
        delay_reasons.append(f"{absence_delay:.1f}h capacity drop ({worker_label} absent)")

    # 3. Defect rework / scrap replacement time
    defect = event.defect_assessment
    if defect is not None and defect.defect_qty > 0:
        if defect.severity == DefectSeverity.SCRAP.value:
            scrap_hours = round(
                (defect.defect_qty / base_rate) + SCRAP_RECUT_SETUP_HOURS,
                2,
            )
            delay_hours += scrap_hours
            delay_reasons.append(
                f"{scrap_hours:.1f}h scrap replacement ({defect.defect_qty} pcs)"
            )
        elif defect.severity == DefectSeverity.REWORKABLE.value:
            rework_hours = round(defect.defect_qty / (base_rate * 2.0), 2)
            delay_hours += rework_hours
            delay_reasons.append(
                f"{rework_hours:.1f}h targeted rework ({defect.defect_qty} pcs)"
            )

    delay_hours = round(delay_hours, 2)
    ref_now_utc = _resolve_reference_now_utc(state, primary_order, now_utc)
    deadline_utc = _parse_iso_utc(primary_order.deadline_iso)
    hours_until_deadline = (deadline_utc - ref_now_utc).total_seconds() / 3600.0
    updated_hours_remaining = round(primary_order.estimated_hours_remaining + delay_hours, 2)

    cutoff_breached = delay_hours > 0.0 and (
        ref_now_utc + timedelta(hours=updated_hours_remaining)
    ) > deadline_utc

    breach_margin_hours = round(max(0.0, updated_hours_remaining - hours_until_deadline), 2)

    # Identify peer/downstream active orders sharing the bottleneck station
    cascaded_order_codes: list[str] = []
    if delay_hours > 0.0 and (
        event.machine_down or event.worker_absent or delay_hours >= 4.0
    ):
        for other in state.orders:
            if (
                other.order_code != primary_order.order_code
                and other.status != OrderStatus.COMPLETED.value
                and other.current_stage == station_val
            ):
                cascaded_order_codes.append(other.order_code)

    penalty_at_risk_pkr = primary_order.late_penalty_pkr if cutoff_breached else 0
    total_pkr_at_risk = penalty_at_risk_pkr + scrap_cost_int

    if delay_hours <= 0.0:
        summary = (
            f"{primary_order.order_code} remains ON_TRACK at {station_val} "
            f"with no schedule disruption."
        )
    elif cutoff_breached:
        reasons_txt = " + ".join(delay_reasons)
        summary = (
            f"{primary_order.order_code} deadline breached by {breach_margin_hours:.1f}h "
            f"({delay_hours:.1f}h delay from {reasons_txt}); "
            f"PKR {penalty_at_risk_pkr:,} late penalty + PKR {scrap_cost_int:,} scrap "
            f"= PKR {total_pkr_at_risk:,} at risk."
        )
    else:
        reasons_txt = " + ".join(delay_reasons)
        summary = (
            f"{primary_order.order_code} delayed by {delay_hours:.1f}h at {station_val} "
            f"({reasons_txt}); deadline still holds ({hours_until_deadline:.1f}h window vs "
            f"{updated_hours_remaining:.1f}h remaining), proactive recovery recommended."
        )

    return RippleImpact(
        primary_order_code=primary_order.order_code,
        bottleneck_station=ProductionStage(station_val),
        delay_hours=delay_hours,
        cutoff_breached=cutoff_breached,
        cascaded_order_codes=cascaded_order_codes,
        penalty_at_risk_pkr=penalty_at_risk_pkr,
        scrap_material_cost_pkr=scrap_cost_int,
        total_pkr_at_risk=total_pkr_at_risk,
        summary=summary,
    )


def apply_ripple_impact(
    state: WorkshopStateSnapshot,
    impact: RippleImpact,
) -> list[str]:
    """Apply a computed RippleImpact onto a mutable WorkshopStateSnapshot.

    Returns the list of order codes that were mutated.
    """
    if impact.delay_hours <= 0.0:
        return []

    mutated_codes: list[str] = []
    orders_by_code = {order.order_code: order for order in state.orders}

    primary = orders_by_code.get(impact.primary_order_code)
    if primary is not None:
        primary.estimated_hours_remaining = round(
            primary.estimated_hours_remaining + impact.delay_hours,
            2,
        )
        if impact.cutoff_breached:
            primary.status = OrderStatus.DELAYED
        elif impact.delay_hours >= 2.0 and primary.status == OrderStatus.ON_TRACK.value:
            primary.status = OrderStatus.AT_RISK
        mutated_codes.append(primary.order_code)

    # Apply modest station queue-congestion slip to peer orders sharing the bottleneck
    queue_slip = round(min(2.0, impact.delay_hours * 0.2), 2)
    if queue_slip > 0.0:
        for cascaded_code in impact.cascaded_order_codes:
            peer = orders_by_code.get(cascaded_code)
            if peer is not None:
                peer.estimated_hours_remaining = round(
                    peer.estimated_hours_remaining + queue_slip,
                    2,
                )
                mutated_codes.append(peer.order_code)

    return mutated_codes
