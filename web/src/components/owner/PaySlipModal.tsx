"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  Copy,
  MessageCircle,
  Phone,
  ShieldCheck,
  X,
} from "lucide-react";
import type { Worker } from "@/types/contracts";
import { formatPkr } from "@/lib/format";

interface PaySlipModalProps {
  worker: Worker | null;
  referenceIso?: string;
  onClose: () => void;
  onCopied?: (workerName: string, lang: "romanUrdu" | "en") => void;
}

const pktDateFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Karachi",
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
});

function formatPktDate(iso?: string): string {
  const parsed = iso ? Date.parse(iso) : Number.NaN;
  const date = Number.isNaN(parsed)
    ? new Date("2026-12-18T10:00:00+05:00")
    : new Date(parsed);
  return pktDateFormatter.format(date);
}

export function PaySlipModal({
  worker,
  referenceIso,
  onClose,
  onCopied,
}: PaySlipModalProps) {
  const [lang, setLang] = useState<"romanUrdu" | "en">("romanUrdu");
  const [copied, setCopied] = useState<boolean>(false);

  useEffect(() => {
    if (!worker) return;
    setCopied(false);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [worker, onClose]);

  const slipData = useMemo(() => {
    if (!worker) return null;
    const basePiecePay = worker.piecesCompletedToday * worker.pieceRatePkr;
    const cashAdvancesPkr = worker.cashAdvancesPkr ?? 0;
    const netPayablePkr = Math.max(0, worker.accruedWagePkr - cashAdvancesPkr);
    const diff = worker.accruedWagePkr - basePiecePay;
    const overtimeBonusPkr = diff > 0 ? diff : 0;
    const approvedDeductionPkr = diff < 0 ? Math.abs(diff) : 0;
    const dateLabel = formatPktDate(referenceIso);

    const romanUrduText = [
      "*Al-Faisal Stitching & Export Workshop — Synthetic Data*",
      `*Rozana Mazdoori Pay Slip* (${dateLabel})`,
      "────────────────────",
      `*Karigar:* ${worker.name} (${worker.workerId})`,
      `*Station:* ${worker.station} · ${worker.role}`,
      `*Contact:* ${worker.phoneSynthetic}`,
      "────────────────────",
      `• Mukammal Pieces: *${worker.piecesCompletedToday} pcs × ${formatPkr(worker.pieceRatePkr)}* = ${formatPkr(basePiecePay)}`,
      ...((worker.hoursWorkedToday ?? 0) > 0
        ? [
            `• Verified Selfie Shift: *${worker.hoursWorkedToday}h* (${worker.overtimeHoursToday ?? 0}h OT) = ${formatPkr(worker.shiftWagePkr ?? 0)}`,
          ]
        : []),
      ...(overtimeBonusPkr > 0
        ? [
            `• Approved Overtime / Shift Wages: *+${formatPkr(overtimeBonusPkr)}* (Rate ${formatPkr(worker.overtimeHourlyPkr)}/hr)`,
          ]
        : []),
      ...(approvedDeductionPkr > 0
        ? [`• Management-Approved Deduction: *-${formatPkr(approvedDeductionPkr)}*`]
        : []),
      ...(cashAdvancesPkr > 0
        ? [`• Cash Advance Deducted (Peshgi): *-${formatPkr(cashAdvancesPkr)}*`]
        : []),
      ...(worker.pendingReworkHoldPkr > 0
        ? [
            `• Rework Review Hold: *${formatPkr(worker.pendingReworkHoldPkr)}* _(Pending Management Review — Aap ki mazdoori se kata nahi gaya)_`,
          ]
        : [`• Rework Review Hold: *PKR 0* _(Koi katoti nahi)_`]),
      "────────────────────",
      `*Aaj ki Kul Mazdoori (Net Payable): ${formatPkr(netPayablePkr)}*`,
      "_Generated via Karkhana Pulse Digital Twin_",
    ].join("\n");

    const englishText = [
      "*Al-Faisal Stitching & Export Workshop — Synthetic Data*",
      `*Daily Karigar Pay Slip* (${dateLabel})`,
      "────────────────────",
      `*Worker:* ${worker.name} (${worker.workerId})`,
      `*Station:* ${worker.station} · ${worker.role}`,
      `*Phone:* ${worker.phoneSynthetic}`,
      "────────────────────",
      `• Completed Pieces: *${worker.piecesCompletedToday} pcs × ${formatPkr(worker.pieceRatePkr)}* = ${formatPkr(basePiecePay)}`,
      ...((worker.hoursWorkedToday ?? 0) > 0
        ? [
            `• Verified Selfie Shift: *${worker.hoursWorkedToday}h* (${worker.overtimeHoursToday ?? 0}h OT) = ${formatPkr(worker.shiftWagePkr ?? 0)}`,
          ]
        : []),
      ...(overtimeBonusPkr > 0
        ? [
            `• Approved Overtime / Shift Wages: *+${formatPkr(overtimeBonusPkr)}* (${formatPkr(worker.overtimeHourlyPkr)}/hr)`,
          ]
        : []),
      ...(approvedDeductionPkr > 0
        ? [`• Management-Approved Deduction: *-${formatPkr(approvedDeductionPkr)}*`]
        : []),
      ...(cashAdvancesPkr > 0
        ? [`• Cash Advance Deducted: *-${formatPkr(cashAdvancesPkr)}*`]
        : []),
      ...(worker.pendingReworkHoldPkr > 0
        ? [
            `• Rework Hold: *${formatPkr(worker.pendingReworkHoldPkr)}* _(Pending Review — Not Deducted)_`,
          ]
        : [`• Rework Hold: *PKR 0* _(No pending holds)_`]),
      "────────────────────",
      `*Net Payable Today: ${formatPkr(netPayablePkr)}*`,
      "_Generated via Karkhana Pulse Digital Twin_",
    ].join("\n");

    return {
      basePiecePay,
      overtimeBonusPkr,
      approvedDeductionPkr,
      dateLabel,
      romanUrduText,
      englishText,
    };
  }, [worker, referenceIso]);

  if (!worker || !slipData) return null;

  const formattedText =
    lang === "romanUrdu" ? slipData.romanUrduText : slipData.englishText;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formattedText);
      setCopied(true);
      onCopied?.(worker.name, lang);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      const area = document.createElement("textarea");
      area.value = formattedText;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand("copy");
        setCopied(true);
        onCopied?.(worker.name, lang);
        setTimeout(() => setCopied(false), 2200);
      } finally {
        document.body.removeChild(area);
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="payslip-modal-title"
      onClick={onClose}
    >
      <div
        className="animate-fade-up w-full max-w-lg overflow-hidden rounded-3xl border border-[#E2DFD7] bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#E2DFD7] bg-[#F7F6F2] px-6 py-5">
          <div>
            <div className="flex items-center gap-2 text-sm font-bold text-[#065F46]">
              <MessageCircle className="h-4 w-4" />
              <span>WhatsApp Pay Slip Preview</span>
            </div>
            <h2
              id="payslip-modal-title"
              className="mt-1 text-xl font-bold tracking-tight text-[#111827]"
            >
              {worker.name} · {worker.workerId}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-[#4B5563] transition-colors hover:bg-white hover:text-[#111827] cursor-pointer"
            aria-label="Close pay slip modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6">
          {/* Language Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-semibold text-[#4B5563]">
              Message Language
            </span>
            <div
              role="tablist"
              aria-label="Pay slip language"
              className="inline-flex rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={lang === "romanUrdu"}
                onClick={() => setLang("romanUrdu")}
                className={`min-h-10 rounded-lg px-3.5 text-sm font-semibold transition-colors cursor-pointer ${
                  lang === "romanUrdu"
                    ? "bg-[#065F46] text-white"
                    : "text-[#374151] hover:text-[#111827]"
                }`}
              >
                Roman Urdu
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={lang === "en"}
                onClick={() => setLang("en")}
                className={`min-h-10 rounded-lg px-3.5 text-sm font-semibold transition-colors cursor-pointer ${
                  lang === "en"
                    ? "bg-[#065F46] text-white"
                    : "text-[#374151] hover:text-[#111827]"
                }`}
              >
                English
              </button>
            </div>
          </div>

          {/* WhatsApp-Styled Slip Card */}
          <div className="mt-4 overflow-hidden rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5]/60">
            <div className="border-b border-[#047857] bg-[#065F46] px-5 py-4 text-white">
              <p className="text-sm font-medium text-[#A7F3D0]">
                Al-Faisal Stitching Unit — Synthetic Data
              </p>
              <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                <p className="text-base font-bold">
                  {lang === "romanUrdu"
                    ? "Rozana Mazdoori Pay Slip"
                    : "Daily Piece-Rate Pay Slip"}
                </p>
                <span className="font-mono text-sm text-[#ECFDF5] tabular-nums">
                  {slipData.dateLabel}
                </span>
              </div>
            </div>

            <div className="space-y-4 p-5">
              {/* Worker Meta */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#A7F3D0] pb-3.5">
                <div>
                  <p className="text-base font-bold text-[#111827]">
                    {worker.name}
                  </p>
                  <p className="text-sm text-[#374151]">
                    {worker.role} ·{" "}
                    <span className="font-mono font-semibold">
                      {worker.station}
                    </span>
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2DFD7] bg-white px-3 py-1 font-mono text-sm text-[#374151] tabular-nums">
                  <Phone className="h-3.5 w-3.5 text-[#065F46]" />
                  {worker.phoneSynthetic}
                </span>
              </div>

              {/* Line-Item Math */}
              <dl className="space-y-3 text-base">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-[#374151]">
                    {lang === "romanUrdu"
                      ? "Mukammal Pieces"
                      : "Pieces Completed"}{" "}
                    <span className="font-mono text-sm text-[#4B5563] tabular-nums">
                      ({worker.piecesCompletedToday} ×{" "}
                      {formatPkr(worker.pieceRatePkr)})
                    </span>
                  </dt>
                  <dd className="font-mono font-semibold text-[#111827] tabular-nums">
                    {formatPkr(slipData.basePiecePay)}
                  </dd>
                </div>

                {slipData.overtimeBonusPkr > 0 && (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[#065F46]">Approved Overtime / Bonus</dt>
                    <dd className="font-mono font-semibold text-[#047857] tabular-nums">
                      +{formatPkr(slipData.overtimeBonusPkr)}
                    </dd>
                  </div>
                )}

                {slipData.approvedDeductionPkr > 0 && (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[#BE123C]">Management-Approved Deduction</dt>
                    <dd className="font-mono font-semibold text-[#BE123C] tabular-nums">
                      -{formatPkr(slipData.approvedDeductionPkr)}
                    </dd>
                  </div>
                )}

                <div className="flex items-start justify-between gap-2 rounded-xl border border-[#FDE68A] bg-[#FEF3C7] px-3.5 py-2.5">
                  <dt className="text-sm text-[#92400E]">
                    <span className="font-bold">
                      {lang === "romanUrdu"
                        ? "Rework Review Hold"
                        : "Pending Rework Hold"}
                    </span>
                    <span className="block text-sm text-[#78350F]">
                      {lang === "romanUrdu"
                        ? "Pending Review — Mazdoori se kata nahi gaya"
                        : "Pending Review — Not Deducted"}
                    </span>
                  </dt>
                  <dd className="font-mono text-base font-bold text-[#B45309] tabular-nums">
                    {formatPkr(worker.pendingReworkHoldPkr)}
                  </dd>
                </div>
              </dl>

              {/* Net Payable */}
              <div className="flex items-center justify-between border-t border-[#A7F3D0] pt-4">
                <div>
                  <p className="text-base font-bold text-[#111827]">
                    {lang === "romanUrdu"
                      ? "Aaj ki Kul Mazdoori"
                      : "Net Payable Today"}
                  </p>
                  <p className="inline-flex items-center gap-1 text-sm text-[#047857]">
                    <ShieldCheck className="h-4 w-4" />
                    <span>Fair Worker Guardrail Protected</span>
                  </p>
                </div>
                <span className="font-mono text-2xl font-extrabold text-[#047857] tabular-nums">
                  {formatPkr(worker.accruedWagePkr)}
                </span>
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#065F46] px-5 text-base font-semibold text-white shadow-xs transition-colors hover:bg-[#047857] cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="h-5 w-5" />
                  <span>Copied for WhatsApp!</span>
                </>
              ) : (
                <>
                  <Copy className="h-5 w-5" />
                  <span>Copy for WhatsApp</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[#E2DFD7] bg-white px-5 text-base font-semibold text-[#374151] hover:bg-[#F7F6F2] cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
