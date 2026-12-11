"use client";

import React from "react";
import { ArrowRight, ShieldAlert } from "lucide-react";
import type { Order } from "@/types/contracts";
import { formatPkr } from "@/lib/format";

interface ProfitShieldBannerProps {
  pkrAtRisk: number;
  threatenedOrders: Order[];
  pendingApprovalCount: number;
  onReviewOptions: () => void;
}

export function ProfitShieldBanner({
  pkrAtRisk,
  threatenedOrders,
  pendingApprovalCount,
  onReviewOptions,
}: ProfitShieldBannerProps) {
  if (pkrAtRisk <= 0 && threatenedOrders.length === 0) {
    return null;
  }

  const delayedCount = threatenedOrders.filter(
    (o) => o.status === "DELAYED",
  ).length;

  return (
    <div
      role="alert"
      className="animate-fade-up flex flex-col justify-between gap-4 rounded-2xl border border-rose-200 bg-rose-50/75 px-5 py-4 shadow-2xs md:flex-row md:items-center"
    >
      <div className="flex items-start gap-3.5">
        <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rose-200 bg-white text-rose-600 shadow-2xs">
          <ShieldAlert className="h-5 w-5" />
        </span>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-rose-700">
              Profit Shield Alert
            </span>
            {threatenedOrders.map((order) => (
              <span
                key={order.orderId}
                className="rounded-md bg-rose-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white"
              >
                {order.orderCode}
              </span>
            ))}
            {delayedCount > 0 && (
              <span className="rounded-md border border-rose-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                Cutoff Breach Detected
              </span>
            )}
          </div>

          <p className="mt-1 text-sm font-semibold text-slate-900">
            <span className="font-mono font-bold text-rose-700 tabular-nums">
              {formatPkr(pkrAtRisk)}
            </span>{" "}
            in buyer penalties &amp; scrap exposure across{" "}
            {threatenedOrders.length || 1} impacted order
            {threatenedOrders.length === 1 ? "" : "s"}.
          </p>

          <p className="mt-0.5 text-xs text-slate-600">
            {pendingApprovalCount > 0
              ? `${pendingApprovalCount} AI recovery proposal${
                  pendingApprovalCount > 1 ? "s are" : " is"
                } paused at AWS Step Functions HITL gates awaiting your approval.`
              : "Review impacted production orders and approve recovery actions."}
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={onReviewOptions}
        className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-rose-700 cursor-pointer"
      >
        <span>Review Recovery Options</span>
        <ArrowRight className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
