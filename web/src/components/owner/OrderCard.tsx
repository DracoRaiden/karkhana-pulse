"use client";

import React from "react";
import { motion } from "framer-motion";
import { AlertCircle, ArrowRight, Clock } from "lucide-react";
import type { Order, OrderStatus } from "@/types/contracts";
import { formatHoursRemaining } from "@/lib/format";

const STATUS_META: Record<
  OrderStatus,
  { label: string; badgeClass: string; barClass: string }
> = {
  ON_TRACK: {
    label: "On Track",
    badgeClass: "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]",
    barClass: "bg-[#047857]",
  },
  AT_RISK: {
    label: "At Risk",
    badgeClass: "border-[#FDE68A] bg-[#FEF3C7] text-[#B45309]",
    barClass: "bg-[#B45309]",
  },
  DELAYED: {
    label: "Delayed",
    badgeClass: "border-[#FECDD3] bg-[#FFF1F2] text-[#BE123C]",
    barClass: "bg-[#BE123C]",
  },
  COMPLETED: {
    label: "Done",
    badgeClass: "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]",
    barClass: "bg-[#065F46]",
  },
};

interface OrderCardProps {
  order: Order;
  isRecentlyUpdated: boolean;
  onSelect: (order: Order) => void;
}

export function OrderCard({
  order,
  isRecentlyUpdated,
  onSelect,
}: OrderCardProps) {
  const statusStyle = STATUS_META[order.status];
  const progressPct =
    order.totalQty > 0
      ? Math.min(100, Math.round((order.completedQty / order.totalQty) * 100))
      : 0;
  const isCutoffBreached = order.status === "DELAYED";

  return (
    <motion.button
      layout
      type="button"
      onClick={() => onSelect(order)}
      transition={{ duration: 0.22 }}
      className={`group block w-full rounded-2xl border bg-white p-4 text-left shadow-[0_1px_3px_rgba(17,24,39,0.05)] transition-all hover:border-[#065F46]/50 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-[#065F46] cursor-pointer sm:p-5 ${
        isRecentlyUpdated
          ? "animate-live-ring border-[#065F46]"
          : order.status === "DELAYED"
            ? "border-[#FECDD3]"
            : order.status === "AT_RISK"
              ? "border-[#FDE68A]"
              : "border-[#E2DFD7]"
      }`}
    >
      {/* 1. Top Row: Order Code + Single Clear Status Pill */}
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-sm font-bold text-[#111827]">
          {order.orderCode}
        </span>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-sm font-semibold ${statusStyle.badgeClass}`}
        >
          <span className={`h-2 w-2 rounded-full ${statusStyle.barClass}`} />
          <span>{statusStyle.label}</span>
        </span>
      </div>

      {/* 2. Product Title */}
      <h3 className="mt-3 text-base font-semibold leading-snug text-[#111827]">
        {order.productName}
      </h3>

      {/* 3. Progress Bar + Pieces + Optional Defect Callout */}
      <div className="mt-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="font-mono font-semibold text-[#374151] tabular-nums">
            {order.completedQty} / {order.totalQty}{" "}
            <span className="font-sans font-normal text-[#4B5563]">pcs</span>
          </span>

          {order.defectQty > 0 && (
            <span className="inline-flex items-center gap-1 font-mono text-sm font-semibold text-[#BE123C] tabular-nums">
              <AlertCircle className="h-4 w-4" />
              <span>{order.defectQty} defect</span>
            </span>
          )}
        </div>

        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#EFECE4]">
          <div
            className={`h-full rounded-full transition-all duration-500 ${statusStyle.barClass}`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* 4. Bottom Row: Clear ETA / Cutoff Status + View Details Cue */}
      <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#EFECE4] pt-3 text-sm">
        <span
          className={`inline-flex items-center gap-1.5 font-mono font-semibold tabular-nums ${
            isCutoffBreached ? "text-[#BE123C]" : "text-[#4B5563]"
          }`}
        >
          <Clock className="h-4 w-4 shrink-0" />
          <span>
            {isCutoffBreached
              ? "Cutoff Breached"
              : formatHoursRemaining(order.estimatedHoursRemaining)}
          </span>
        </span>

        <span className="inline-flex items-center gap-1 font-semibold text-[#065F46] transition-transform group-hover:translate-x-0.5">
          <span>View details</span>
          <ArrowRight className="h-4 w-4" />
        </span>
      </div>
    </motion.button>
  );
}
