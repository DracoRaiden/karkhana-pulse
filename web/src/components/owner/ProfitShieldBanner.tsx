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

  return (
    <div
      role="alert"
      className="animate-fade-up flex flex-col justify-between gap-4 rounded-2xl border border-[#FECDD3] bg-[#FFF1F2] p-5 shadow-xs md:flex-row md:items-center sm:p-6"
    >
      <div className="flex items-start gap-4">
        <span className="mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#FECDD3] bg-white text-[#BE123C]">
          <ShieldAlert className="h-6 w-6" />
        </span>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold uppercase tracking-wider text-[#BE123C]">
              Profit Shield Alert
            </span>
            {threatenedOrders.map((order) => (
              <span
                key={order.orderId}
                className="rounded-lg bg-[#BE123C] px-2.5 py-0.5 font-mono text-sm font-bold text-white"
              >
                {order.orderCode}
              </span>
            ))}
          </div>

          <p className="mt-1.5 text-base font-bold text-[#111827]">
            <span className="font-mono text-[#BE123C] tabular-nums">
              {formatPkr(pkrAtRisk)}
            </span>{" "}
            in buyer penalties &amp; scrap exposure across{" "}
            {threatenedOrders.length || 1} impacted order
            {threatenedOrders.length === 1 ? "" : "s"}.
          </p>

          <p className="mt-1 text-base text-[#374151]">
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
        className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#BE123C] px-5 text-base font-semibold text-white shadow-xs transition-colors hover:bg-[#9F1239] cursor-pointer"
      >
        <span>Review Recovery Options</span>
        <ArrowRight className="h-4 w-4" />
      </button>
    </div>
  );
}
