"use client";

import React, { useMemo, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  PackagePlus,
  ReceiptText,
} from "lucide-react";
import type {
  ApprovalCard,
  MaterialStock,
  ProductionStage,
  Worker,
} from "@/types/contracts";
import { formatPkr } from "@/lib/format";
import { PaySlipModal } from "@/components/owner/PaySlipModal";
import { AnimatedNumber } from "@/components/motion/AnimatedNumber";
import {
  AnimatedSegmentedControl,
  type SegmentedOption,
} from "@/components/motion/AnimatedSegmentedControl";
import { useFinePointer } from "@/components/motion/useFinePointer";

type SubTab = "wages" | "stock";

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

const formatInt = (v: number) => `${Math.round(v)}`;

export function KarigarWagesStockPanel({
  workers,
  stock,
  pendingApprovals,
  referenceIso,
  onReviewApproval,
  onPaySlipCopied,
}: KarigarWagesStockPanelProps) {
  const prefersReducedMotion = useReducedMotion();
  const isFinePointer = useFinePointer();
  const [subTab, setSubTab] = useState<SubTab>("wages");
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
    const lowStockCount = stock.filter(
      (s) => s.currentQty < s.reorderThreshold,
    ).length;
    const availableCount = workers.filter((w) => w.isAvailable).length;
    return {
      totalAccruedWages,
      totalPendingHolds,
      lowStockCount,
      availableCount,
    };
  }, [workers, stock]);

  const subTabOptions = useMemo<SegmentedOption<SubTab>[]>(
    () => [
      {
        value: "wages",
        label: "Karigar Pay (Hisaab)",
        badge:
          metrics.totalPendingHolds > 0 ? (
            <span
              className={`h-2 w-2 rounded-full ${
                subTab === "wages" ? "bg-[#FDE68A]" : "bg-[#B45309]"
              }`}
            />
          ) : undefined,
      },
      {
        value: "stock",
        label: "Inventory",
        badge:
          metrics.lowStockCount > 0 ? (
            <span
              className={`rounded-full px-2 py-0.5 font-mono text-xs font-bold tabular-nums ${
                subTab === "stock"
                  ? "bg-white/20 text-white"
                  : "bg-[#FFF1F2] text-[#BE123C]"
              }`}
            >
              {metrics.lowStockCount} low
            </span>
          ) : undefined,
      },
    ],
    [metrics.totalPendingHolds, metrics.lowStockCount, subTab],
  );

  return (
    <div className="space-y-6">
      {/* Panel Header + Sub-Tab Switcher */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[28px] leading-tight font-semibold tracking-tight text-[#111827]">
            Wages &amp; Inventory
          </h1>
          <p className="mt-1.5 text-base text-[#374151]">
            {subTab === "wages"
              ? "Counts every stitched piece automatically. Mistakes never cut pay without management review."
              : "Live fabric and trim inventory with automatic scrap deductions and restock alerts."}
          </p>
        </div>

        <AnimatedSegmentedControl
          options={subTabOptions}
          value={subTab}
          onChange={setSubTab}
          layoutId="owner-wages-stock-subtab"
          ariaLabel="Karigar pay and inventory views"
          className="self-start sm:self-auto"
          buttonClassName="min-h-11 px-4 text-sm font-semibold sm:text-base"
        />
      </div>

      {/* SUB-TAB 1: Karigar Wages */}
      {subTab === "wages" && (
        <div className="space-y-5">
          {/* 2 Clean Mini Stats */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-[#E2DFD7] bg-white px-5 py-4.5 shadow-2xs">
              <p className="text-sm font-medium text-[#4B5563]">
                Total Accrued Wages
              </p>
              <p className="mt-2 font-mono text-[26px] leading-tight font-bold tracking-tight text-[#065F46] tabular-nums">
                <AnimatedNumber
                  value={metrics.totalAccruedWages}
                  format={formatPkr}
                />
              </p>
              <p className="mt-1 text-sm text-[#4B5563]">
                {metrics.availableCount} of {workers.length} karigars active
                today
              </p>
            </div>

            <div
              className={`rounded-2xl border px-5 py-4.5 shadow-2xs transition-colors ${
                metrics.totalPendingHolds > 0
                  ? "border-[#FDE68A] bg-[#FFFBEB]"
                  : "border-[#E2DFD7] bg-white"
              }`}
            >
              <p
                className={`text-sm font-medium ${
                  metrics.totalPendingHolds > 0
                    ? "text-[#92400E]"
                    : "text-[#4B5563]"
                }`}
              >
                Pending Rework Holds
              </p>
              <p
                className={`mt-2 font-mono text-[26px] leading-tight font-bold tracking-tight tabular-nums ${
                  metrics.totalPendingHolds > 0
                    ? "text-[#B45309]"
                    : "text-[#111827]"
                }`}
              >
                <AnimatedNumber
                  value={metrics.totalPendingHolds}
                  format={formatPkr}
                />
              </p>
              <p
                className={`mt-1 text-sm ${
                  metrics.totalPendingHolds > 0
                    ? "text-[#92400E]"
                    : "text-[#4B5563]"
                }`}
              >
                {metrics.totalPendingHolds > 0
                  ? "Waiting for management review — earned pay stays safe"
                  : "No pending rework holds"}
              </p>
            </div>
          </div>

          {/* Spacious Responsive Worker List */}
          <section className="overflow-hidden rounded-2xl border border-[#E2DFD7] bg-white shadow-2xs">
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#E2DFD7] bg-[#F7F6F2] text-sm font-semibold text-[#4B5563]">
                    <th className="px-6 py-3.5">Karigar</th>
                    <th className="px-4 py-3.5">Station</th>
                    <th className="px-4 py-3.5">Status</th>
                    <th className="px-4 py-3.5 text-right">Pieces</th>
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
                        className={`transition-colors hover:bg-[#F7F6F2]/80 ${
                          hasHold ? "bg-[#FFFBEB]/60" : ""
                        }`}
                      >
                        <td className="px-6 py-4">
                          <div className="font-semibold text-[#111827]">
                            {worker.name}
                          </div>
                          <div className="mt-0.5 text-sm text-[#4B5563]">
                            {worker.role} · {formatPkr(worker.pieceRatePkr)}/pc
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
                          <AnimatedNumber
                            value={worker.piecesCompletedToday}
                            format={formatInt}
                          />
                        </td>
                        <td className="px-4 py-4 text-right font-mono text-base font-bold text-[#065F46] tabular-nums">
                          <AnimatedNumber
                            value={worker.accruedWagePkr}
                            format={formatPkr}
                          />
                        </td>
                        <td className="px-4 py-4">
                          {hasHold ? (
                            <button
                              type="button"
                              onClick={() =>
                                onReviewApproval(matchingWageCard?.approvalId)
                              }
                              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#FDE68A] bg-[#FEF3C7] px-3 text-sm font-semibold text-[#92400E] transition-colors hover:bg-[#FDE68A]/70 cursor-pointer"
                            >
                              <AlertTriangle className="h-4 w-4 shrink-0 text-[#B45309]" />
                              <span>
                                {formatPkr(worker.pendingReworkHoldPkr)} ·
                                Waiting for Review · Pay Safe
                              </span>
                              <ArrowUpRight className="h-4 w-4 shrink-0" />
                            </button>
                          ) : (
                            <span className="font-mono text-sm text-[#4B5563] tabular-nums">
                              —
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
                    className={`p-5 ${hasHold ? "bg-[#FFFBEB]/60" : ""}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-base font-semibold text-[#111827]">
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
                          <AnimatedNumber
                            value={worker.piecesCompletedToday}
                            format={formatInt}
                          />
                        </p>
                      </div>
                      <div>
                        <p className="text-sm text-[#4B5563]">Rate</p>
                        <p className="mt-0.5 font-mono text-base font-semibold text-[#374151] tabular-nums">
                          {formatPkr(worker.pieceRatePkr)}
                        </p>
                      </div>
                      <div>
                        <p className="text-sm font-medium text-[#065F46]">
                          Accrued
                        </p>
                        <p className="mt-0.5 font-mono text-base font-bold text-[#065F46] tabular-nums">
                          <AnimatedNumber
                            value={worker.accruedWagePkr}
                            format={formatPkr}
                          />
                        </p>
                      </div>
                    </div>

                    {hasHold && (
                      <button
                        type="button"
                        onClick={() =>
                          onReviewApproval(matchingWageCard?.approvalId)
                        }
                        className="mt-3 flex min-h-12 w-full items-center justify-between gap-2 rounded-xl border border-[#FDE68A] bg-[#FEF3C7] px-3.5 py-2.5 text-left text-sm font-semibold text-[#92400E] cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-2">
                          <AlertTriangle className="h-4 w-4 shrink-0 text-[#B45309]" />
                          <span>
                            {formatPkr(worker.pendingReworkHoldPkr)} · Waiting
                            for Review · Pay Safe
                          </span>
                        </span>
                        <ArrowUpRight className="h-4 w-4 shrink-0" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setSelectedWorker(worker)}
                      className="mt-3 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-[#E2DFD7] bg-white text-base font-semibold text-[#111827] hover:bg-[#F7F6F2] cursor-pointer"
                    >
                      <ReceiptText className="h-5 w-5 text-[#065F46]" />
                      <span>Pay Slip</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* SUB-TAB 2: Material Stock */}
      {subTab === "stock" && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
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
              <motion.article
                key={item.sku}
                whileHover={
                  isFinePointer && !prefersReducedMotion
                    ? {
                        y: -3,
                        transition: {
                          type: "spring",
                          stiffness: 360,
                          damping: 24,
                        },
                      }
                    : undefined
                }
                className={`flex flex-col justify-between rounded-2xl border p-5 shadow-2xs transition-colors ${
                  isLow
                    ? "border-[#FECDD3] bg-[#FFF1F2]/75"
                    : isNear
                      ? "border-[#FDE68A] bg-[#FFFBEB]/60"
                      : "border-[#E2DFD7] bg-white"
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
                            <span>Restock Required</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 text-sm font-semibold text-[#047857]">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Stock OK</span>
                          </span>
                        )}
                      </div>
                      <h3 className="mt-3 text-base font-semibold leading-snug text-[#111827]">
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

                  {/* Animated Stock Gauge */}
                  <div className="mt-4">
                    <div className="flex items-baseline justify-between text-sm">
                      <span
                        className={`font-mono font-bold tabular-nums ${
                          isLow ? "text-[#BE123C]" : "text-[#111827]"
                        }`}
                      >
                        <AnimatedNumber
                          value={item.currentQty}
                          format={(v) => formatQty(v, item.unit)}
                        />
                      </span>
                      <span className="font-mono text-sm text-[#4B5563] tabular-nums">
                        Min {formatQty(item.reorderThreshold, item.unit)}
                      </span>
                    </div>
                    <div className="relative mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#EFECE4]">
                      <motion.div
                        initial={false}
                        animate={{ width: `${fillPct}%` }}
                        transition={{
                          type: "spring",
                          stiffness: 150,
                          damping: 22,
                        }}
                        className={`h-full rounded-full ${
                          isLow
                            ? "bg-[#BE123C]"
                            : isNear
                              ? "bg-[#B45309]"
                              : "bg-[#047857]"
                        }`}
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
                    <span className="font-medium text-[#111827]">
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
                    <span>Request Restock</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                )}
              </motion.article>
            );
          })}
        </div>
      )}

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
