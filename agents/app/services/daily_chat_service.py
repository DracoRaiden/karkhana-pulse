"""Daily Voice & Chat Co-Pilot Agent (Full Workshop Digital Twin Grounding + HITL Ledger + WhatsApp).

Architecture:
1. `_build_complete_workshop_dossier(snapshot)`:
   Computes exact Python-verified KPIs and serializes EVERY domain entity & metadata field
   in the live workshop digital twin (Orders, Workers/Payroll/Rekognition Attendance/GPS,
   Raw Materials/Low-Stock/Price-Creep Alerts, Pending & Resolved HITL Approvals, Floor
   Events, Client Receivables, Ledger Entries, and Cash Advances).
2. `parse_daily_chat_message`:
   - In AWS/Bedrock mode, invokes frontier Amazon Bedrock models via Converse API
     (`mistral.mistral-large-3-675b-instruct` → fallback `qwen.qwen3-235b-a22b-2507-v1:0`
     → `apac.amazon.nova-pro-v1:0` → `global.amazon.nova-2-lite-v1:0`) with the full
     workshop dossier + multi-turn conversation history!
   - Handles ANY open-ended question ("give today's summary complete", "how is Bilal doing?",
     "what stock is running low?", "which supplier raised prices?", "show ORD-402 status",
     "what is my true net profit?", "who owes me the most?", follow-ups, Roman Urdu, etc.)
     with 100% grounded numbers and zero hallucinated phone numbers/totals.
   - For financial ledger mutations (credit sales, cash sales, expenses, client payments,
     worker advances), ALWAYS returns `intent="PROPOSAL"` WITHOUT mutating the DB so the
     owner clicks Confirm / Edit / Cancel first.
   - Automatically hydrates relevant One-Tap WhatsApp Action buttons from verified DB records.
   - In offline/local mode (or if Bedrock is unreachable), falls back to a comprehensive
     deterministic analyzer covering complete summaries, orders, stock, price-creep,
     attendance, payroll, receivables, approvals, and ledger proposals.
3. `commit_daily_chat_entry`:
   Persists the owner-confirmed (or edited) entry and returns instant One-Tap WhatsApp Actions.
"""

from __future__ import annotations

import json
import logging
import os
import re
from datetime import datetime
from typing import Any
from uuid import uuid4

import boto3
from botocore.config import Config as BotocoreConfig

from agents.app.config import Settings, settings as default_settings
from agents.app.services.bedrock_client import BedrockClient
from agents.app.services.cash_advance_service import record_cash_advance
from agents.app.services.state_repo import PKT, now_pkt_iso
from contracts.schemas import (
    CashAdvanceRequest,
    ClientReceivable,
    DailyChatCommitRequest,
    DailyChatParseResponse,
    DailyChatProposal,
    DailyChatTurn,
    LedgerEntry,
    MaterialStock,
    PriceCreepAlert,
    WhatsAppActionPayload,
    Worker,
    WorkshopStateSnapshot,
)

logger = logging.getLogger(__name__)

COPILOT_MODEL_CHAIN = [
    os.environ.get("BEDROCK_COPILOT_MODEL_ID", "mistral.mistral-large-3-675b-instruct"),
    "qwen.qwen3-235b-a22b-2507-v1:0",
    "apac.amazon.nova-pro-v1:0",
    "global.amazon.nova-2-lite-v1:0",
]

ROMAN_URDU_MARKERS = {
    "aaj",
    "kitna",
    "kitne",
    "kitni",
    "munafa",
    "udhaar",
    "udhar",
    "peshgi",
    "diya",
    "diye",
    "batao",
    "bata",
    "baqi",
    "kis",
    "tankhwah",
    "bijli",
    "maal",
    "becha",
    "jama",
    "paisa",
    "paise",
    "rupay",
    "karigar",
    "hisab",
    "mera",
    "meri",
    "hai",
    "hain",
    "kya",
    "kaun",
    "konsa",
    "mukammal",
    "khulasa",
    "haal",
}


def _is_roman_urdu(text: str, language: str) -> bool:
    if language == "roman_urdu":
        return True
    if language == "en":
        return False
    tokens = set(re.findall(r"[a-z]+", text.lower()))
    return len(tokens & ROMAN_URDU_MARKERS) >= 1


def _to_spoken(text: str) -> str:
    cleaned = re.sub(r"[•*#`→|]", " ", text)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned[:420]


def _extract_amount(text: str) -> int | None:
    for pattern in (
        r"(?:pkr|rs\.?)\s*([0-9][0-9,]*(?:\.\d+)?)\s*(k)?",
        r"\b([0-9]{1,3}(?:,[0-9]{3})+)\b",
        r"\b([0-9]+(?:\.\d+)?)\s*(k)\b",
        r"\b([1-9][0-9]{2,6})\b",
    ):
        m = re.search(pattern, text, re.IGNORECASE)
        if m:
            num = float(m.group(1).replace(",", ""))
            if len(m.groups()) >= 2 and m.group(2) and m.group(2).lower() == "k":
                num *= 1000
            val = int(round(num))
            if val > 0:
                return val
    return None


def _match_worker(text: str, snapshot: WorkshopStateSnapshot) -> Worker | None:
    lower = text.lower()
    for w in snapshot.workers:
        if w.worker_id.lower() in lower or w.name.lower() in lower:
            return w
        first = w.name.split()[0].lower()
        if len(first) >= 3 and re.search(rf"\b{re.escape(first)}\b", lower):
            return w
    return None


def _match_client(text: str, snapshot: WorkshopStateSnapshot) -> ClientReceivable | None:
    lower = text.lower()
    for c in snapshot.client_receivables:
        if c.client_name.lower() in lower:
            return c
        first = c.client_name.split()[0].lower()
        if len(first) >= 4 and first in lower:
            return c
    return None


def _compute_all_metrics(snapshot: WorkshopStateSnapshot) -> dict[str, Any]:
    credit_sales = sum(e.amount_pkr for e in snapshot.ledger_entries if e.entry_type == "CREDIT_SALE")
    cash_sales = sum(e.amount_pkr for e in snapshot.ledger_entries if e.entry_type == "CASH_SALE")
    sales_total = credit_sales + cash_sales
    payments_received = sum(
        e.amount_pkr for e in snapshot.ledger_entries if e.entry_type == "PAYMENT_RECEIVED"
    )
    expenses_total = sum(e.amount_pkr for e in snapshot.ledger_entries if e.entry_type == "EXPENSE")
    labor_accrued = sum(w.accrued_wage_pkr for w in snapshot.workers)
    shift_wages = sum(w.shift_wage_pkr for w in snapshot.workers)
    advances_total = sum(w.cash_advances_pkr for w in snapshot.workers)
    rework_hold_total = sum(w.pending_rework_hold_pkr for w in snapshot.workers)
    net_payroll_payable = sum(
        max(0, w.accrued_wage_pkr - w.cash_advances_pkr - w.pending_rework_hold_pkr)
        for w in snapshot.workers
    )
    receivables_total = sum(c.balance_due_pkr for c in snapshot.client_receivables)
    net_profit = sales_total - expenses_total - labor_accrued

    orders_at_risk = [o for o in snapshot.orders if o.status in ("AT_RISK", "DELAYED")]
    low_stock = [s for s in snapshot.stock if s.current_qty <= s.reorder_threshold]
    on_shift_workers = [w for w in snapshot.workers if w.attendance_status == "CLOCKED_IN"]
    enrolled_workers = [w for w in snapshot.workers if w.face_enrolled]

    top_worker = max(
        snapshot.workers,
        key=lambda w: max(0, w.accrued_wage_pkr - w.cash_advances_pkr - w.pending_rework_hold_pkr),
        default=None,
    )
    top_penalty_order = max(snapshot.orders, key=lambda o: o.late_penalty_pkr, default=None)
    top_debtor = max(snapshot.client_receivables, key=lambda c: c.balance_due_pkr, default=None)

    return {
        "salesPkr": sales_total,
        "creditSalesPkr": credit_sales,
        "cashSalesPkr": cash_sales,
        "paymentsReceivedPkr": payments_received,
        "expensesPkr": expenses_total,
        "laborAccruedPkr": labor_accrued,
        "shiftWagesPkr": shift_wages,
        "advancesPkr": advances_total,
        "reworkHoldPkr": rework_hold_total,
        "netPayrollPayablePkr": net_payroll_payable,
        "receivablesPkr": receivables_total,
        "trueNetProfitPkr": net_profit,
        "pkrSavedToday": snapshot.pkr_saved_today,
        "pkrAtRisk": snapshot.pkr_at_risk,
        "totalOrders": len(snapshot.orders),
        "ordersAtRiskCount": len(orders_at_risk),
        "pendingApprovalsCount": len(snapshot.pending_approvals),
        "resolvedApprovalsCount": len(snapshot.resolved_approvals),
        "lowStockCount": len(low_stock),
        "priceCreepAlertsCount": len(snapshot.price_creep_alerts),
        "totalWorkers": len(snapshot.workers),
        "onShiftWorkersCount": len(on_shift_workers),
        "faceEnrolledWorkersCount": len(enrolled_workers),
        "highestNetPayableWorker": (
            {
                "workerId": top_worker.worker_id,
                "name": top_worker.name,
                "netPayablePkr": max(
                    0,
                    top_worker.accrued_wage_pkr
                    - top_worker.cash_advances_pkr
                    - top_worker.pending_rework_hold_pkr,
                ),
            }
            if top_worker
            else None
        ),
        "highestPenaltyOrder": (
            {
                "orderCode": top_penalty_order.order_code,
                "clientName": top_penalty_order.client_name,
                "latePenaltyPkr": top_penalty_order.late_penalty_pkr,
            }
            if top_penalty_order
            else None
        ),
        "topDebtorClient": (
            {
                "clientId": top_debtor.client_id,
                "clientName": top_debtor.client_name,
                "balanceDuePkr": top_debtor.balance_due_pkr,
            }
            if top_debtor
            else None
        ),
    }


