"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Boxes,
  CheckCircle2,
  PackagePlus,
  ReceiptText,
  ShieldAlert,
  ShieldCheck,
  Users,
  Wallet,
} from "lucide-react";
import type {
  ApprovalCard,
  MaterialStock,
  ProductionStage,
  Worker,
} from "@/types/contracts";
import { formatPkr } from "@/lib/format";
import { PaySlipModal } from "@/components/owner/PaySlipModal";

const STATION_BADGE_CLS: Record<ProductionStage, string> = {
  CUTTING: "border-slate-200 bg-slate-100 text-slate-700",
  STITCHING: "border-indigo-200 bg-indigo-50 text-indigo-700",
  QC: "border-amber-200 bg-amber-50 text-amber-800",
  DISPATCH: "border-emerald-200 bg-emerald-50 text-emerald-700",
};

interface KarigarWagesStockPanelProps {
  workers: Worker[];
  stock: MaterialStock[];
  pendingApprovals: ApprovalCard[];
  referenceIso?: string;
  onReviewApproval: (approvalId?: string) => void;
  onPaySlipCopied?: (workerName: string, lang: "romanUrdu" | "en") => void;
}

function findMatchingWageApproval(
  worker: Worker,
  pendingApprovals: ApprovalCard[],
): ApprovalCard | undefined {
  return pendingApprovals.find((card) => {
    if (card.actionType !== "WORKER_WAGE_REVIEW") return false;
    const payloadWorkerId = card.proposedPayload?.workerId;
    if (typeof payloadWorkerId === "string" && payloadWorkerId === worker.workerId) {
      return true;
    }
    return card.title.toLowerCase().includes(worker.name.toLowerCase());
  });
}

function findMatchingSupplierPoApproval(
  item: MaterialStock,
  pendingApprovals: ApprovalCard[],
): ApprovalCard | undefined {
  return pendingApprovals.find((card) => {
    if (card.actionType !== "SUPPLIER_PO") return false;
    const payloadSku = card.proposedPayload?.sku;
    if (typeof payloadSku === "string" && payloadSku.toUpperCase() === item.sku.toUpperCase()) {
      return true;
    }
    return card.title.toUpperCase().includes(item.sku.toUpperCase());
  });
}

function formatQty(qty: number, unit: string): string {
  const shortUnit =
    unit === "meters" ? "m" : unit === "pieces" ? " pcs" : ` ${unit}`;
  const formatted = Number.isInteger(qty) ? String(qty) : qty.toFixed(2).replace(/0$/, "");
  return `${formatted}${shortUnit}`;
}

