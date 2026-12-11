"""Daily Chat Co-Pilot & One-Tap WhatsApp Actions (Sales, Expenses, Advances & Q&A).

Provides a zero-corruption two-step ledger flow:
1. `parse_daily_chat_message`:
   - For business Q&A ("What is my true net profit today?", "Who owes me the most?",
     "How much do I owe workers?"), computes grounded answers directly from live state
     and returns pre-filled One-Tap WhatsApp Actions.
   - For transactions (credit sales, cash sales, expenses, payments received, worker
     advances), extracts a structured `DailyChatProposal` WITHOUT writing to the DB,
     so the owner can Confirm, Edit, or Cancel before books are updated.
2. `commit_daily_chat_entry`:
   - Persists the owner-approved entry to `ledger_entries`, updates `client_receivables`
     or `workers` (payroll advances), and returns instant One-Tap WhatsApp Actions
     (invoice, payment receipt, pay slip, or daily P&L summary).
"""

from __future__ import annotations

import json
import re
from typing import Any
from uuid import uuid4

from agents.app.config import Settings, settings as default_settings
from agents.app.services.bedrock_client import BedrockClient
from agents.app.services.cash_advance_service import record_cash_advance
from agents.app.services.state_repo import now_pkt_iso
from contracts.schemas import (
    CashAdvanceRequest,
    ClientReceivable,
    DailyChatCommitRequest,
    DailyChatParseResponse,
    DailyChatProposal,
    LedgerEntry,
    WhatsAppActionPayload,
    WorkshopStateSnapshot,
)


def _extract_amount(text: str) -> int | None:
    # Match Rs/PKR prefixed numbers or standalone numbers with optional commas / 'k'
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


def _match_worker(text: str, snapshot: WorkshopStateSnapshot) -> tuple[str | None, str | None]:
    lower = text.lower()
    for w in snapshot.workers:
        if w.worker_id.lower() in lower or w.name.lower() in lower:
            return w.worker_id, w.name
        first = w.name.split()[0].lower()
        if len(first) >= 3 and re.search(rf"\b{re.escape(first)}\b", lower):
            return w.worker_id, w.name
    return None, None


def _match_client(text: str, snapshot: WorkshopStateSnapshot) -> ClientReceivable | None:
    lower = text.lower()
    for c in snapshot.client_receivables:
        if c.client_name.lower() in lower:
            return c
        first = c.client_name.split()[0].lower()
        if len(first) >= 4 and first in lower:
            return c
    for o in snapshot.orders:
        if o.client_name.lower() in lower:
            existing = next(
                (c for c in snapshot.client_receivables if c.client_name.lower() == o.client_name.lower()),
                None,
            )
            if existing:
                return existing
    return None


def _compute_profit_metrics(snapshot: WorkshopStateSnapshot) -> dict[str, Any]:
    sales_ledger = sum(
        e.amount_pkr
        for e in snapshot.ledger_entries
        if e.entry_type in ("CREDIT_SALE", "CASH_SALE")
    )
    # Include delivered / completed order value contribution if ledger is light
    expenses_total = sum(
        e.amount_pkr for e in snapshot.ledger_entries if e.entry_type == "EXPENSE"
    )
    labor_accrued = sum(w.accrued_wage_pkr for w in snapshot.workers)
    advances_total = sum(w.cash_advances_pkr for w in snapshot.workers)
    receivables_total = sum(c.balance_due_pkr for c in snapshot.client_receivables)
    net_profit = sales_ledger - expenses_total - labor_accrued
    return {
        "salesPkr": sales_ledger,
        "expensesPkr": expenses_total,
        "laborAccruedPkr": labor_accrued,
        "advancesPkr": advances_total,
        "receivablesPkr": receivables_total,
        "trueNetProfitPkr": net_profit,
    }