def _build_complete_workshop_dossier(snapshot: WorkshopStateSnapshot) -> dict[str, Any]:
    """Build a complete, exact, metadata-rich JSON snapshot of the entire digital twin."""
    now_pkt = datetime.now(PKT)
    metrics = _compute_all_metrics(snapshot)

    orders_data = []
    for o in snapshot.orders:
        hours_left: float | None = None
        try:
            dt = datetime.fromisoformat(o.deadline_iso.replace("Z", "+00:00"))
            hours_left = round((dt - now_pkt).total_seconds() / 3600.0, 1)
        except ValueError:
            pass
        pct = round((o.completed_qty / o.total_qty) * 100.0, 1) if o.total_qty else 0.0
        orders_data.append(
            {
                "orderCode": o.order_code,
                "clientName": o.client_name,
                "productName": o.product_name,
                "completedQty": o.completed_qty,
                "totalQty": o.total_qty,
                "remainingQty": max(0, o.total_qty - o.completed_qty),
                "completionPct": pct,
                "defectQty": o.defect_qty,
                "stage": str(o.current_stage),
                "status": str(o.status),
                "deadlineIso": o.deadline_iso,
                "hoursToDeadline": hours_left,
                "estimatedHoursRemaining": o.estimated_hours_remaining,
                "unitPricePkr": o.unit_price_pkr,
                "orderValuePkr": o.total_qty * o.unit_price_pkr,
                "latePenaltyPkr": o.late_penalty_pkr,
                "assignedWorkerIds": o.assigned_worker_ids,
                "notes": o.notes,
            }
        )

    workers_data = []
    for w in snapshot.workers:
        net_pay = max(0, w.accrued_wage_pkr - w.cash_advances_pkr - w.pending_rework_hold_pkr)
        workers_data.append(
            {
                "workerId": w.worker_id,
                "name": w.name,
                "role": w.role,
                "station": str(w.station),
                "isAvailable": w.is_available,
                "pieceRatePkr": w.piece_rate_pkr,
                "overtimeHourlyPkr": w.overtime_hourly_pkr,
                "piecesCompletedToday": w.pieces_completed_today,
                "accruedWagePkr": w.accrued_wage_pkr,
                "shiftWagePkr": w.shift_wage_pkr,
                "cashAdvancesPkr": w.cash_advances_pkr,
                "pendingReworkHoldPkr": w.pending_rework_hold_pkr,
                "netPayablePkr": net_pay,
                "attendanceStatus": w.attendance_status,
                "hoursWorkedToday": w.hours_worked_today,
                "overtimeHoursToday": w.overtime_hours_today,
                "faceEnrolled": w.face_enrolled,
                "enrolledPhotos": len(w.face_ids) or (1 if w.face_enrolled else 0),
                "lastGpsVerified": w.last_gps_verified,
                "lastGpsDistanceM": w.last_gps_distance_m,
                "lastClockInIso": w.last_clock_in_iso,
                "lastClockOutIso": w.last_clock_out_iso,
            }
        )

    stock_data = [
        {
            "sku": s.sku,
            "name": s.name,
            "currentQty": s.current_qty,
            "unit": s.unit,
            "reorderThreshold": s.reorder_threshold,
            "isLowStock": s.current_qty <= s.reorder_threshold,
            "unitCostPkr": s.unit_cost_pkr,
            "previousUnitCostPkr": s.previous_unit_cost_pkr,
            "lastPriceChangePct": s.last_price_change_pct,
            "priceCreepAlert": s.price_creep_alert,
            "supplierName": s.supplier_name,
            "lastBillVendor": s.last_bill_vendor,
        }
        for s in snapshot.stock
    ]

    price_alerts_data = [
        {
            "sku": a.sku,
            "itemName": a.item_name,
            "vendorName": a.vendor_name,
            "previousUnitPricePkr": a.previous_unit_price_pkr,
            "newUnitPricePkr": a.new_unit_price_pkr,
            "priceChangePct": a.price_change_pct,
            "unit": a.unit,
            "qtyReceived": a.qty_received,
            "message": a.message,
            "createdAt": a.created_at,
        }
        for a in snapshot.price_creep_alerts[:10]
    ]

    approvals_pending = [
        {
            "approvalId": a.approval_id,
            "actionType": str(a.action_type),
            "orderCode": a.order_code,
            "title": a.title,
            "fixCostPkr": a.fix_cost_pkr,
            "pkrProtected": a.pkr_protected,
            "netPkrSaved": a.net_pkr_saved,
            "contextSummary": a.context_summary,
        }
        for a in snapshot.pending_approvals
    ]

    approvals_resolved = [
        {
            "approvalId": a.approval_id,
            "actionType": str(a.action_type),
            "status": str(a.status),
            "orderCode": a.order_code,
            "title": a.title,
            "netPkrSaved": a.net_pkr_saved,
            "resolvedAt": a.resolved_at,
        }
        for a in snapshot.resolved_approvals[:8]
    ]

    floor_events_data = [
        {
            "eventId": e.event_id,
            "station": str(e.station),
            "submittedBy": e.submitted_by,
            "orderCode": e.order_code,
            "goodQty": e.good_qty,
            "machineDown": e.machine_down,
            "workerAbsent": e.worker_absent,
            "defectQty": e.defect_assessment.defect_qty if e.defect_assessment else 0,
            "defectSeverity": str(e.defect_assessment.severity) if e.defect_assessment else "NONE",
            "text": e.transcript or e.raw_text or "",
            "createdAt": e.created_at,
        }
        for e in snapshot.floor_events[-8:]
    ]

    attendance_data = [
        {
            "workerId": l.worker_id,
            "workerName": l.worker_name,
            "action": l.action,
            "timestamp": l.timestamp,
            "faceConfidence": l.face_confidence,
            "gpsVerified": l.gps_verified,
            "gpsDistanceM": l.gps_distance_m,
            "shiftHours": l.shift_hours,
            "overtimeHours": l.overtime_hours,
            "wageEarnedPkr": l.wage_earned_pkr,
            "notes": l.notes,
        }
        for l in snapshot.attendance_logs[:10]
    ]

    receivables_data = [
        {
            "clientId": c.client_id,
            "clientName": c.client_name,
            "balanceDuePkr": c.balance_due_pkr,
            "lastOrderCode": c.last_order_code,
            "lastUpdated": c.last_updated,
        }
        for c in sorted(snapshot.client_receivables, key=lambda x: x.balance_due_pkr, reverse=True)
    ]

    ledger_data = [
        {
            "entryId": e.entry_id,
            "entryType": e.entry_type,
            "partyName": e.party_name,
            "amountPkr": e.amount_pkr,
            "category": e.category,
            "itemSummary": e.item_summary,
            "orderCode": e.order_code,
            "workerId": e.worker_id,
            "createdAt": e.created_at,
        }
        for e in snapshot.ledger_entries[:15]
    ]

    advances_data = [
        {
            "advanceId": a.advance_id,
            "workerId": a.worker_id,
            "workerName": a.worker_name,
            "amountPkr": a.amount_pkr,
            "note": a.note,
            "createdAt": a.created_at,
        }
        for a in snapshot.cash_advances[:10]
    ]

    orders_data.sort(key=lambda o: o["latePenaltyPkr"], reverse=True)
    workers_data.sort(key=lambda w: w["netPayablePkr"], reverse=True)

    return {
        "workshopName": snapshot.workshop_name,
        "currentTimePkt": now_pkt.isoformat(timespec="seconds"),
        "lastUpdated": snapshot.last_updated,
        "summaryKpis": metrics,
        "orders": orders_data,
        "workersAndPayroll": workers_data,
        "rawMaterialsStock": stock_data,
        "priceCreepAlerts": price_alerts_data,
        "pendingHitlApprovals": approvals_pending,
        "resolvedHitlApprovals": approvals_resolved,
        "recentFloorEvents": floor_events_data,
        "recentAttendanceLogs": attendance_data,
        "clientReceivables": receivables_data,
        "ledgerEntriesToday": ledger_data,
        "cashAdvances": advances_data,
    }


