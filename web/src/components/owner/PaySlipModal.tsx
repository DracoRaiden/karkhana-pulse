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
  const date = Number.isNaN(parsed) ? new Date("2026-12-18T10:00:00+05:00") : new Date(parsed);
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
      ...(overtimeBonusPkr > 0
        ? [
            `• Approved Overtime / Bonus: *+${formatPkr(overtimeBonusPkr)}* (Rate ${formatPkr(worker.overtimeHourlyPkr)}/hr)`,
          ]
        : []),
      ...(approvedDeductionPkr > 0
        ? [`• Owner-Approved Deduction: *-${formatPkr(approvedDeductionPkr)}*`]
        : []),
      ...(worker.pendingReworkHoldPkr > 0
        ? [
            `• Rework Review Hold: *${formatPkr(worker.pendingReworkHoldPkr)}* _(Pending Owner Review — Aap ki mazdoori se kata nahi gaya)_`,
          ]
        : [
            `• Rework Review Hold: *PKR 0* _(Koi katoti nahi)_`,
          ]),
      "────────────────────",
      `*Aaj ki Kul Mazdoori (Net Payable): ${formatPkr(worker.accruedWagePkr)}*`,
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
      ...(overtimeBonusPkr > 0
        ? [
            `• Approved Overtime / Bonus: *+${formatPkr(overtimeBonusPkr)}* (${formatPkr(worker.overtimeHourlyPkr)}/hr)`,
          ]
        : []),
      ...(approvedDeductionPkr > 0
        ? [`• Owner-Approved Deduction: *-${formatPkr(approvedDeductionPkr)}*`]
        : []),
      ...(worker.pendingReworkHoldPkr > 0
        ? [
            `• Rework Hold: *${formatPkr(worker.pendingReworkHoldPkr)}* _(Pending Review — Not Deducted)_`,
          ]
        : [`• Rework Hold: *PKR 0* _(No pending holds)_`]),
      "────────────────────",
      `*Net Payable Today: ${formatPkr(worker.accruedWagePkr)}*`,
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
      // Fallback copy for non-HTTPS local preview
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="payslip-modal-title"
      onClick={onClose}
    >
      <div
        className="animate-fade-up w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700">
              <MessageCircle className="h-3.5 w-3.5" />
              <span>WhatsApp Pay Slip Preview</span>
            </div>
            <h2
              id="payslip-modal-title"
              className="mt-0.5 text-base font-bold tracking-tight text-slate-900"
            >
              {worker.name} · {worker.workerId}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
            aria-label="Close pay slip modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5">
          {/* Language Switcher */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-500">
              Message Language
            </span>
            <div
              role="tablist"
              aria-label="Pay slip language"
              className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={lang === "romanUrdu"}
                onClick={() => setLang("romanUrdu")}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                  lang === "romanUrdu"
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Roman Urdu
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={lang === "en"}
                onClick={() => setLang("en")}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                  lang === "en"
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                English
              </button>
            </div>
          </div>

          {/* WhatsApp-Styled Slip Card */}
          <div className="mt-3.5 overflow-hidden rounded-2xl border border-emerald-200/90 bg-emerald-50/45 shadow-2xs">
            <div className="border-b border-emerald-200/80 bg-emerald-700 px-4 py-3 text-white">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-100">
                Al-Faisal Stitching &amp; Export Workshop — Synthetic Data
              </p>
              <div className="mt-1 flex items-center justify-between gap-2">
                <p className="text-sm font-bold">
                  {lang === "romanUrdu"
                    ? "Rozana Mazdoori Pay Slip"
                    : "Daily Piece-Rate Pay Slip"}
                </p>
                <span className="font-mono text-[11px] text-emerald-100 tabular-nums">
                  {slipData.dateLabel}
                </span>
              </div>
            </div>

            <div className="space-y-3 p-4">
              {/* Worker Meta */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-200/60 pb-2.5 text-xs">
                <div>
                  <p className="font-bold text-slate-900">{worker.name}</p>
                  <p className="text-[11px] text-slate-600">
                    {worker.role} ·{" "}
                    <span className="font-mono font-semibold text-slate-700">
                      {worker.station}
                    </span>
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] text-slate-600 tabular-nums">
                  <Phone className="h-3 w-3 text-slate-400" />
                  {worker.phoneSynthetic}
                </span>
              </div>

              {/* Line-Item Math */}
              <dl className="space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-600">
                    {lang === "romanUrdu"
                      ? "Mukammal Pieces"
                      : "Pieces Completed"}{" "}
                    <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                      ({worker.piecesCompletedToday} ×{" "}
                      {formatPkr(worker.pieceRatePkr)})
                    </span>
                  </dt>
                  <dd className="font-mono font-semibold text-slate-900 tabular-nums">
                    {formatPkr(slipData.basePiecePay)}
                  </dd>
                </div>

                {slipData.overtimeBonusPkr > 0 && (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-emerald-800">
                      {lang === "romanUrdu"
                        ? "Approved Overtime / Bonus"
                        : "Approved Overtime / Bonus"}
                    </dt>
                    <dd className="font-mono font-semibold text-emerald-700 tabular-nums">
                      +{formatPkr(slipData.overtimeBonusPkr)}
                    </dd>
                  </div>
                )}

                {slipData.approvedDeductionPkr > 0 && (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-rose-700">
                      {lang === "romanUrdu"
                        ? "Owner-Approved Deduction"
                        : "Owner-Approved Deduction"}
                    </dt>
                    <dd className="font-mono font-semibold text-rose-700 tabular-nums">
                      -{formatPkr(slipData.approvedDeductionPkr)}
                    </dd>
                  </div>
                )}

                <div className="flex items-start justify-between gap-2 rounded-lg border border-amber-200/80 bg-amber-50/75 px-2.5 py-2">
                  <dt className="text-[11px] text-amber-900">
                    <span className="font-semibold">
                      {lang === "romanUrdu"
                        ? "Rework Review Hold"
                        : "Pending Rework Hold"}
                    </span>
                    <span className="block text-[10px] text-amber-700">
                      {lang === "romanUrdu"
                        ? "Pending Review — Mazdoori se kata nahi gaya"
                        : "Pending Review — Not Deducted"}
                    </span>
                  </dt>
                  <dd className="font-mono text-xs font-bold text-amber-800 tabular-nums">
                    {formatPkr(worker.pendingReworkHoldPkr)}
                  </dd>
                </div>
              </dl>

              {/* Net Payable */}
              <div className="flex items-center justify-between border-t border-emerald-200/80 pt-3">
                <div>
                  <p className="text-xs font-bold text-slate-900">
                    {lang === "romanUrdu"
                      ? "Aaj ki Kul Mazdoori (Net Payable)"
                      : "Net Payable Today"}
                  </p>
                  <p className="inline-flex items-center gap-1 text-[10px] text-emerald-700">
                    <ShieldCheck className="h-3 w-3" />
                    <span>Fair Worker Guardrail Protected</span>
                  </p>
                </div>
                <span className="font-mono text-xl font-extrabold text-emerald-700 tabular-nums">
                  {formatPkr(worker.accruedWagePkr)}
                </span>
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="mt-4 flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4" />
                  <span>Copied for WhatsApp!</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  <span>Copy for WhatsApp</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-10 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