export function KarigarWagesStockPanel({
  workers,
  stock,
  pendingApprovals,
  referenceIso,
  onReviewApproval,
  onPaySlipCopied,
}: KarigarWagesStockPanelProps) {
  const [selectedWorker, setSelectedWorker] = useState<Worker | null>(null);

  const metrics = useMemo(() => {
    const totalAccruedWages = workers.reduce((sum, w) => sum + w.accruedWagePkr, 0);
    const totalPendingHolds = workers.reduce(
      (sum, w) => sum + w.pendingReworkHoldPkr,
      0,
    );
    const lowStockSkus = stock.filter((s) => s.currentQty < s.reorderThreshold);
    const availableCount = workers.filter((w) => w.isAvailable).length;
    return {
      totalAccruedWages,
      totalPendingHolds,
      lowStockCount: lowStockSkus.length,
      availableCount,
    };
  }, [workers, stock]);

  return (
    <div className="mt-5 space-y-5">
      {/* Top Mini-KPI Row */}
      <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-500">
              Total Accrued Wages Today
            </p>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <Wallet className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 font-mono text-2xl font-extrabold tracking-tight text-slate-900 tabular-nums">
            {formatPkr(metrics.totalAccruedWages)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {metrics.availableCount}/{workers.length} karigars active on floor
          </p>
        </div>

        <div
          className={`rounded-2xl border p-4 shadow-2xs ${
            metrics.totalPendingHolds > 0
              ? "border-amber-200 bg-amber-50/55"
              : "border-slate-200 bg-white"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <p
              className={`text-xs font-semibold ${
                metrics.totalPendingHolds > 0 ? "text-amber-900" : "text-slate-500"
              }`}
            >
              Pending Rework Holds
            </p>
            <span
              className={`flex h-8 w-8 items-center justify-center rounded-xl ${
                metrics.totalPendingHolds > 0
                  ? "bg-amber-100 text-amber-700"
                  : "bg-slate-100 text-slate-500"
              }`}
            >
              <ShieldAlert className="h-4 w-4" />
            </span>
          </div>
          <p
            className={`mt-2 font-mono text-2xl font-extrabold tracking-tight tabular-nums ${
              metrics.totalPendingHolds > 0 ? "text-amber-800" : "text-slate-900"
            }`}
          >
            {formatPkr(metrics.totalPendingHolds)}
          </p>
          <p
            className={`mt-1 text-[11px] ${
              metrics.totalPendingHolds > 0 ? "text-amber-800/90" : "text-slate-500"
            }`}
          >
            {metrics.totalPendingHolds > 0
              ? "Isolated for owner HITL review — accrued pay untouched"
              : "No disputed rework deductions pending"}
          </p>
        </div>

        <div
          className={`rounded-2xl border p-4 shadow-2xs ${
            metrics.lowStockCount > 0
              ? "border-rose-200 bg-rose-50/55"
              : "border-slate-200 bg-white"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <p
              className={`text-xs font-semibold ${
                metrics.lowStockCount > 0 ? "text-rose-900" : "text-slate-500"
              }`}
            >
              Low-Stock SKUs
            </p>
            <span
              className={`flex h-8 w-8 items-center justify-center rounded-xl ${
                metrics.lowStockCount > 0
                  ? "bg-rose-100 text-rose-600"
                  : "bg-slate-100 text-slate-500"
              }`}
            >
              <Boxes className="h-4 w-4" />
            </span>
          </div>
          <p
            className={`mt-2 font-mono text-2xl font-extrabold tracking-tight tabular-nums ${
              metrics.lowStockCount > 0 ? "text-rose-700" : "text-slate-900"
            }`}
          >
            {metrics.lowStockCount}
            <span className="ml-1 text-sm font-semibold text-slate-400">
              / {stock.length}
            </span>
          </p>
          <p
            className={`mt-1 text-[11px] ${
              metrics.lowStockCount > 0 ? "text-rose-700" : "text-slate-500"
            }`}
          >
            {metrics.lowStockCount > 0
              ? "Below reorder threshold — restock PO ready for review"
              : "All fabrics & trims above reorder threshold"}
          </p>
        </div>
      </section>

      {/* Section 1: Karigar Piece-Rate Ledger */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-900 text-white">
              <Users className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold tracking-tight text-slate-900">
                Karigar Piece-Rate Ledger
              </h2>
              <p className="text-[11px] text-slate-500">
                Live daily piece-rate wages with Fair Worker Guardrail (never
                auto-deducted on defect reports)
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Zero Auto-Docking Enforced</span>
          </span>
        </div>

        {/* Desktop Table */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="px-5 py-3">Karigar</th>
                <th className="px-4 py-3">Station</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Pieces Today</th>
                <th className="px-4 py-3 text-right">Piece Rate</th>
                <th className="px-4 py-3 text-right">Accrued Today</th>
                <th className="px-4 py-3">Rework Hold (HITL)</th>
                <th className="px-5 py-3 text-right">Pay Slip</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {workers.map((worker) => {
                const matchingWageCard = findMatchingWageApproval(
                  worker,
                  pendingApprovals,
                );
                const hasHold = worker.pendingReworkHoldPkr > 0;
                return (
                  <tr
                    key={worker.workerId}
                    className={`transition-colors hover:bg-slate-50/70 ${
                      hasHold ? "bg-amber-50/30" : ""
                    }`}
                  >
                    <td className="px-5 py-3.5">
                      <div className="font-bold text-slate-900">
                        {worker.name}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {worker.role} ·{" "}
                        <span className="font-mono">{worker.workerId}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold ${STATION_BADGE_CLS[worker.station]}`}
                      >
                        {worker.station}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      {worker.isAvailable ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                          Available
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                          <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                          Absent
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono font-semibold text-slate-800 tabular-nums">
                      {worker.piecesCompletedToday}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-slate-600 tabular-nums">
                      {formatPkr(worker.pieceRatePkr)}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-sm font-extrabold text-emerald-700 tabular-nums">
                      {formatPkr(worker.accruedWagePkr)}
                    </td>
                    <td className="px-4 py-3.5">
                      {hasHold ? (
                        <div className="flex flex-col items-start gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100/80 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-900 tabular-nums">
                            <AlertTriangle className="h-3 w-3 shrink-0 text-amber-700" />
                            {formatPkr(worker.pendingReworkHoldPkr)}
                          </span>
                          <span className="text-[10px] font-medium leading-snug text-amber-800">
                            Held pending owner HITL review — accrued pay
                            untouched
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              onReviewApproval(matchingWageCard?.approvalId)
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 shadow-2xs transition-colors hover:bg-amber-50 cursor-pointer"
                          >
                            <span>Review Hold</span>
                            <ArrowUpRight className="h-3 w-3" />
                          </button>
                        </div>
                      ) : (
                        <span className="font-mono text-xs text-slate-400 tabular-nums">
                          PKR 0
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedWorker(worker)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
                      >
                        <ReceiptText className="h-3.5 w-3.5 text-emerald-600" />
                        <span>Pay Slip</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile Cards */}
        <div className="divide-y divide-slate-100 md:hidden">
          {workers.map((worker) => {
            const matchingWageCard = findMatchingWageApproval(
              worker,
              pendingApprovals,
            );
            const hasHold = worker.pendingReworkHoldPkr > 0;
            return (
              <div
                key={worker.workerId}
                className={`p-4 ${hasHold ? "bg-amber-50/35" : ""}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="text-sm font-bold text-slate-900">
                        {worker.name}
                      </h3>
                      <span
                        className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-bold ${STATION_BADGE_CLS[worker.station]}`}
                      >
                        {worker.station}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {worker.role}
                    </p>
                  </div>

                  {worker.isAvailable ? (
                    <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                      Available
                    </span>
                  ) : (
                    <span className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                      Absent
                    </span>
                  )}
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 text-center">
                  <div>
                    <p className="text-[10px] text-slate-500">Pieces</p>
                    <p className="mt-0.5 font-mono text-xs font-bold text-slate-900 tabular-nums">
                      {worker.piecesCompletedToday}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-500">Rate</p>
                    <p className="mt-0.5 font-mono text-xs font-semibold text-slate-700 tabular-nums">
                      {formatPkr(worker.pieceRatePkr)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-emerald-700">Accrued</p>
                    <p className="mt-0.5 font-mono text-xs font-extrabold text-emerald-700 tabular-nums">
                      {formatPkr(worker.accruedWagePkr)}
                    </p>
                  </div>
                </div>

                {hasHold && (
                  <div className="mt-2.5 rounded-xl border border-amber-200 bg-amber-50 p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-amber-900 tabular-nums">
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-700" />
                        Hold: {formatPkr(worker.pendingReworkHoldPkr)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onReviewApproval(matchingWageCard?.approvalId)
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 cursor-pointer"
                      >
                        <span>Review Hold</span>
                        <ArrowUpRight className="h-3 w-3" />
                      </button>
                    </div>
                    <p className="mt-1 text-[10px] font-medium text-amber-800">
                      Held pending owner HITL review — accrued pay untouched
                    </p>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setSelectedWorker(worker)}
                  className="mt-3 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <ReceiptText className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Preview WhatsApp Pay Slip</span>
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Section 2: Raw Material Stock Monitor */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <Boxes className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold tracking-tight text-slate-900">
                Raw Material Stock Monitor
              </h2>
              <p className="text-[11px] text-slate-500">
                Real-time fabric &amp; trims inventory with automatic scrap
                deduction and reorder triggers
              </p>
            </div>
          </div>
          <span className="font-mono text-[11px] font-semibold text-slate-500 tabular-nums">
            {stock.length} tracked SKUs
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
          {stock.map((item) => {
            const isLow = item.currentQty < item.reorderThreshold;
            const isNear =
              !isLow && item.currentQty <= item.reorderThreshold * 1.35;
            const gaugeMax = Math.max(item.reorderThreshold * 2, item.currentQty, 1);
            const fillPct = Math.min(100, Math.round((item.currentQty / gaugeMax) * 100));
            const thresholdPct = Math.min(
              100,
              Math.round((item.reorderThreshold / gaugeMax) * 100),
            );
            const matchingPo = findMatchingSupplierPoApproval(
              item,
              pendingApprovals,
            );

            return (
              <article
                key={item.sku}
                className={`flex flex-col justify-between rounded-xl border p-4 transition-colors ${
                  isLow
                    ? "border-rose-200 bg-rose-50/45"
                    : isNear
                      ? "border-amber-200/80 bg-amber-50/25"
                      : "border-slate-200 bg-slate-50/40"
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="rounded-md bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                          {item.sku}
                        </span>
                        {isLow ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                            <AlertTriangle className="h-3 w-3" />
                            Below Threshold
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" />
                            Healthy
                          </span>
                        )}
                      </div>
                      <h3 className="mt-2 text-xs font-bold leading-snug text-slate-900">
                        {item.name}
                      </h3>
                    </div>

                    <div className="shrink-0 text-right">
                      <p className="font-mono text-[11px] font-bold text-slate-800 tabular-nums">
                        {formatPkr(item.unitCostPkr)}
                      </p>
                      <p className="text-[10px] text-slate-500">
                        per {item.unit.replace(/s$/, "")}
                      </p>
                    </div>
                  </div>

                  {/* Gauge Bar */}
                  <div className="mt-3.5">
                    <div className="flex items-baseline justify-between text-[11px]">
                      <span
                        className={`font-mono font-bold tabular-nums ${
                          isLow ? "text-rose-700" : "text-slate-900"
                        }`}
                      >
                        {formatQty(item.currentQty, item.unit)}
                      </span>
                      <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                        Reorder @ {formatQty(item.reorderThreshold, item.unit)}
                      </span>
                    </div>
                    <div className="relative mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-200/80">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          isLow
                            ? "bg-rose-500"
                            : isNear
                              ? "bg-amber-500"
                              : "bg-emerald-500"
                        }`}
                        style={{ width: `${fillPct}%` }}
                      />
                      <div
                        className="absolute inset-y-0 w-0.5 bg-slate-900/60"
                        style={{ left: `${thresholdPct}%` }}
                        title={`Reorder threshold: ${formatQty(item.reorderThreshold, item.unit)}`}
                      />
                    </div>
                  </div>

                  <p className="mt-2.5 truncate text-[11px] text-slate-500">
                    Supplier:{" "}
                    <span className="font-medium text-slate-700">
                      {item.supplierName}
                    </span>
                  </p>
                </div>

                {isLow && (
                  <button
                    type="button"
                    onClick={() => onReviewApproval(matchingPo?.approvalId)}
                    className="mt-3.5 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-rose-600 px-3 text-[11px] font-semibold text-white shadow-2xs transition-colors hover:bg-rose-700 cursor-pointer"
                  >
                    <PackagePlus className="h-3.5 w-3.5" />
                    <span>
                      {matchingPo
                        ? "Review Restock PO"
                        : "Open HITL Queue for Restock"}
                    </span>
                  </button>
                )}
              </article>
            );
          })}
        </div>
      </section>

      {/* Bilingual WhatsApp Pay Slip Modal */}
      <PaySlipModal
        worker={selectedWorker}
        referenceIso={referenceIso}
        onClose={() => setSelectedWorker(null)}
        onCopied={onPaySlipCopied}
      />
    </div>
  );
}