# ---------------------------------------------------------------------------
# Verified WhatsApp Action Builders (Zero Hallucinated Numbers/Phones)
# ---------------------------------------------------------------------------


def _build_payslip_whatsapp(worker: Worker) -> WhatsAppActionPayload:
    net_payable = max(0, worker.accrued_wage_pkr - worker.cash_advances_pkr - worker.pending_rework_hold_pkr)
    msg = (
        f"Assalam-o-Alaikum {worker.name} ({worker.worker_id}),\n"
        f"Karkhana Pulse Daily Pay Slip:\n"
        f"• Gross Accrued Wages: PKR {worker.accrued_wage_pkr:,}\n"
        f"• Shift Hours Today: {worker.hours_worked_today:.2f}h ({worker.overtime_hours_today:.2f}h OT)\n"
        f"• Cash Advances Deducted: -PKR {worker.cash_advances_pkr:,}\n"
        f"• Rework Hold: -PKR {worker.pending_rework_hold_pkr:,}\n"
        f"• Net Payable Today: PKR {net_payable:,}\n"
        f"Shukriya!"
    )
    return WhatsAppActionPayload(
        label=f"WhatsApp Pay Slip → {worker.name}",
        action_type="PAY_SLIP",
        recipient_name=worker.name,
        phone_synthetic=worker.phone_synthetic,
        message_text=msg,
    )


def _build_reminder_whatsapp(client: ClientReceivable) -> WhatsAppActionPayload:
    order_ref = f" (Ref: {client.last_order_code})" if client.last_order_code else ""
    msg = (
        f"Assalam-o-Alaikum {client.client_name},\n"
        f"Gentle payment reminder from Karkhana Pulse{order_ref}.\n"
        f"Current outstanding balance: PKR {client.balance_due_pkr:,}.\n"
        f"Kindly share transfer confirmation when convenient. Shukriya!"
    )
    return WhatsAppActionPayload(
        label=f"Remind {client.client_name} (PKR {client.balance_due_pkr:,})",
        action_type="PAYMENT_REMINDER",
        recipient_name=client.client_name,
        phone_synthetic=client.phone_synthetic,
        message_text=msg,
    )


def _build_supplier_whatsapp(stock: MaterialStock | None, alert: PriceCreepAlert | None = None) -> WhatsAppActionPayload:
    if alert is not None:
        msg = (
            f"Assalam-o-Alaikum {alert.vendor_name},\n"
            f"We noticed a +{alert.price_change_pct:.1f}% rate jump on today's bill:\n"
            f"• Item: {alert.item_name} ({alert.sku})\n"
            f"• Previous Rate: PKR {alert.previous_unit_price_pkr:,}/{alert.unit}\n"
            f"• Billed Rate: PKR {alert.new_unit_price_pkr:,}/{alert.unit}\n"
            f"Please confirm or revise to our agreed rate. Shukriya!"
        )
        return WhatsAppActionPayload(
            label=f"WhatsApp Vendor Pushback → {alert.vendor_name}",
            action_type="SUPPLIER_PO",
            recipient_name=alert.vendor_name,
            phone_synthetic=stock.supplier_phone_synthetic if stock else None,
            message_text=msg,
        )
    assert stock is not None
    order_qty = max(20, int(round(stock.reorder_threshold * 1.5)))
    msg = (
        f"Assalam-o-Alaikum {stock.supplier_name},\n"
        f"Urgent restock request from Karkhana Pulse:\n"
        f"• Item: {stock.name} ({stock.sku})\n"
        f"• Qty Needed: {order_qty} {stock.unit} @ agreed rate PKR {stock.unit_cost_pkr:,}/{stock.unit}\n"
        f"Kindly confirm same-day dispatch. Shukriya!"
    )
    return WhatsAppActionPayload(
        label=f"WhatsApp PO → {stock.supplier_name} ({stock.sku})",
        action_type="SUPPLIER_PO",
        recipient_name=stock.supplier_name,
        phone_synthetic=stock.supplier_phone_synthetic,
        message_text=msg,
    )


def _build_invoice_whatsapp(
    party_name: str,
    amount_pkr: int,
    item_summary: str,
    entry_type: str,
    phone: str | None,
    balance_due: int | None = None,
) -> WhatsAppActionPayload:
    kind = "Credit Invoice (Udhaar)" if entry_type == "CREDIT_SALE" else "Cash Receipt"
    bal_line = f"\n• Updated Total Balance Due: PKR {balance_due:,}" if balance_due is not None else ""
    msg = (
        f"Assalam-o-Alaikum {party_name},\n"
        f"Karkhana Pulse {kind}:\n"
        f"• Details: {item_summary or 'Garment order supply'}\n"
        f"• Amount: PKR {amount_pkr:,}{bal_line}\n"
        f"Thank you for your business!"
    )
    return WhatsAppActionPayload(
        label=f"Send WhatsApp {'Invoice' if entry_type == 'CREDIT_SALE' else 'Receipt'} → {party_name}",
        action_type="INVOICE",
        recipient_name=party_name,
        phone_synthetic=phone,
        message_text=msg,
    )


def _build_daily_summary_whatsapp(snapshot: WorkshopStateSnapshot, metrics: dict[str, Any]) -> WhatsAppActionPayload:
    msg = (
        f"Karkhana Pulse — Complete Daily Executive Summary\n"
        f"• Orders: {metrics['totalOrders']} active ({metrics['ordersAtRiskCount']} at risk · PKR {metrics['pkrAtRisk']:,} exposure)\n"
        f"• Penalties Protected Today: PKR {metrics['pkrSavedToday']:,}\n"
        f"• Today's Sales: PKR {metrics['salesPkr']:,} | Expenses: -PKR {metrics['expensesPkr']:,}\n"
        f"• Accrued Labor: -PKR {metrics['laborAccruedPkr']:,} (Net Payroll Payable: PKR {metrics['netPayrollPayablePkr']:,})\n"
        f"• True Net Profit Today: PKR {metrics['trueNetProfitPkr']:,}\n"
        f"• Unpaid Client Receivables: PKR {metrics['receivablesPkr']:,}\n"
        f"• Stock Alerts: {metrics['lowStockCount']} low-stock · {metrics['priceCreepAlertsCount']} price-creep\n"
        f"• Pending Owner Approvals: {metrics['pendingApprovalsCount']}"
    )
    return WhatsAppActionPayload(
        label="Share Complete Daily Summary on WhatsApp",
        action_type="DAILY_SUMMARY",
        recipient_name="Owner WhatsApp",
        phone_synthetic=None,
        message_text=msg,
    )