def _build_payslip_whatsapp(worker: Any) -> WhatsAppActionPayload:
    net_payable = max(0, worker.accrued_wage_pkr - worker.cash_advances_pkr - worker.pending_rework_hold_pkr)
    msg = (
        f"Assalam-o-Alaikum {worker.name} ({worker.worker_id}),\n"
        f"Karkhana Pulse Daily Pay Slip:\n"
        f"• Gross Accrued Wages: PKR {worker.accrued_wage_pkr:,}\n"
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
        f"Karkhana Pulse — Daily Profit & Cash Summary\n"
        f"• Today's Sales: PKR {metrics['salesPkr']:,}\n"
        f"• Operating Expenses: -PKR {metrics['expensesPkr']:,}\n"
        f"• Accrued Labor Wages: -PKR {metrics['laborAccruedPkr']:,}\n"
        f"• True Net Profit Today: PKR {metrics['trueNetProfitPkr']:,}\n"
        f"• Total Unpaid Client Receivables: PKR {metrics['receivablesPkr']:,}\n"
        f"• Penalty Protected Today: PKR {snapshot.pkr_saved_today:,}"
    )
    return WhatsAppActionPayload(
        label="Share Daily P&L on WhatsApp",
        action_type="DAILY_SUMMARY",
        recipient_name="Owner WhatsApp",
        phone_synthetic=None,
        message_text=msg,
    )


ROMAN_URDU_MARKERS = (
    "aaj",
    "kitna",
    "kitne",
    "munafa",
    "udhaar",
    "udhar",
    "peshgi",
    "diya",
    "diye",
    "batao",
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
)


def _is_roman_urdu(text: str, language: str) -> bool:
    if language == "roman_urdu":
        return True
    if language == "en":
        return False
    tokens = set(re.findall(r"[a-z]+", text.lower()))
    return len(tokens & set(ROMAN_URDU_MARKERS)) >= 1


def _to_spoken(text: str) -> str:
    cleaned = re.sub(r"[•*#`]", "", text)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned


