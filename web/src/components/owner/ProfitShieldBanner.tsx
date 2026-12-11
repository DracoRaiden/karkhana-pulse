"use client";

import React from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, ShieldAlert } from "lucide-react";
import type { Order } from "@/types/contracts";
import { formatPkr } from "@/lib/format";
import { AnimatedNumber } from "@/components/motion/AnimatedNumber";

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
  const prefersReducedMotion = useReducedMotion();
  const visible = pkrAtRisk > 0 || threatenedOrders.length > 0;

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="profit-shield-banner"
          role="alert"
          initial={
            prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -12, scale: 0.985 }
          }
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={
            prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -10, scale: 0.985 }
          }
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          className="flex flex-col justify-between gap-4 rounded-2xl border border-[#FECDD3] bg-[#FFF1F2] p-5 shadow-xs md:flex-row md:items-center sm:p-6"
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
                <AnimatedNumber
                  value={pkrAtRisk}
                  format={formatPkr}
                  className="text-[#BE123C]"
                />{" "}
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

          <motion.button
            type="button"
            whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
            onClick={onReviewOptions}
            className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#BE123C] px-5 text-base font-semibold text-white shadow-xs transition-colors hover:bg-[#9F1239] cursor-pointer"
          >
            <span>Review Recovery Options</span>
            <ArrowRight className="h-4 w-4" />
          </motion.button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