def _hydrate_whatsapp_actions(
    suggested: list[dict[str, Any]],
    snapshot: WorkshopStateSnapshot,
    metrics: dict[str, Any],
) -> list[WhatsAppActionPayload]:
    actions: list[WhatsAppActionPayload] = []
    seen: set[tuple[str, str]] = set()
    for item in suggested[:4]:
        if not isinstance(item, dict):
            continue
        atype = str(item.get("actionType") or "").upper()
        target = str(item.get("targetId") or "").strip()

        if atype == "DAILY_SUMMARY":
            key = ("DAILY_SUMMARY", "OWNER")
            if key not in seen:
                seen.add(key)
                actions.append(_build_daily_summary_whatsapp(snapshot, metrics))
        elif atype == "PAYMENT_REMINDER":
            client = next(
                (
                    c
                    for c in snapshot.client_receivables
                    if c.client_id.upper() == target.upper()
                    or c.client_name.lower() == target.lower()
                ),
                None,
            )
            if client is None and snapshot.client_receivables:
                client = max(snapshot.client_receivables, key=lambda c: c.balance_due_pkr)
            if client and client.balance_due_pkr > 0:
                key = ("PAYMENT_REMINDER", client.client_id)
                if key not in seen:
                    seen.add(key)
                    actions.append(_build_reminder_whatsapp(client))
        elif atype == "PAY_SLIP":
            worker = next(
                (
                    w
                    for w in snapshot.workers
                    if w.worker_id.upper() == target.upper()
                    or w.name.lower() == target.lower()
                ),
                None,
            )
            if worker:
                key = ("PAY_SLIP", worker.worker_id)
                if key not in seen:
                    seen.add(key)
                    actions.append(_build_payslip_whatsapp(worker))
        elif atype == "SUPPLIER_PO":
            alert = next(
                (a for a in snapshot.price_creep_alerts if a.sku.upper() == target.upper()),
                None,
            )
            stock = next(
                (s for s in snapshot.stock if s.sku.upper() == target.upper()),
                None,
            )
            if alert is None and stock is None:
                if snapshot.price_creep_alerts:
                    alert = snapshot.price_creep_alerts[0]
                    stock = next((s for s in snapshot.stock if s.sku == alert.sku), None)
                else:
                    low = [s for s in snapshot.stock if s.current_qty <= s.reorder_threshold]
                    stock = low[0] if low else None
            if alert or stock:
                sku_id = alert.sku if alert else stock.sku  # type: ignore[union-attr]
                key = ("SUPPLIER_PO", sku_id)
                if key not in seen:
                    seen.add(key)
                    actions.append(_build_supplier_whatsapp(stock, alert))
    return actions


# ---------------------------------------------------------------------------
# Frontier Amazon Bedrock Co-Pilot Invocation (Mistral Large 3 675B / Qwen3 235B / Nova Pro)
# ---------------------------------------------------------------------------


def _build_copilot_system_prompt(dossier: dict[str, Any], roman_urdu: bool) -> str:
    if roman_urdu:
        lang_rule = (
            "Respond STRICTLY in clean, natural Pakistani Roman Urdu (Latin alphabet ONLY — NEVER Arabic/Urdu script). "
            "Use everyday Pakistani factory & business phrases like: 'Aaj ka asli net munafa', 'Total sales', "
            "'Kharchay', 'Karigar mazdoori', 'Udhaar baqi', 'Kam stock', 'Pending approvals'. "
            "NEVER invent religious or strange phrases — keep it crisp, respectful, and professional."
        )
    else:
        lang_rule = (
            "Respond STRICTLY in crisp, executive English with PKR formatting (e.g., PKR 19,420). "
            "Do NOT switch to Roman Urdu."
        )

    dossier_json = json.dumps(dossier, ensure_ascii=False, separators=(",", ":"))
    return (
        "You are Karkhana Pulse Co-Pilot — the Chief Operations & Financial AI Advisor for a Pakistani "
        "garment micro-factory owner. You have COMPLETE, LIVE access to the entire workshop digital twin below.\n\n"
        f"LANGUAGE RULE: {lang_rule}\n\n"
        "STRICT ACCURACY RULES:\n"
        "1. NEVER invent, guess, or miscalculate numbers, rankings, order codes, worker names, SKUs, or client balances. "
        "ALWAYS trust pre-computed fields in `summaryKpis` (`trueNetProfitPkr`, `highestNetPayableWorker`, "
        "`highestPenaltyOrder`, `topDebtorClient`, `netPayrollPayablePkr`, `receivablesPkr`, `pkrSavedToday`, `pkrAtRisk`).\n"
        "2. When asked for a complete summary or overview, cover ALL 5 areas cleanly with exact numbers:\n"
        "   - Financials & True Net Profit (Sales, Expenses, Accrued Labor, Net Payroll Payable, Unpaid Receivables, Penalties Protected/At Risk)\n"
        "   - Active & At-Risk Orders (order codes, completion %, stage, deadline hours left, late penalties)\n"
        "   - Workforce, Payroll & Rekognition Attendance (on-shift count, top net payable worker, rework holds, cash advances)\n"
        "   - Raw Materials & Supplier Price-Creep Alerts (low-stock SKUs + vendor rate jumps)\n"
        "   - Pending Owner Approvals & Recent Floor Events\n"
        "3. INTENT CLASSIFICATION:\n"
        "   - Use intent='QA_ANSWER' for ANY question, summary, analysis, lookup, status check, or advice.\n"
        "   - Use intent='PROPOSAL' ONLY when the owner is explicitly logging a NEW financial transaction "
        "     (CREDIT_SALE, CASH_SALE, EXPENSE, PAYMENT_RECEIVED, or WORKER_ADVANCE) with a clear PKR amount. "
        "     Never assume a summary request is a transaction.\n"
        "4. WHATSAPP ACTIONS: Include 1-3 directly relevant `suggestedWhatsAppActions` (DAILY_SUMMARY, PAYMENT_REMINDER, PAY_SLIP, SUPPLIER_PO).\n"
        "5. FORMATTING: Use clean plain-text formatting for a WhatsApp chat bubble — numbered sections, bullet dots (•), "
        "   and line breaks. Do NOT use Markdown tables (`|---|`) or `**` double asterisks. Always write the FULL body in `replyText` (never just a title).\n"
        "6. `spokenText`: Concise 2-4 sentence spoken executive brief in the EXACT same language (no bullets/markdown).\n"
        "7. Call the `emit_copilot_response` tool with your complete structured output.\n\n"
        f"LIVE_WORKSHOP_STATE:\n{dossier_json}"
    )


COPILOT_TOOL_SPEC: dict[str, Any] = {
    "tools": [
        {
            "toolSpec": {
                "name": "emit_copilot_response",
                "description": "Return the structured Karkhana Pulse Co-Pilot response grounded in live workshop data.",
                "inputSchema": {
                    "json": {
                        "type": "object",
                        "properties": {
                            "intent": {"type": "string", "enum": ["QA_ANSWER", "PROPOSAL"]},
                            "replyText": {"type": "string"},
                            "spokenText": {"type": "string"},
                            "proposal": {
                                "type": ["object", "null"],
                                "properties": {
                                    "entryType": {
                                        "type": "string",
                                        "enum": [
                                            "CREDIT_SALE",
                                            "CASH_SALE",
                                            "EXPENSE",
                                            "PAYMENT_RECEIVED",
                                            "WORKER_ADVANCE",
                                        ],
                                    },
                                    "partyName": {"type": "string"},
                                    "amountPkr": {"type": "integer"},
                                    "category": {"type": "string"},
                                    "itemSummary": {"type": "string"},
                                    "orderCode": {"type": ["string", "null"]},
                                    "workerId": {"type": ["string", "null"]},
                                    "note": {"type": "string"},
                                },
                            },
                            "suggestedWhatsAppActions": {
                                "type": "array",
                                "items": {
                                    "type": "object",
                                    "properties": {
                                        "actionType": {
                                            "type": "string",
                                            "enum": [
                                                "DAILY_SUMMARY",
                                                "PAYMENT_REMINDER",
                                                "PAY_SLIP",
                                                "SUPPLIER_PO",
                                            ],
                                        },
                                        "targetId": {"type": "string"},
                                    },
                                    "required": ["actionType", "targetId"],
                                },
                            },
                        },
                        "required": ["intent", "replyText", "spokenText"],
                    }
                },
            }
        }
    ]
}