def _try_qa_answer(
    text: str,
    snapshot: WorkshopStateSnapshot,
    roman_urdu: bool = False,
) -> DailyChatParseResponse | None:
    lower = text.lower().strip()

    # 1. True Net Profit Q&A
    if any(k in lower for k in ("profit", "munafa", "p&l", "pnl", "net income", "kamai", "hisab")):
        m = _compute_profit_metrics(snapshot)
        if roman_urdu:
            reply = (
                f"Aaj ka asli net munafa PKR {m['trueNetProfitPkr']:,} hai:\n"
                f"• Aaj ki Sales: PKR {m['salesPkr']:,}\n"
                f"• Rozana Kharchay: -PKR {m['expensesPkr']:,}\n"
                f"• Karigar Mazdoori: -PKR {m['laborAccruedPkr']:,} (Peshgi: PKR {m['advancesPkr']:,})\n"
                f"• Client Udhaar Baqi: PKR {m['receivablesPkr']:,} | Penalty Bachaai: PKR {snapshot.pkr_saved_today:,}"
            )
            spoken = (
                f"Aaj ka asli net munafa {m['trueNetProfitPkr']} rupay hai. "
                f"Total sales {m['salesPkr']} rupay, kharchay {m['expensesPkr']} rupay, "
                f"aur karigar mazdoori {m['laborAccruedPkr']} rupay hai."
            )
        else:
            reply = (
                f"Today's True Net Profit is PKR {m['trueNetProfitPkr']:,}:\n"
                f"• Sales Logged Today: PKR {m['salesPkr']:,}\n"
                f"• Operating Expenses: -PKR {m['expensesPkr']:,}\n"
                f"• Accrued Worker Wages: -PKR {m['laborAccruedPkr']:,} (Advances paid: PKR {m['advancesPkr']:,})\n"
                f"• Unpaid Client Receivables: PKR {m['receivablesPkr']:,} | Penalties Saved: PKR {snapshot.pkr_saved_today:,}"
            )
            spoken = (
                f"Today's true net profit is {m['trueNetProfitPkr']} rupees. "
                f"Sales are {m['salesPkr']} rupees, expenses are {m['expensesPkr']} rupees, "
                f"and accrued worker wages are {m['laborAccruedPkr']} rupees."
            )
        return DailyChatParseResponse(
            intent="QA_ANSWER",
            reply_text=reply,
            spoken_text=spoken,
            whatsapp_actions=[_build_daily_summary_whatsapp(snapshot, m)],
            metrics=m,
        )

    # 2. Who Owes Me the Most? (Unpaid Client Balances)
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
            reply = (
                "Sab clients ka hisab clear hai — abhi koi udhaar baqi nahi hai!"
                if roman_urdu
                else "All client accounts are settled — PKR 0 unpaid receivables right now!"
            )
            return DailyChatParseResponse(
                intent="QA_ANSWER",
                reply_text=reply,
                spoken_text=reply,
                whatsapp_actions=[],
                metrics={"totalReceivablesPkr": 0},
            )
        total_due = sum(c.balance_due_pkr for c in ranked)
        top = ranked[0]
        lines = [
            f"{i}. {c.client_name}: PKR {c.balance_due_pkr:,}"
            + (f" ({c.last_order_code})" if c.last_order_code else "")
            for i, c in enumerate(ranked[:5], start=1)
        ]
        if roman_urdu:
            reply = (
                f"Sab se zyada udhaar {top.client_name} ke zimme hai (PKR {top.balance_due_pkr:,}). "
                f"Total baqi udhaar: PKR {total_due:,}.\n" + "\n".join(lines)
            )
            spoken = (
                f"Sab se zyada udhaar {top.client_name} ke zimme {top.balance_due_pkr} rupay hai. "
                f"Total baqi udhaar {total_due} rupay hai. Aap neechay button daba kar WhatsApp reminder bhej sakte hain."
            )
        else:
            reply = (
                f"{top.client_name} owes you the most (PKR {top.balance_due_pkr:,}). "
                f"Total unpaid client balances: PKR {total_due:,}.\n" + "\n".join(lines)
            )
            spoken = (
                f"{top.client_name} owes you the most at {top.balance_due_pkr} rupees. "
                f"Total unpaid receivables are {total_due} rupees. You can tap below to send a WhatsApp payment reminder."
            )
        actions = [_build_reminder_whatsapp(c) for c in ranked[:3]]
        return DailyChatParseResponse(
            intent="QA_ANSWER",
            reply_text=reply,
            spoken_text=spoken,
            whatsapp_actions=actions,
            metrics={"topDebtor": top.client_name, "topBalancePkr": top.balance_due_pkr, "totalReceivablesPkr": total_due},
        )

    # 3. Worker Payroll / Pay Slips Q&A
    if any(k in lower for k in ("payroll", "pay slip", "payslip", "salary", "tankhwah", "wages", "owe workers", "mazdoori")):
        ranked_w = sorted(
            snapshot.workers,
            key=lambda w: max(0, w.accrued_wage_pkr - w.cash_advances_pkr),
            reverse=True,
        )
        total_net = sum(max(0, w.accrued_wage_pkr - w.cash_advances_pkr - w.pending_rework_hold_pkr) for w in ranked_w)
        lines = [
            f"• {w.name} ({w.worker_id}): Gross PKR {w.accrued_wage_pkr:,} − Adv PKR {w.cash_advances_pkr:,} = Net PKR {max(0, w.accrued_wage_pkr - w.cash_advances_pkr - w.pending_rework_hold_pkr):,}"
            for w in ranked_w[:4]
        ]
        if roman_urdu:
            reply = f"Aaj karigaron ki total net mazdoori PKR {total_net:,} banti hai:\n" + "\n".join(lines)
            spoken = f"Aaj sab karigaron ki total net mazdoori {total_net} rupay banti hai. Aap neechay se WhatsApp pay slip bhej sakte hain."
        else:
            reply = f"Total net worker payroll payable today: PKR {total_net:,}.\n" + "\n".join(lines)
            spoken = f"Total net worker payroll payable today is {total_net} rupees. Tap below to send WhatsApp pay slips."
        actions = [_build_payslip_whatsapp(w) for w in ranked_w[:3]]
        return DailyChatParseResponse(
            intent="QA_ANSWER",
            reply_text=reply,
            spoken_text=spoken,
            whatsapp_actions=actions,
            metrics={"totalNetPayrollPkr": total_net},
        )

    # 4. At-Risk Orders Q&A
    if any(k in lower for k in ("at risk", "delayed", "penalty", "urgent order", "which order", "late")):
        risky = [o for o in snapshot.orders if o.status in ("AT_RISK", "DELAYED")]
        if not risky:
            reply = (
                "Sab orders waqt par chal rahe hain, koi penalty risk nahi hai."
                if roman_urdu
                else "All active orders are ON TRACK with PKR 0 penalty exposure right now."
            )
            return DailyChatParseResponse(
                intent="QA_ANSWER",
                reply_text=reply,
                spoken_text=reply,
                whatsapp_actions=[],
                metrics={"riskyOrders": 0},
            )
        lines = [
            f"• {o.order_code} ({o.client_name}): {o.completed_qty}/{o.total_qty} pcs — PKR {o.late_penalty_pkr:,} penalty at risk"
            for o in risky
        ]
        reply = (
            f"{len(risky)} order(s) risk par hain (PKR {snapshot.pkr_at_risk:,} penalty risk):\n" + "\n".join(lines)
            if roman_urdu
            else f"{len(risky)} order(s) need attention (PKR {snapshot.pkr_at_risk:,} at risk):\n" + "\n".join(lines)
        )
        return DailyChatParseResponse(
            intent="QA_ANSWER",
            reply_text=reply,
            spoken_text=_to_spoken(reply),
            whatsapp_actions=[],
            metrics={"riskyOrders": len(risky), "pkrAtRisk": snapshot.pkr_at_risk},
        )

    return None


