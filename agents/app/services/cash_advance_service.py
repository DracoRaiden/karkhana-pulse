"""Chat-Driven Cash Advance Deduction Service (Labor & Payroll).

Parses natural-language English & Roman-Urdu cash advance commands such as:
  - "Gave Bilal 1,500 advance"
  - "Bilal ko 1500 advance diya"
  - "Advance 2,000 to Master Tariq for transport"
and deducts the advance cleanly from the karigar's payroll record & WhatsApp pay slip.
"""

from __future__ import annotations

import re
from uuid import uuid4

from agents.app.services.state_repo import now_pkt_iso
from contracts.schemas import (
    CashAdvanceRecord,
    CashAdvanceRequest,
    Worker,
    WorkshopStateSnapshot,
)

ADVANCE_KEYWORD_RE = re.compile(
    r"\b(advance|peshgi|udhar|loan|cash\s+advance|de\s+diye|diya|gave)\b",
    re.IGNORECASE,
)
AMOUNT_RE = re.compile(r"(?:pkr|rs\.?)?\s*(\d{1,3}(?:,\d{3})+|\d{2,6})", re.IGNORECASE)


def record_cash_advance(
    req: CashAdvanceRequest,
    snapshot: WorkshopStateSnapshot,
) -> tuple[CashAdvanceRecord, Worker, int]:
    """Parse & apply a worker cash advance against `snapshot.workers`."""
    raw_text = (req.text or "").strip()
    worker: Worker | None = None

    if req.worker_id:
        worker = next(
            (w for w in snapshot.workers if w.worker_id.upper() == req.worker_id.strip().upper()),
            None,
        )

    if worker is None and raw_text:
        lower_text = raw_text.lower()
        # Sort longest name first so "Master Tariq" matches before "Tariq"
        for candidate in sorted(snapshot.workers, key=lambda w: len(w.name), reverse=True):
            c_lower = candidate.name.lower()
            parts = [p for p in c_lower.split() if len(p) >= 3]
            if c_lower in lower_text or any(re.search(rf"\b{re.escape(p)}\b", lower_text) for p in parts):
                worker = candidate
                break

    if worker is None:
        raise ValueError(
            "Could not identify which karigar received the cash advance. "
            "Example: 'Gave Bilal 1,500 advance'."
        )

    amount_pkr = req.amount_pkr
    if amount_pkr is None and raw_text:
        m = AMOUNT_RE.search(raw_text)
        if m:
            amount_pkr = int(m.group(1).replace(",", ""))

    if not amount_pkr or amount_pkr <= 0:
        raise ValueError(
            "Could not extract a valid PKR amount from your message. "
            "Example: 'Gave Bilal 1,500 advance'."
        )

    ts = now_pkt_iso()
    note = (req.note or "").strip() or raw_text or f"Cash advance PKR {amount_pkr:,}"

    worker.cash_advances_pkr += amount_pkr
    net_payable_pkr = max(0, worker.accrued_wage_pkr - worker.cash_advances_pkr)

    record = CashAdvanceRecord(
        advance_id=f"adv-{uuid4().hex[:8]}",
        worker_id=worker.worker_id,
        worker_name=worker.name,
        amount_pkr=amount_pkr,
        note=note,
        created_at=ts,
    )
    snapshot.cash_advances.insert(0, record)
    snapshot.cash_advances = snapshot.cash_advances[:30]
    snapshot.last_updated = ts
    return record, worker, net_payable_pkr