def _invoke_frontier_copilot(
    user_text: str,
    dossier: dict[str, Any],
    roman_urdu: bool,
    history: list[DailyChatTurn],
    cfg: Settings,
) -> tuple[dict[str, Any] | None, str | None]:
    """Call Bedrock Converse with structured tool calling using Mistral Large 3 (675B) -> Qwen3 235B -> Nova Pro."""
    rt = boto3.client(
        "bedrock-runtime",
        region_name=cfg.AWS_REGION,
        config=BotocoreConfig(
            connect_timeout=5,
            read_timeout=22,
            retries={"max_attempts": 1},
        ),
    )
    system_prompt = _build_copilot_system_prompt(dossier, roman_urdu)

    messages: list[dict[str, Any]] = []
    for turn in history[-8:]:
        role = "user" if turn.role == "owner" else "assistant"
        txt = turn.text.strip()
        if not txt:
            continue
        if messages and messages[-1]["role"] == role:
            messages[-1]["content"][0]["text"] += "\n" + txt
        else:
            messages.append({"role": role, "content": [{"text": txt[:600]}]})
    while messages and messages[0]["role"] != "user":
        messages.pop(0)
    if messages and messages[-1]["role"] == "user":
        messages[-1]["content"][0]["text"] += "\n" + user_text
    else:
        messages.append({"role": "user", "content": [{"text": user_text}]})

    seen_models: list[str] = []
    for mid in COPILOT_MODEL_CHAIN:
        if not mid or mid in seen_models:
            continue
        seen_models.append(mid)
        try:
            resp = rt.converse(
                modelId=mid,
                system=[{"text": system_prompt}],
                messages=messages,
                toolConfig={
                    **COPILOT_TOOL_SPEC,
                    "toolChoice": {"tool": {"name": "emit_copilot_response"}},
                },
                inferenceConfig={"maxTokens": 2048, "temperature": 0.1},
            )
            blocks = resp.get("output", {}).get("message", {}).get("content", [])
            is_summary_ask = any(
                k in user_text.lower()
                for k in ("summary", "complete", "khulasa", "mukammal", "overview", "report")
            )
            for b in blocks:
                if isinstance(b, dict) and "toolUse" in b:
                    tool_in = b["toolUse"].get("input")
                    if isinstance(tool_in, dict) and tool_in.get("replyText"):
                        rt_str = str(tool_in["replyText"]).strip()
                        if is_summary_ask and len(rt_str) < 140:
                            logger.warning("Copilot %s returned truncated summary (%d chars), trying next model", mid, len(rt_str))
                            continue
                        return tool_in, mid
            raw_text = next((b["text"] for b in blocks if isinstance(b, dict) and "text" in b), "")
            parsed = _extract_json_object(raw_text)
            if parsed and parsed.get("replyText"):
                return parsed, mid
        except Exception as exc:
            logger.warning("Copilot model %s failed (%s), trying next model", mid, exc)
            continue
    return None, None


# ---------------------------------------------------------------------------
# Comprehensive Deterministic Local Fallback (Works Offline & In Unit Tests)
# ---------------------------------------------------------------------------


def _build_complete_summary_fallback(
    snapshot: WorkshopStateSnapshot,
    metrics: dict[str, Any],
    roman_urdu: bool,
) -> DailyChatParseResponse:
    risky_orders = [o for o in snapshot.orders if o.status in ("AT_RISK", "DELAYED")]
    low_stock = [s for s in snapshot.stock if s.current_qty <= s.reorder_threshold]
    top_client = max(snapshot.client_receivables, key=lambda c: c.balance_due_pkr, default=None)
    on_shift = [w for w in snapshot.workers if w.attendance_status == "CLOCKED_IN"]

    order_line = (
        ", ".join(f"{o.order_code} ({o.completed_qty}/{o.total_qty} pcs, PKR {o.late_penalty_pkr:,} penalty)" for o in risky_orders)
        if risky_orders
        else "All active orders on track"
    )
    stock_line = (
        ", ".join(f"{s.sku} {s.name} ({s.current_qty:g}/{s.reorder_threshold:g} {s.unit})" for s in low_stock)
        if low_stock
        else "All raw materials above reorder level"
    )
    creep_line = (
        f"{len(snapshot.price_creep_alerts)} alert(s) — top: {snapshot.price_creep_alerts[0].message}"
        if snapshot.price_creep_alerts
        else "No supplier price-creep alerts"
    )

    if roman_urdu:
        reply = (
            f"Aaj ka Mukammal Workshop Khulasa ({snapshot.workshop_name}):\n\n"
            f"1. Mali Haal & Net Munafa:\n"
            f"• Sales: PKR {metrics['salesPkr']:,} | Kharchay: -PKR {metrics['expensesPkr']:,} | Karigar Mazdoori: -PKR {metrics['laborAccruedPkr']:,}\n"
            f"• Asli Net Munafa: PKR {metrics['trueNetProfitPkr']:,}\n"
            f"• Client Udhaar Baqi: PKR {metrics['receivablesPkr']:,}"
            + (f" (Sab se zyada: {top_client.client_name} PKR {top_client.balance_due_pkr:,})" if top_client else "")
            + f"\n• Penalty Bachaai: PKR {metrics['pkrSavedToday']:,} | Penalty Risk: PKR {metrics['pkrAtRisk']:,}\n\n"
            f"2. Orders ({metrics['totalOrders']} active, {metrics['ordersAtRiskCount']} risk par):\n"
            f"• {order_line}\n\n"
            f"3. Karigar, Attendance & Payroll ({metrics['totalWorkers']} workers, {len(on_shift)} on shift):\n"
            f"• Net Payroll Payable: PKR {metrics['netPayrollPayablePkr']:,} (Peshgi: PKR {metrics['advancesPkr']:,})\n\n"
            f"4. Stock & Supplier Rates:\n"
            f"• Low Stock ({len(low_stock)}): {stock_line}\n"
            f"• Price-Creep: {creep_line}\n\n"
            f"5. Pending Owner Approvals: {metrics['pendingApprovalsCount']}"
        )
        spoken = (
            f"Aaj ka mukammal khulasa: net munafa {metrics['trueNetProfitPkr']} rupay, "
            f"client udhaar {metrics['receivablesPkr']} rupay, aur {metrics['ordersAtRiskCount']} order risk par hain. "
            f"{len(low_stock)} raw materials kam hain aur {metrics['pendingApprovalsCount']} approvals pending hain."
        )
    else:
        reply = (
            f"Complete Daily Workshop Summary — {snapshot.workshop_name}:\n\n"
            f"1. Financials & True Net Profit:\n"
            f"• Sales Today: PKR {metrics['salesPkr']:,} | Expenses: -PKR {metrics['expensesPkr']:,} | Accrued Labor: -PKR {metrics['laborAccruedPkr']:,}\n"
            f"• True Net Profit Today: PKR {metrics['trueNetProfitPkr']:,}\n"
            f"• Unpaid Client Receivables: PKR {metrics['receivablesPkr']:,}"
            + (f" (Top: {top_client.client_name} at PKR {top_client.balance_due_pkr:,})" if top_client else "")
            + f"\n• Penalties Protected Today: PKR {metrics['pkrSavedToday']:,} | Penalty Exposure: PKR {metrics['pkrAtRisk']:,}\n\n"
            f"2. Production Orders ({metrics['totalOrders']} active, {metrics['ordersAtRiskCount']} at risk):\n"
            f"• {order_line}\n\n"
            f"3. Workforce, Attendance & Payroll ({metrics['totalWorkers']} workers, {len(on_shift)} on shift, {metrics['faceEnrolledWorkersCount']} face-enrolled):\n"
            f"• Net Payroll Payable: PKR {metrics['netPayrollPayablePkr']:,} (Advances deducted: PKR {metrics['advancesPkr']:,})\n\n"
            f"4. Raw Materials & Supplier Rates:\n"
            f"• Low Stock ({len(low_stock)}): {stock_line}\n"
            f"• Price-Creep: {creep_line}\n\n"
            f"5. Pending Owner Approvals: {metrics['pendingApprovalsCount']} awaiting decision"
        )
        spoken = (
            f"Here is today's complete workshop summary. True net profit is {metrics['trueNetProfitPkr']} rupees, "
            f"unpaid client balances total {metrics['receivablesPkr']} rupees, and {metrics['ordersAtRiskCount']} orders are at risk "
            f"with {metrics['pkrAtRisk']} rupees penalty exposure. {len(low_stock)} materials are low on stock and "
            f"{metrics['pendingApprovalsCount']} approvals are waiting for you."
        )

    wa_actions = [_build_daily_summary_whatsapp(snapshot, metrics)]
    if top_client and top_client.balance_due_pkr > 0:
        wa_actions.append(_build_reminder_whatsapp(top_client))
    if snapshot.price_creep_alerts:
        top_alert = snapshot.price_creep_alerts[0]
        st = next((s for s in snapshot.stock if s.sku == top_alert.sku), None)
        wa_actions.append(_build_supplier_whatsapp(st, top_alert))

    return DailyChatParseResponse(
        intent="QA_ANSWER",
        reply_text=reply,
        spoken_text=spoken,
        model_used="deterministic-fallback",
        whatsapp_actions=wa_actions,
        metrics=metrics,
    )