def _llm_extract_proposal(
    text: str,
    snapshot: WorkshopStateSnapshot,
    bedrock_client: BedrockClient,
) -> dict[str, Any] | None:
    worker_names = ", ".join(f"{w.name} ({w.worker_id})" for w in snapshot.workers)
    client_names = ", ".join(c.client_name for c in snapshot.client_receivables)
    system_prompt = (
        "You are an accounting parser for a Pakistani garment workshop (Karkhana Pulse). "
        "Parse the owner's English or Roman-Urdu message into strict JSON with keys: "
        '{"entryType": "CREDIT_SALE"|"CASH_SALE"|"EXPENSE"|"PAYMENT_RECEIVED"|"WORKER_ADVANCE", '
        '"partyName": string, "amountPkr": integer, "category": string, "itemSummary": string, "note": string}. '
        f"Known workers: {worker_names}. Known clients: {client_names}. Return ONLY valid JSON."
    )
    try:
        raw = bedrock_client.converse_text(system_prompt=system_prompt, user_text=text, max_tokens=300)
        if not raw:
            return None
        start, end = raw.find("{"), raw.rfind("}")
        if start == -1 or end == -1:
            return None
        parsed = json.loads(raw[start : end + 1])
        if isinstance(parsed, dict) and parsed.get("amountPkr"):
            return parsed
    except Exception:
        return None
    return None


