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
  CUTTING: "border-[#E2DFD7] bg-[#F7F6F2] text-[#374151]",
  STITCHING: "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]",
  QC: "border-[#FDE68A] bg-[#FEF3C7] text-[#B45309]",
  DISPATCH: "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]",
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
    if (
      typeof payloadWorkerId === "string" &&
      payloadWorkerId === worker.workerId
    ) {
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
    if (
      typeof payloadSku === "string" &&
      payloadSku.toUpperCase() === item.sku.toUpperCase()
    ) {
      return true;
    }
    return card.title.toUpperCase().includes(item.sku.toUpperCase());
  });
}

function formatQty(qty: number, unit: string): string {
  const shortUnit =
    unit === "meters" ? "m" : unit === "pieces" ? " pcs" : ` ${unit}`;
  const formatted = Number.isInteger(qty)
    ? String(qty)
    : qty.toFixed(2).replace(/0$/, "");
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
    const totalAccruedWages = workers.reduce(
      (sum, w) => sum + w.accruedWagePkr,
      0,
    );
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
    <div className="mt-6 space-y-6">
      {/* Top KPI Row */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-[#E2DFD7] bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-[#4B5563]">
              Total Accrued Wages Today
            </p>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#065F46] ring-1 ring-[#A7F3D0]">
              <Wallet className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-2xl font-extrabold tracking-tight text-[#111827] tabular-nums sm:text-[28px]">
            {formatPkr(metrics.totalAccruedWages)}
          </p>
          <p className="mt-1.5 text-sm text-[#4B5563]">
            {metrics.availableCount}/{workers.length} karigars active on floor
          </p>
        </div>

        <div
          className={`rounded-2xl border p-5 shadow-xs ${
            metrics.totalPendingHolds > 0
              ? "border-[#FDE68A] bg-[#FEF3C7]/65"
              : "border-[#E2DFD7] bg-white"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <p
              className={`text-sm font-semibold ${
                metrics.totalPendingHolds > 0
                  ? "text-[#92400E]"
                  : "text-[#4B5563]"
              }`}
            >
              Pending Rework Holds
            </p>
            <span
              className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                metrics.totalPendingHolds > 0
                  ? "bg-white text-[#B45309] ring-1 ring-[#FDE68A]"
                  : "bg-[#F7F6F2] text-[#4B5563] ring-1 ring-[#E2DFD7]"
              }`}
            >
              <ShieldAlert className="h-4 w-4" />
            </span>
          </div>
          <p
            className={`mt-3 font-mono text-2xl font-extrabold tracking-tight tabular-nums sm:text-[28px] ${
              metrics.totalPendingHolds > 0
                ? "text-[#B45309]"
                : "text-[#111827]"
            }`}
          >
            {formatPkr(metrics.totalPendingHolds)}
          </p>
          <p
            className={`mt-1.5 text-sm ${
              metrics.totalPendingHolds > 0
                ? "text-[#92400E]"
                : "text-[#4B5563]"
            }`}
          >
            {metrics.totalPendingHolds > 0
              ? "Held for owner review — accrued pay untouched"
              : "No disputed rework deductions pending"}
          </p>
        </div>

        <div
          className={`rounded-2xl border p-5 shadow-xs ${
            metrics.lowStockCount > 0
              ? "border-[#FECDD3] bg-[#FFF1F2]"
              : "border-[#E2DFD7] bg-white"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <p
              className={`text-sm font-semibold ${
                metrics.lowStockCount > 0 ? "text-[#BE123C]" : "text-[#4B5563]"
              }`}
            >
              Low-Stock SKUs
            </p>
            <span
              className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                metrics.lowStockCount > 0
                  ? "bg-white text-[#BE123C] ring-1 ring-[#FECDD3]"
                  : "bg-[#F7F6F2] text-[#4B5563] ring-1 ring-[#E2DFD7]"
              }`}
            >
              <Boxes className="h-4 w-4" />
            </span>
          </div>
          <p
            className={`mt-3 font-mono text-2xl font-extrabold tracking-tight tabular-nums sm:text-[28px] ${
              metrics.lowStockCount > 0 ? "text-[#BE123C]" : "text-[#111827]"
            }`}
          >
            {metrics.lowStockCount}
            <span className="ml-1 text-base font-semibold text-[#4B5563]">
              / {stock.length}
            </span>
          </p>
          <p
            className={`mt-1.5 text-sm ${
              metrics.lowStockCount > 0 ? "text-[#9F1239]" : "text-[#4B5563]"
            }`}
          >
            {metrics.lowStockCount > 0
              ? "Below threshold — restock PO ready"
              : "All fabrics & trims above threshold"}
          </p>
        </div>
      </section>

      {/* Section 1: Karigar Piece-Rate Ledger */}
      <section className="overflow-hidden rounded-2xl border border-[#E2DFD7] bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2DFD7] px-6 py-5">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#065F46] text-white">
              <Users className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-lg font-bold tracking-tight text-[#111827]">
                Karigar Piece-Rate Ledger
              </h2>
              <p className="text-sm text-[#4B5563]">
                Live daily piece-rate wages with Fair Worker Guardrail (never
                auto-deducted)
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-3.5 py-1 text-sm font-semibold text-[#065F46]">
            <ShieldCheck className="h-4 w-4" />
            <span>Zero Auto-Docking Enforced</span>
          </span>
        </div>

        {/* Desktop Table */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-[#E2DFD7] bg-[#F7F6F2] text-sm font-semibold text-[#4B5563]">
                <th className="px-6 py-3.5">Karigar</th>
                <th className="px-4 py-3.5">Station</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5 text-right">Pieces</th>
                <th className="px-4 py-3.5 text-right">Rate</th>
                <th className="px-4 py-3.5 text-right">Accrued Today</th>
                <th className="px-4 py-3.5">Rework Hold</th>
                <th className="px-6 py-3.5 text-right">Pay Slip</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE4] text-base">
              {workers.map((worker) => {
                const matchingWageCard = findMatchingWageApproval(
                  worker,
                  pendingApprovals,
                );
                const hasHold = worker.pendingReworkHoldPkr > 0;
                return (
                  <tr
                    key={worker.workerId}
                    className={`transition-colors hover:bg-[#F7F6F2]/70 ${
                      hasHold ? "bg-[#FEF3C7]/30" : ""
                    }`}
                  >
                    <td className="px-6 py-4">
                      <div className="font-bold text-[#111827]">
                        {worker.name}
                      </div>
                      <div className="mt-0.5 text-sm text-[#4B5563]">
                        {worker.role} ·{" "}
                        <span className="font-mono">{worker.workerId}</span>
                      </div>
                    </td>
                    <td className="px-4 py-4">
                      <span
                        className={`inline-flex rounded-lg border px-2.5 py-1 font-mono text-sm font-semibold ${STATION_BADGE_CLS[worker.station]}`}
                      >
                        {worker.station}
                      </span>
                    </td>
                    <td className="px-4 py-4">
                      {worker.isAvailable ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-0.5 text-sm font-semibold text-[#047857]">
                          <span className="h-2 w-2 rounded-full bg-[#047857]" />
                          Available
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FECDD3] bg-[#FFF1F2] px-3 py-0.5 text-sm font-semibold text-[#BE123C]">
                          <span className="h-2 w-2 rounded-full bg-[#BE123C]" />
                          Absent
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-4 text-right font-mono font-semibold text-[#111827] tabular-nums">
                      {worker.piecesCompletedToday}
                    </td>
                    <td className="px-4 py-4 text-right font-mono text-[#374151] tabular-nums">
                      {formatPkr(worker.pieceRatePkr)}
                    </td>
                    <td className="px-4 py-4 text-right font-mono text-base font-extrabold text-[#047857] tabular-nums">
                      {formatPkr(worker.accruedWagePkr)}
                    </td>
                    <td className="px-4 py-4">
                      {hasHold ? (
                        <div className="flex flex-col items-start gap-2">
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FDE68A] bg-[#FEF3C7] px-3 py-0.5 font-mono text-sm font-bold text-[#B45309] tabular-nums">
                            <AlertTriangle className="h-4 w-4 shrink-0" />
                            {formatPkr(worker.pendingReworkHoldPkr)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              onReviewApproval(matchingWageCard?.approvalId)
                            }
                            className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-[#FDE68A] bg-white px-3 text-sm font-semibold text-[#B45309] transition-colors hover:bg-[#FEF3C7] cursor-pointer"
                          >
                            <span>Review Hold</span>
                            <ArrowUpRight className="h-4 w-4" />
                          </button>
                        </div>
                      ) : (
                        <span className="font-mono text-sm text-[#4B5563] tabular-nums">
                          PKR 0
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedWorker(worker)}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#E2DFD7] bg-white px-3.5 text-sm font-semibold text-[#111827] transition-colors hover:border-[#065F46]/40 hover:bg-[#ECFDF5] hover:text-[#065F46] cursor-pointer"
                      >
                        <ReceiptText className="h-4 w-4 text-[#065F46]" />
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
        <div className="divide-y divide-[#EFECE4] md:hidden">
          {workers.map((worker) => {
            const matchingWageCard = findMatchingWageApproval(
              worker,
              pendingApprovals,
            );
            const hasHold = worker.pendingReworkHoldPkr > 0;
            return (
              <div
                key={worker.workerId}
                className={`p-5 ${hasHold ? "bg-[#FEF3C7]/35" : ""}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-[#111827]">
                      {worker.name}
                    </h3>
                    <p className="mt-0.5 text-sm text-[#4B5563]">
                      {worker.role} · {worker.station}
                    </p>
                  </div>

                  {worker.isAvailable ? (
                    <span className="rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-0.5 text-sm font-semibold text-[#047857]">
                      Available
                    </span>
                  ) : (
                    <span className="rounded-full border border-[#FECDD3] bg-[#FFF1F2] px-3 py-0.5 text-sm font-semibold text-[#BE123C]">
                      Absent
                    </span>
                  )}
                </div>

                <div className="mt-3.5 grid grid-cols-3 gap-2 rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] p-3 text-center">
                  <div>
                    <p className="text-sm text-[#4B5563]">Pieces</p>
                    <p className="mt-0.5 font-mono text-base font-bold text-[#111827] tabular-nums">
                      {worker.piecesCompletedToday}
                    </p>
                  </div>
                  <div>
                    <p className="text-sm text-[#4B5563]">Rate</p>
                    <p className="mt-0.5 font-mono text-base font-semibold text-[#374151] tabular-nums">
                      {formatPkr(worker.pieceRatePkr)}
                    </p>
                  </div>
                  <div>
                    <p className="text-sm font-medium text-[#047857]">Accrued</p>
                    <p className="mt-0.5 font-mono text-base font-extrabold text-[#047857] tabular-nums">
                      {formatPkr(worker.accruedWagePkr)}
                    </p>
                  </div>
                </div>

                {hasHold && (
                  <div className="mt-3 rounded-xl border border-[#FDE68A] bg-[#FEF3C7] p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-mono text-sm font-bold text-[#B45309] tabular-nums">
                        <AlertTriangle className="h-4 w-4" />
                        Hold: {formatPkr(worker.pendingReworkHoldPkr)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onReviewApproval(matchingWageCard?.approvalId)
                        }
                        className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-[#FDE68A] bg-white px-3 text-sm font-semibold text-[#B45309] cursor-pointer"
                      >
                        <span>Review Hold</span>
                        <ArrowUpRight className="h-4 w-4" />
                      </button>
                    </div>
                    <p className="mt-1.5 text-sm text-[#92400E]">
                      Held pending owner review — accrued pay untouched
                    </p>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setSelectedWorker(worker)}
                  className="mt-3.5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-[#E2DFD7] bg-white text-base font-semibold text-[#111827] hover:bg-[#F7F6F2] cursor-pointer"
                >
                  <ReceiptText className="h-5 w-5 text-[#065F46]" />
                  <span>Preview WhatsApp Pay Slip</span>
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Section 2: Raw Material Stock Monitor */}
      <section className="rounded-2xl border border-[#E2DFD7] bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFECE4] pb-5">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#065F46] ring-1 ring-[#A7F3D0]">
              <Boxes className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-lg font-bold tracking-tight text-[#111827]">
                Raw Material Stock Monitor
              </h2>
              <p className="text-sm text-[#4B5563]">
                Real-time fabric &amp; trims inventory with automatic scrap
                deduction and reorder triggers
              </p>
            </div>
          </div>
          <span className="font-mono text-sm font-semibold text-[#4B5563] tabular-nums">
            {stock.length} tracked SKUs
          </span>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {stock.map((item) => {
            const isLow = item.currentQty < item.reorderThreshold;
            const isNear =
              !isLow && item.currentQty <= item.reorderThreshold * 1.35;
            const gaugeMax = Math.max(
              item.reorderThreshold * 2,
              item.currentQty,
              1,
            );
            const fillPct = Math.min(
              100,
              Math.round((item.currentQty / gaugeMax) * 100),
            );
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
                className={`flex flex-col justify-between rounded-2xl border p-5 transition-colors ${
                  isLow
                    ? "border-[#FECDD3] bg-[#FFF1F2]"
                    : isNear
                      ? "border-[#FDE68A] bg-[#FEF3C7]/40"
                      : "border-[#E2DFD7] bg-[#F7F6F2]"
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-lg bg-[#111827] px-2.5 py-0.5 font-mono text-sm font-bold text-white">
                          {item.sku}
                        </span>
                        {isLow ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#FECDD3] bg-white px-2.5 py-0.5 text-sm font-bold text-[#BE123C]">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            <span>Low Stock</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 text-sm font-semibold text-[#047857]">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Healthy</span>
                          </span>
                        )}
                      </div>
                      <h3 className="mt-2.5 text-base font-bold leading-snug text-[#111827]">
                        {item.name}
                      </h3>
                    </div>

                    <div className="shrink-0 text-right">
                      <p className="font-mono text-sm font-bold text-[#111827] tabular-nums">
                        {formatPkr(item.unitCostPkr)}
                      </p>
                      <p className="text-sm text-[#4B5563]">
                        /{item.unit.replace(/s$/, "")}
                      </p>
                    </div>
                  </div>

                  {/* Gauge Bar */}
                  <div className="mt-4">
                    <div className="flex items-baseline justify-between text-sm">
                      <span
                        className={`font-mono font-bold tabular-nums ${
                          isLow ? "text-[#BE123C]" : "text-[#111827]"
                        }`}
                      >
                        {formatQty(item.currentQty, item.unit)}
                      </span>
                      <span className="font-mono text-sm text-[#4B5563] tabular-nums">
                        Min {formatQty(item.reorderThreshold, item.unit)}
                      </span>
                    </div>
                    <div className="relative mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#E2DFD7]">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          isLow
                            ? "bg-[#BE123C]"
                            : isNear
                              ? "bg-[#B45309]"
                              : "bg-[#047857]"
                        }`}
                        style={{ width: `${fillPct}%` }}
                      />
                      <div
                        className="absolute inset-y-0 w-0.5 bg-[#111827]/70"
                        style={{ left: `${thresholdPct}%` }}
                        title={`Reorder threshold: ${formatQty(item.reorderThreshold, item.unit)}`}
                      />
                    </div>
                  </div>

                  <p className="mt-3 truncate text-sm text-[#4B5563]">
                    Supplier:{" "}
                    <span className="font-semibold text-[#111827]">
                      {item.supplierName}
                    </span>
                  </p>
                </div>

                {isLow && (
                  <button
                    type="button"
                    onClick={() => onReviewApproval(matchingPo?.approvalId)}
                    className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#BE123C] px-4 text-base font-semibold text-white shadow-xs transition-colors hover:bg-[#9F1239] cursor-pointer"
                  >
                    <PackagePlus className="h-5 w-5" />
                    <span>
                      {matchingPo ? "Review Restock PO" : "Open Restock Queue"}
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