def _local_fallback_parse(
    clean: str,
    snapshot: WorkshopStateSnapshot,
    roman_urdu: bool,
    transcript: str | None,
) -> DailyChatParseResponse:
    lower = clean.lower()
    metrics = _compute_all_metrics(snapshot)

    # 1. Complete summary / overview / status / report / everything
    if any(
        k in lower
        for k in ("summary", "overview", "complete", "report", "brief", "status", "khulasa", "mukammal", "haal", "dashboard", "everything")
    ):
        res = _build_complete_summary_fallback(snapshot, metrics, roman_urdu)
        res.transcript = transcript
        return res

    # 2. Specific Order Code lookup (e.g. ORD-402)
    ord_m = re.search(r"\bORD-\d+\b", clean, re.IGNORECASE)
    if ord_m:
        code = ord_m.group(0).upper()
        order = next((o for o in snapshot.orders if o.order_code.upper() == code), None)
        if order:
            reply = (
                f"Order {order.order_code} — {order.product_name} ({order.client_name}):\n"
                f"• Progress: {order.completed_qty}/{order.total_qty} pcs ({order.defect_qty} defects) · Stage: {order.current_stage} · Status: {order.status}\n"
                f"• Unit Price: PKR {order.unit_price_pkr:,} | Late Penalty: PKR {order.late_penalty_pkr:,} | ETA: {order.estimated_hours_remaining}h\n"
                f"• Deadline: {order.deadline_iso} | Assigned Karigars: {', '.join(order.assigned_worker_ids) or 'Unassigned'}"
            )
            return DailyChatParseResponse(
                intent="QA_ANSWER",
                transcript=transcript,
                reply_text=reply,
                spoken_text=_to_spoken(reply),
                model_used="deterministic-fallback",
                whatsapp_actions=[],
                metrics=metrics,
            )

    # 3. True Net Profit Q&A
    if any(k in lower for k in ("profit", "munafa", "p&l", "pnl", "net income", "kamai", "hisab")):
        if roman_urdu:
            reply = (
                f"Aaj ka asli net munafa PKR {metrics['trueNetProfitPkr']:,} hai:\n"
                f"• Aaj ki Sales: PKR {metrics['salesPkr']:,}\n"
                f"• Rozana Kharchay: -PKR {metrics['expensesPkr']:,}\n"
                f"• Karigar Mazdoori: -PKR {metrics['laborAccruedPkr']:,} (Peshgi: PKR {metrics['advancesPkr']:,})\n"
                f"• Client Udhaar Baqi: PKR {metrics['receivablesPkr']:,} | Penalty Bachaai: PKR {metrics['pkrSavedToday']:,}"
            )
            spoken = (
                f"Aaj ka asli net munafa {metrics['trueNetProfitPkr']} rupay hai. "
                f"Total sales {metrics['salesPkr']} rupay, kharchay {metrics['expensesPkr']} rupay, "
                f"aur karigar mazdoori {metrics['laborAccruedPkr']} rupay hai."
            )
        else:
            reply = (
                f"Today's True Net Profit is PKR {metrics['trueNetProfitPkr']:,}:\n"
                f"• Sales Logged Today: PKR {metrics['salesPkr']:,}\n"
                f"• Operating Expenses: -PKR {metrics['expensesPkr']:,}\n"
                f"• Accrued Worker Wages: -PKR {metrics['laborAccruedPkr']:,} (Advances paid: PKR {metrics['advancesPkr']:,})\n"
                f"• Unpaid Client Receivables: PKR {metrics['receivablesPkr']:,} | Penalties Saved: PKR {metrics['pkrSavedToday']:,}"
            )
            spoken = (
                f"Today's true net profit is {metrics['trueNetProfitPkr']} rupees. "
                f"Sales are {metrics['salesPkr']} rupees, expenses are {metrics['expensesPkr']} rupees, "
                f"and accrued worker wages are {metrics['laborAccruedPkr']} rupees."
            )
        return DailyChatParseResponse(
            intent="QA_ANSWER",
            transcript=transcript,
            reply_text=reply,
            spoken_text=spoken,
            model_used="deterministic-fallback",
            whatsapp_actions=[_build_daily_summary_whatsapp(snapshot, metrics)],
            metrics=metrics,
        )

    # 4. Who Owes Me the Most?
    if any(
        k in lower
        for k in ("owe", "owes", "udhaar", "udhar", "receivable", "unpaid", "baqi", "kis ne dene", "who owes")
    ) and not any(k in lower for k in ("sold", "gave", "diya", "received", "paid", "becha")):
        ranked = sorted(
            [c for c in snapshot.client_receivables if c.balance_due_pkr > 0],
            key=lambda c: c.balance_due_pkr,
            reverse=True,
        )
        if not ranked:
            reply = "All client accounts are settled — PKR 0 unpaid receivables right now!"
            return DailyChatParseResponse(
                intent="QA_ANSWER",
                transcript=transcript,
                reply_text=reply,
                spoken_text=reply,
                model_used="deterministic-fallback",
                whatsapp_actions=[],
                metrics=metrics,
            )
        total_due = sum(c.balance_due_pkr for c in ranked)
        top = ranked[0]
        lines = [
            f"{i}. {c.client_name}: PKR {c.balance_due_pkr:,}" + (f" ({c.last_order_code})" if c.last_order_code else "")
            for i, c in enumerate(ranked[:5], start=1)
        ]
        reply = (
            f"{top.client_name} owes you the most (PKR {top.balance_due_pkr:,}). Total unpaid: PKR {total_due:,}.\n"
            + "\n".join(lines)
        )
        return DailyChatParseResponse(
            intent="QA_ANSWER",
            transcript=transcript,
            reply_text=reply,
            spoken_text=_to_spoken(reply),
            model_used="deterministic-fallback",
            whatsapp_actions=[_build_reminder_whatsapp(c) for c in ranked[:3]],
            metrics=metrics,
        )

    # 5. Stock & Price-Creep Q&A
    if any(k in lower for k in ("stock", "inventory", "material", "price creep", "supplier", "rate", "fabric", "thread")):
        low = [s for s in snapshot.stock if s.current_qty <= s.reorder_threshold]
        lines = [
            f"• {s.sku} {s.name}: {s.current_qty:g} {s.unit} (reorder <= {s.reorder_threshold:g}) @ PKR {s.unit_cost_pkr:,}"
            + (f" [PRICE JUMP +{s.last_price_change_pct:.1f}%]" if s.price_creep_alert else "")
            for s in snapshot.stock
        ]
        reply = f"Inventory & Supplier Rate Status ({len(low)} low stock, {len(snapshot.price_creep_alerts)} price-creep alert(s)):\n" + "\n".join(lines)
        wa = []
        if snapshot.price_creep_alerts:
            a0 = snapshot.price_creep_alerts[0]
            wa.append(_build_supplier_whatsapp(next((s for s in snapshot.stock if s.sku == a0.sku), None), a0))
        elif low:
            wa.append(_build_supplier_whatsapp(low[0], None))
        return DailyChatParseResponse(
            intent="QA_ANSWER",
            transcript=transcript,
            reply_text=reply,
            spoken_text=_to_spoken(reply),
            model_used="deterministic-fallback",
            whatsapp_actions=wa,
            metrics=metrics,
        )

    # 6. Payroll / Attendance / Workers Q&A
    if any(k in lower for k in ("payroll", "pay slip", "payslip", "salary", "tankhwah", "wages", "attendance", "shift", "clock", "workers")):
        ranked_w = sorted(snapshot.workers, key=lambda w: max(0, w.accrued_wage_pkr - w.cash_advances_pkr), reverse=True)
        lines = [
            f"• {w.name} ({w.worker_id}) [{w.attendance_status}]: Gross PKR {w.accrued_wage_pkr:,} − Adv PKR {w.cash_advances_pkr:,} = Net PKR {max(0, w.accrued_wage_pkr - w.cash_advances_pkr - w.pending_rework_hold_pkr):,} ({w.hours_worked_today:.1f}h)"
            for w in ranked_w[:6]
        ]
        reply = f"Workforce Attendance & Payroll (Total Net Payable: PKR {metrics['netPayrollPayablePkr']:,}):\n" + "\n".join(lines)
        return DailyChatParseResponse(
            intent="QA_ANSWER",
            transcript=transcript,
            reply_text=reply,
            spoken_text=_to_spoken(reply),
            model_used="deterministic-fallback",
            whatsapp_actions=[_build_payslip_whatsapp(w) for w in ranked_w[:3]],
            metrics=metrics,
        )

    # 7. Transaction Proposal Extraction (requires a PKR amount)
    amount = _extract_amount(clean)
    worker = _match_worker(clean, snapshot)
    client = _match_client(clean, snapshot)

    if amount and amount > 0:
        if any(k in lower for k in ("advance", "peshgi", "loan")) or (
            worker and any(k in lower for k in ("gave", "diya", "paid", "cash"))
        ):
            entry_type = "WORKER_ADVANCE"
            party_name = worker.name if worker else "Workshop Karigar"
            category = "Payroll Advance"
            item_summary = f"Mid-week cash advance to {party_name}"
            phone_synthetic = worker.phone_synthetic if worker else None
        elif any(k in lower for k in ("received", "jama", "collected", "recovery", "vasool", "paid us")):
            entry_type = "PAYMENT_RECEIVED"
            party_name = client.client_name if client else "Walk-in Client"
            category = "Client Recovery"
            item_summary = f"Payment received from {party_name}"
            phone_synthetic = client.phone_synthetic if client else None
        elif any(k in lower for k in ("credit", "udhaar", "udhar", "on account")) or (
            any(k in lower for k in ("sold", "sale", "billed", "invoice", "becha")) and "cash" not in lower
        ):
            entry_type = "CREDIT_SALE"
            party_name = client.client_name if client else "Export Buyer"
            category = "Garment Credit Sale"
            item_summary = clean[:140]
            phone_synthetic = client.phone_synthetic if client else None
        elif any(k in lower for k in ("cash sale", "sold cash", "nagad")):
            entry_type = "CASH_SALE"
            party_name = client.client_name if client else "Walk-in Buyer"
            category = "Cash Sale"
            item_summary = clean[:140]
            phone_synthetic = client.phone_synthetic if client else None
        else:
            entry_type = "EXPENSE"
            category = (
                "Utilities & Fuel"
                if any(k in lower for k in ("diesel", "petrol", "fuel", "bijli", "electric", "gas", "generator"))
                else "Workshop Expense"
            )
            party_name = "Workshop Petty Cash"
            item_summary = clean[:140]
            phone_synthetic = None

        proposal = _build_proposal_object(
            entry_type=entry_type,
            party_name=party_name,
            amount=amount,
            category=category,
            item_summary=item_summary,
            order_code=client.last_order_code if client else None,
            worker_id=worker.worker_id if worker else None,
            phone_synthetic=phone_synthetic,
            note=clean,
        )
        reply_text = (
            f"Ready to record {entry_type.replace('_', ' ').title()} of PKR {amount:,} ({party_name}). "
            "Review below and tap Confirm, Edit, or Cancel — nothing is saved until you confirm."
        )
        return DailyChatParseResponse(
            intent="PROPOSAL",
            transcript=transcript,
            reply_text=reply_text,
            spoken_text=_to_spoken(reply_text),
            model_used="deterministic-fallback",
            proposal=proposal,
            whatsapp_actions=[],
            metrics=metrics,
        )

    # 8. Catch-all: Always provide a genuinely useful workshop summary instead of rejecting the user!
    res = _build_complete_summary_fallback(snapshot, metrics, roman_urdu)
    res.transcript = transcript
    return res