def parse_daily_chat_message(
    text: str,
    snapshot: WorkshopStateSnapshot,
    app_settings: Settings | None = None,
    bedrock_client: BedrockClient | None = None,
    language: str = "auto",
    transcript: str | None = None,
) -> DailyChatParseResponse:
    """Parse an owner chat/voice message into a live Q&A answer or Confirm/Edit/Cancel proposal."""
    clean = text.strip()
    if not clean:
        raise ValueError("Please type or speak a message or question.")

    roman_urdu = _is_roman_urdu(clean, language)

    # 1. Check Business Q&A first
    qa = _try_qa_answer(clean, snapshot, roman_urdu=roman_urdu)
    if qa is not None:
        qa.transcript = transcript
        return qa

    cfg = app_settings or default_settings
    lower = clean.lower()

    # 2. Try heuristic classification + optional Bedrock Nova 2 Lite refinement
    amount = _extract_amount(clean)
    worker_id, worker_name = _match_worker(clean, snapshot)
    client = _match_client(clean, snapshot)

    entry_type: str = "EXPENSE"
    party_name = ""
    category = "General"
    item_summary = clean
    phone_synthetic: str | None = None

    if any(k in lower for k in ("advance", "peshgi", "udhar worker", "loan")) or (
        worker_id and any(k in lower for k in ("gave", "diya", "paid", "cash"))
    ):
        entry_type = "WORKER_ADVANCE"
        party_name = worker_name or "Workshop Karigar"
        category = "Payroll Advance"
        item_summary = f"Mid-week cash advance to {party_name}"
        w_obj = next((w for w in snapshot.workers if w.worker_id == worker_id), None)
        phone_synthetic = w_obj.phone_synthetic if w_obj else None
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
        phone_synthetic = client.phone_synthetic if client else None
    elif any(k in lower for k in ("cash sale", "sold cash", "nagad", "cash")):
        entry_type = "CASH_SALE"
        party_name = client.client_name if client else "Walk-in Buyer"
        category = "Cash Sale"
        phone_synthetic = client.phone_synthetic if client else None
    else:
        entry_type = "EXPENSE"
        category = (
            "Utilities & Fuel"
            if any(k in lower for k in ("diesel", "petrol", "fuel", "bijli", "electric", "gas", "generator"))
            else "Workshop Expense"
        )
        party_name = "Workshop Petty Cash"

    # Refine with Bedrock Nova 2 Lite if running in bedrock mode and party/amount unclear
    if cfg.LLM_MODE == "bedrock" and bedrock_client is not None and (amount is None or party_name in ("Export Buyer", "Walk-in Client", "Workshop Petty Cash")):
        llm_data = _llm_extract_proposal(clean, snapshot, bedrock_client)
        if llm_data:
            if llm_data.get("entryType") in ("CREDIT_SALE", "CASH_SALE", "EXPENSE", "PAYMENT_RECEIVED", "WORKER_ADVANCE"):
                entry_type = llm_data["entryType"]
            if llm_data.get("partyName"):
                party_name = str(llm_data["partyName"]).strip()
            if amount is None and llm_data.get("amountPkr"):
                amount = int(llm_data["amountPkr"])
            if llm_data.get("category"):
                category = str(llm_data["category"]).strip()
            if llm_data.get("itemSummary"):
                item_summary = str(llm_data["itemSummary"]).strip()

    if amount is None or amount <= 0:
        help_reply = (
            "Mujhe PKR mein raqam samajh nahi aayi. Aise bolein ya likhein:\n"
            '• "Al-Rehman Exports ko 48,000 ka udhaar maal diya"\n'
            '• "Generator diesel ke 3,500 diye"\n'
            '• "Bilal ko 1,500 peshgi di"\n'
            '• "Aaj ka net munafa kitna hai?" ya "Sab se zyada udhaar kis ke zimme hai?"'
            if roman_urdu
            else (
                "I didn't catch an amount in PKR. Try saying or typing:\n"
                '• "Sold 40 polo shirts to Al-Rehman Exports on credit for 48,000"\n'
                '• "Paid 3,500 for generator diesel"\n'
                '• "Gave Bilal 1,500 advance"\n'
                '• "What is my true net profit today?" or "Who owes me the most?"'
            )
        )
        return DailyChatParseResponse(
            intent="QA_ANSWER",
            transcript=transcript,
            reply_text=help_reply,
            spoken_text=_to_spoken(help_reply),
            whatsapp_actions=[],
            metrics={},
        )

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

    proposal = DailyChatProposal(
        proposal_id=f"prop-{uuid4().hex[:8]}",
        entry_type=entry_type,  # type: ignore[arg-type]
        party_name=party_name,
        amount_pkr=amount,
        category=category,
        item_summary=item_summary[:140],
        order_code=client.last_order_code if client else None,
        worker_id=worker_id,
        phone_synthetic=phone_synthetic,
        note=clean,
        summary_text=f"{label_map[entry_type]} · {party_name} · PKR {amount:,}",
        impact_preview=impact_map[entry_type],
    )
    if roman_urdu:
        reply_text = (
            f"{label_map[entry_type]} — PKR {amount:,} ({party_name}) record karne ke liye tayyar hai. "
            "Confirm, Edit ya Cancel dabayein — aap ke confirm karne se pehle khata update nahi hoga."
        )
        spoken_text = (
            f"{party_name} ke liye {amount} rupay ki {label_map[entry_type]} entry tayyar hai. "
            "Baraye meherbani screen par Confirm, Edit ya Cancel dabayein."
        )
    else:
        reply_text = (
            f"Ready to record {label_map[entry_type]} of PKR {amount:,} ({party_name}). "
            "Review below and tap Confirm, Edit, or Cancel — nothing is saved until you confirm."
        )
        spoken_text = (
            f"Ready to record {label_map[entry_type]} of {amount} rupees for {party_name}. "
            "Please tap Confirm, Edit, or Cancel on screen."
        )

    return DailyChatParseResponse(
        intent="PROPOSAL",
        transcript=transcript,
        reply_text=reply_text,
        spoken_text=spoken_text,
        proposal=proposal,
        whatsapp_actions=[],
        metrics={},
    )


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

    # Match or create ClientReceivable for sales / recoveries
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
        actions.append(_build_daily_summary_whatsapp(snapshot, _compute_profit_metrics(snapshot)))

    return entry, reply, actions
