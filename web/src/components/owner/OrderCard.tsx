"use client";

import React from "react";
import { AlertCircle, Clock, ShieldAlert } from "lucide-react";
import type { Order, OrderStatus, Worker } from "@/types/contracts";
import {
  formatHoursRemaining,
  formatPkr,
  formatRelativeDeadline,
} from "@/lib/format";

const STATUS_META: Record<
  OrderStatus,
  { label: string; badgeClass: string; barClass: string }
> = {
  ON_TRACK: {
    label: "On Track",
    badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-700",
    barClass: "bg-emerald-500",
  },
  AT_RISK: {
    label: "At Risk",
    badgeClass: "border-amber-200 bg-amber-50 text-amber-800",
    barClass: "bg-amber-500",
  },
  DELAYED: {
    label: "Delayed",
    badgeClass: "border-rose-200 bg-rose-50 text-rose-700",
    barClass: "bg-rose-500",
  },
  COMPLETED: {
    label: "Completed",
    badgeClass: "border-slate-200 bg-slate-100 text-slate-700",
    barClass: "bg-slate-600",
  },
};

function shortWorkerName(fullName: string): string {
  const trimmed = fullName.trim();
  if (trimmed.toLowerCase().startsWith("master ")) {
    const rest = trimmed.slice(7).trim();
    return rest ? `M. ${rest.split(/\s+/)[0]}` : trimmed;
  }
  return trimmed.split(/\s+/)[0] || trimmed;
}

interface OrderCardProps {
  order: Order;
  workersById: Map<string, Worker>;
  referenceIso?: string;
  isRecentlyUpdated: boolean;
}

export function OrderCard({
  order,
  workersById,
  referenceIso,
  isRecentlyUpdated,
}: OrderCardProps) {
  const statusStyle = STATUS_META[order.status];
  const progressPct =
    order.totalQty > 0
      ? Math.min(100, Math.round((order.completedQty / order.totalQty) * 100))
      : 0;

  const assignedWorkers = order.assignedWorkerIds
    .map((id) => workersById.get(id))
    .filter((w): w is Worker => Boolean(w));

  const showPenaltyTag =
    order.latePenaltyPkr >= 25000 ||
    order.status === "AT_RISK" ||
    order.status === "DELAYED";

  return (
    <article
      className={`rounded-xl border bg-white p-3.5 shadow-2xs transition-all hover:border-slate-300 ${
        isRecentlyUpdated
          ? "animate-live-ring border-emerald-400"
          : order.status === "DELAYED"
            ? "border-rose-200/90"
            : order.status === "AT_RISK"
              ? "border-amber-200/90"
              : "border-slate-200"
      }`}
    >
      {/* Top Row: Monospace Order Code + Status Badge */}
      <div className="flex items-center justify-between gap-2">
        <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-900 ring-1 ring-slate-200/80">
          {order.orderCode}
        </span>

        <span
          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusStyle.badgeClass}`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${statusStyle.barClass}`}
          />
          {statusStyle.label}
        </span>
      </div>

      {/* Product & Client */}
      <div className="mt-2.5">
        <h3 className="text-[13px] font-bold leading-snug text-slate-900">
          {order.productName}
        </h3>
        <p className="mt-0.5 truncate text-[11px] text-slate-500">
          {order.clientName}
        </p>
      </div>

      {/* Progress Bar & Defect Chip */}
      <div className="mt-3">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="font-mono font-semibold text-slate-700 tabular-nums">
            {order.completedQty} / {order.totalQty}{" "}
            <span className="font-sans font-normal text-slate-500">pcs</span>
          </span>

          <div className="flex items-center gap-1.5">
            {order.defectQty > 0 && (
              <span className="inline-flex items-center gap-0.5 rounded bg-rose-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-700 ring-1 ring-rose-200/80 tabular-nums">
                <AlertCircle className="h-2.5 w-2.5" />
                {order.defectQty} defect{order.defectQty > 1 ? "s" : ""}
              </span>
            )}
            <span className="font-mono text-[10px] font-semibold text-slate-400 tabular-nums">
              {progressPct}%
            </span>
          </div>
        </div>

        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className={`h-full rounded-full transition-all duration-500 ${statusStyle.barClass}`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* Footer: Assigned Karigars + Remaining Hours + Penalty Risk */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
        <div className="flex flex-wrap items-center gap-1">
          {assignedWorkers.length > 0 ? (
            assignedWorkers.map((worker) => (
              <span
                key={worker.workerId}
                className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                  worker.isAvailable
                    ? "bg-slate-100 text-slate-700"
                    : "bg-amber-50 text-amber-800 ring-1 ring-amber-200"
                }`}
                title={`${worker.name} — ${worker.role}${
                  worker.isAvailable ? "" : " (Unavailable)"
                }`}
              >
                {shortWorkerName(worker.name)}
                {!worker.isAvailable && (
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                )}
              </span>
            ))
          ) : (
            <span className="text-[10px] text-slate-400">Unassigned</span>
          )}
        </div>

        <div className="flex items-center gap-1.5 font-mono text-[10px] text-slate-500 tabular-nums">
          <span
            className="inline-flex items-center gap-0.5"
            title={formatRelativeDeadline(order.deadlineIso, referenceIso)}
          >
            <Clock className="h-3 w-3 text-slate-400" />
            {formatHoursRemaining(order.estimatedHoursRemaining)}
          </span>
        </div>
      </div>

      {showPenaltyTag && (
        <div className="mt-2 flex items-center justify-between rounded-lg bg-slate-50/90 px-2 py-1 text-[10px] ring-1 ring-slate-200/70">
          <span className="inline-flex items-center gap-1 font-medium text-slate-600">
            <ShieldAlert
              className={`h-3 w-3 ${
                order.status === "DELAYED"
                  ? "text-rose-600"
                  : order.status === "AT_RISK"
                    ? "text-amber-600"
                    : "text-slate-400"
              }`}
            />
            Penalty risk
          </span>
          <span
            className={`font-mono font-bold tabular-nums ${
              order.status === "DELAYED"
                ? "text-rose-700"
                : order.status === "AT_RISK"
                  ? "text-amber-800"
                  : "text-slate-700"
            }`}
          >
            {formatPkr(order.latePenaltyPkr)}
          </span>
        </div>
      )}
    </article>
  );
}