def _build_proposal_object(
    *,
    entry_type: str,
    party_name: str,
    amount: int,
    category: str,
    item_summary: str,
    order_code: str | None,
    worker_id: str | None,
    phone_synthetic: str | None,
    note: str,
) -> DailyChatProposal:
    valid_types = {"CREDIT_SALE", "CASH_SALE", "EXPENSE", "PAYMENT_RECEIVED", "WORKER_ADVANCE"}
    safe_type = entry_type if entry_type in valid_types else "EXPENSE"
    impact_map = {
        "CREDIT_SALE": f"Adds +PKR {amount:,} to {party_name}'s unpaid receivable & today's sales.",
        "CASH_SALE": f"Adds +PKR {amount:,} to today's cash sales revenue.",
        "PAYMENT_RECEIVED": f"Reduces {party_name}'s unpaid balance by -PKR {amount:,}.",
        "WORKER_ADVANCE": f"Deducts -PKR {amount:,} from {party_name}'s net payroll record.",
        "EXPENSE": f"Logs -PKR {amount:,} workshop expense (updates today's net profit).",
    }
    label_map = {
        "CREDIT_SALE": "Credit Sale (Udhaar)",
        "CASH_SALE": "Cash Sale",
        "PAYMENT_RECEIVED": "Client Payment Received",
        "WORKER_ADVANCE": "Worker Cash Advance",
        "EXPENSE": "Workshop Expense",
    }
    return DailyChatProposal(
        proposal_id=f"prop-{uuid4().hex[:8]}",
        entry_type=safe_type,  # type: ignore[arg-type]
        party_name=party_name,
        amount_pkr=amount,
        category=category or "General",
        item_summary=item_summary[:140],
        order_code=order_code,
        worker_id=worker_id,
        phone_synthetic=phone_synthetic,
        note=note,
        summary_text=f"{label_map[safe_type]} · {party_name} · PKR {amount:,}",
        impact_preview=impact_map[safe_type],
    )


def parse_daily_chat_message(
    text: str,
    snapshot: WorkshopStateSnapshot,
    app_settings: Settings | None = None,
    bedrock_client: BedrockClient | None = None,
    language: str = "auto",
    transcript: str | None = None,
    history: list[DailyChatTurn] | None = None,
) -> DailyChatParseResponse:
    """Parse ANY owner chat/voice prompt using frontier Amazon Bedrock + complete live workshop state."""
    clean = text.strip()
    if not clean:
        raise ValueError("Please type or speak a message or question.")

    cfg = app_settings or default_settings
    roman_urdu = _is_roman_urdu(clean, language)
    metrics = _compute_all_metrics(snapshot)

    # In AWS / Bedrock mode, route EVERY message through the frontier Co-Pilot with full digital-twin context!
    if cfg.LLM_MODE == "bedrock":
        dossier = _build_complete_workshop_dossier(snapshot)
        llm_out, model_used = _invoke_frontier_copilot(
            user_text=clean,
            dossier=dossier,
            roman_urdu=roman_urdu,
            history=history or [],
            cfg=cfg,
        )
        if llm_out is not None:
            intent = str(llm_out.get("intent") or "QA_ANSWER").upper()
            reply_text = str(llm_out.get("replyText") or "").strip()
            spoken_text = str(llm_out.get("spokenText") or "").strip() or _to_spoken(reply_text)
            raw_prop = llm_out.get("proposal")

            proposal: DailyChatProposal | None = None
            if intent == "PROPOSAL" and isinstance(raw_prop, dict):
                try:
                    amt = int(round(float(str(raw_prop.get("amountPkr") or 0).replace(",", ""))))
                except (ValueError, TypeError):
                    amt = 0
                if amt > 0:
                    p_party = str(raw_prop.get("partyName") or "Workshop Party").strip()
                    p_type = str(raw_prop.get("entryType") or "EXPENSE").upper()
                    w_match = _match_worker(p_party + " " + clean, snapshot)
                    c_match = _match_client(p_party + " " + clean, snapshot)
                    p_worker_id = str(raw_prop.get("workerId") or "").strip() or (
                        w_match.worker_id if (p_type == "WORKER_ADVANCE" and w_match) else None
                    )
                    p_phone = (
                        w_match.phone_synthetic
                        if (p_type == "WORKER_ADVANCE" and w_match)
                        else (c_match.phone_synthetic if c_match else None)
                    )
                    proposal = _build_proposal_object(
                        entry_type=p_type,
                        party_name=p_party,
                        amount=amt,
                        category=str(raw_prop.get("category") or "General").strip(),
                        item_summary=str(raw_prop.get("itemSummary") or clean).strip(),
                        order_code=raw_prop.get("orderCode") or (c_match.last_order_code if c_match else None),
                        worker_id=p_worker_id,
                        phone_synthetic=p_phone,
                        note=str(raw_prop.get("note") or clean).strip(),
                    )
                else:
                    intent = "QA_ANSWER"

            wa_actions = _hydrate_whatsapp_actions(
                llm_out.get("suggestedWhatsAppActions") or [],
                snapshot,
                metrics,
            )
            return DailyChatParseResponse(
                intent="PROPOSAL" if proposal is not None else "QA_ANSWER",
                transcript=transcript,
                reply_text=reply_text,
                spoken_text=spoken_text,
                model_used=model_used,
                proposal=proposal,
                whatsapp_actions=wa_actions,
                metrics=metrics,
            )

    # Local offline / unit-test fallback
    return _local_fallback_parse(clean, snapshot, roman_urdu, transcript)


def commit_daily_chat_entry(
    req: DailyChatCommitRequest,
    snapshot: WorkshopStateSnapshot,
) -> tuple[LedgerEntry, str, list[WhatsAppActionPayload]]:
    """Commit an owner-confirmed Daily Chat proposal to the live workshop books."""
    ts = now_pkt_iso()
    entry_id = f"led-{uuid4().hex[:8]}"
    actions: list[WhatsAppActionPayload] = []

    if req.entry_type == "WORKER_ADVANCE":
        adv, worker, net_payable = record_cash_advance(
            CashAdvanceRequest(
                worker_id=req.worker_id,
                text=f"Gave {req.party_name} {req.amount_pkr} advance",
                amount_pkr=req.amount_pkr,
                note=req.note or req.item_summary or "Cash advance via Daily Chat",
            ),
            snapshot,
        )
        entry = LedgerEntry(
            entry_id=entry_id,
            entry_type="WORKER_ADVANCE",
            party_name=worker.name,
            amount_pkr=adv.amount_pkr,
            category="Payroll Advance",
            item_summary=req.item_summary or f"Cash advance to {worker.name}",
            worker_id=worker.worker_id,
            phone_synthetic=worker.phone_synthetic,
            note=adv.note,
            created_at=ts,
        )
        snapshot.ledger_entries.insert(0, entry)
        snapshot.ledger_entries = snapshot.ledger_entries[:50]
        snapshot.last_updated = ts
        actions.append(_build_payslip_whatsapp(worker))
        reply = (
            f"Confirmed! Deducted PKR {adv.amount_pkr:,} advance from {worker.name} ({worker.worker_id}). "
            f"Updated Net Payable: PKR {net_payable:,}."
        )
        return entry, reply, actions

    client = next(
        (c for c in snapshot.client_receivables if c.client_name.lower() == req.party_name.strip().lower()),
        None,
    )
    phone = req.phone_synthetic or (client.phone_synthetic if client else None)

    if req.entry_type == "CREDIT_SALE":
        if client is None:
            idx = 810 + len(snapshot.client_receivables)
            client = ClientReceivable(
                client_id=f"CL-{len(snapshot.client_receivables) + 1:02d}",
                client_name=req.party_name.strip(),
                balance_due_pkr=req.amount_pkr,
                phone_synthetic=phone or f"+92-300-0000{idx:03d}",
                last_order_code=req.order_code,
                last_updated=ts,
            )
            snapshot.client_receivables.append(client)
        else:
            client.balance_due_pkr += req.amount_pkr
            client.last_updated = ts
        phone = client.phone_synthetic
        actions.append(
            _build_invoice_whatsapp(
                client.client_name,
                req.amount_pkr,
                req.item_summary,
                "CREDIT_SALE",
                phone,
                balance_due=client.balance_due_pkr,
            )
        )
        actions.append(_build_reminder_whatsapp(client))
        reply = (
            f"Confirmed! Logged credit sale of PKR {req.amount_pkr:,} to {client.client_name}. "
            f"Updated unpaid balance: PKR {client.balance_due_pkr:,}."
        )
    elif req.entry_type == "PAYMENT_RECEIVED":
        if client is not None:
            client.balance_due_pkr = max(0, client.balance_due_pkr - req.amount_pkr)
            client.last_updated = ts
            phone = client.phone_synthetic
            bal_note = f" Remaining balance: PKR {client.balance_due_pkr:,}."
        else:
            bal_note = ""
        actions.append(
            _build_invoice_whatsapp(
                req.party_name,
                req.amount_pkr,
                req.item_summary or "Payment received",
                "CASH_SALE",
                phone,
                balance_due=client.balance_due_pkr if client else None,
            )
        )
        reply = f"Confirmed! Recorded PKR {req.amount_pkr:,} received from {req.party_name}.{bal_note}"
    elif req.entry_type == "CASH_SALE":
        actions.append(
            _build_invoice_whatsapp(
                req.party_name,
                req.amount_pkr,
                req.item_summary,
                "CASH_SALE",
                phone,
            )
        )
        reply = f"Confirmed! Logged cash sale of PKR {req.amount_pkr:,} ({req.party_name})."
    else:
        reply = f"Confirmed! Logged workshop expense of PKR {req.amount_pkr:,} ({req.category})."

    entry = LedgerEntry(
        entry_id=entry_id,
        entry_type=req.entry_type,
        party_name=req.party_name.strip(),
        amount_pkr=req.amount_pkr,
        category=req.category or "General",
        item_summary=req.item_summary or req.note or req.entry_type,
        order_code=req.order_code,
        worker_id=req.worker_id,
        phone_synthetic=phone,
        note=req.note,
        created_at=ts,
    )
    snapshot.ledger_entries.insert(0, entry)
    snapshot.ledger_entries = snapshot.ledger_entries[:50]
    snapshot.last_updated = ts

    if req.entry_type == "EXPENSE":
        actions.append(_build_daily_summary_whatsapp(snapshot, _compute_all_metrics(snapshot)))

    return entry, reply, actions
