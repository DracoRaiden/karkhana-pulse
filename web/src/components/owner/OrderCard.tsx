"use client";

import React, { useRef, useState } from "react";
import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useSpring,
} from "framer-motion";
import { AlertCircle, AlertTriangle, ArrowRight, Clock } from "lucide-react";
import type { Order, OrderStatus } from "@/types/contracts";
import { formatHoursRemaining, formatPkr } from "@/lib/format";
import { useFinePointer } from "@/components/motion/useFinePointer";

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
    label: "Completed",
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
  const prefersReducedMotion = useReducedMotion();
  const isFinePointer = useFinePointer();
  const cardRef = useRef<HTMLElement | null>(null);
  const [hovered, setHovered] = useState(false);

  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const mouseX = useSpring(rawX, { stiffness: 360, damping: 32 });
  const mouseY = useSpring(rawY, { stiffness: 360, damping: 32 });

  const spotlightTint =
    order.status === "DELAYED"
      ? "rgba(190, 18, 60, 0.06)"
      : order.status === "AT_RISK"
        ? "rgba(180, 83, 9, 0.07)"
        : "rgba(6, 95, 70, 0.06)";

  const surfaceSpotlight = useMotionTemplate`radial-gradient(320px circle at ${mouseX}px ${mouseY}px, ${spotlightTint}, transparent 72%)`;

  const spotlightEnabled = isFinePointer && !prefersReducedMotion;

  const statusStyle = STATUS_META[order.status];
  const progressPct =
    order.totalQty > 0
      ? Math.min(100, Math.round((order.completedQty / order.totalQty) * 100))
      : 0;
  const isCutoffBreached = order.status === "DELAYED";
  const isAtRisk = order.status === "AT_RISK";
  const isActiveStitching =
    order.currentStage === "STITCHING" && order.status !== "COMPLETED";

  const inlineReason = isCutoffBreached
    ? order.latePenaltyPkr > 0
      ? `Cutoff breached · ${formatPkr(order.latePenaltyPkr)} penalty at risk`
      : "Cutoff breached · Rework & queue delay"
    : isAtRisk
      ? order.defectQty > 0
        ? `${order.defectQty} defect pcs tightening cutoff`
        : `${formatHoursRemaining(order.estimatedHoursRemaining)} · Tight deadline`
      : null;

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!spotlightEnabled || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    rawX.set(e.clientX - rect.left);
    rawY.set(e.clientY - rect.top);
  };

  const handlePointerEnter = (e: React.PointerEvent<HTMLElement>) => {
    if (!spotlightEnabled || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    rawX.jump(e.clientX - rect.left);
    rawY.jump(e.clientY - rect.top);
    setHovered(true);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelect(order);
    }
  };

  return (
    <motion.article
      ref={cardRef}
      layout
      role="button"
      tabIndex={0}
      onClick={() => onSelect(order)}
      onKeyDown={handleKeyDown}
      onPointerMove={handlePointerMove}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={() => setHovered(false)}
      whileHover={
        isFinePointer && !prefersReducedMotion
          ? {
              y: -2,
              transition: { type: "spring", stiffness: 360, damping: 26 },
            }
          : undefined
      }
      whileTap={prefersReducedMotion ? undefined : { scale: 0.995 }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      className={`group relative block w-full overflow-hidden rounded-2xl border p-5 text-left shadow-[0_1px_3px_rgba(17,24,39,0.05)] transition-[border-color,box-shadow] hover:border-[#065F46]/50 hover:shadow-[0_12px_26px_-12px_rgba(6,95,70,0.16),0_3px_8px_-3px_rgba(17,24,39,0.05)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#065F46] cursor-pointer sm:p-6 ${
        isRecentlyUpdated
          ? "animate-live-ring border-[#065F46] bg-white"
          : isCutoffBreached
            ? "animate-crimson-breathe border-[#FECDD3] bg-[#FFFDFD] ring-1 ring-[#BE123C]/15"
            : isAtRisk
              ? "border-[#FDE68A] bg-white"
              : "border-[#E2DFD7] bg-white"
      }`}
    >
      {/* Subtle cursor-tracked spotlight wash on desktop */}
      {spotlightEnabled && (
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-300"
          style={{
            background: surfaceSpotlight,
            opacity: hovered ? 1 : 0,
          }}
        />
      )}

      <div className="relative z-10 flex flex-col gap-4 md:grid md:grid-cols-[minmax(0,1.4fr)_minmax(0,1.15fr)_auto] md:items-center md:gap-6">
        {/* Column 1 — Identity */}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-mono text-sm font-semibold tracking-tight whitespace-nowrap text-[#111827]">
              {order.orderCode}
            </span>

            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-sm font-semibold whitespace-nowrap ${statusStyle.badgeClass}`}
            >
              <span className="relative flex h-2 w-2 shrink-0">
                {isCutoffBreached && !prefersReducedMotion && (
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#BE123C] opacity-75" />
                )}
                <span
                  className={`relative inline-flex h-2 w-2 rounded-full ${statusStyle.barClass}`}
                />
              </span>
              <span>{statusStyle.label}</span>
            </span>
          </div>

          <h3 className="mt-2 text-lg leading-snug font-semibold text-[#111827]">
            {order.productName}
          </h3>

          <p className="mt-1 truncate text-sm text-[#4B5563]">
            {order.clientName}
          </p>
        </div>

        {/* Column 2 — Live Progress & Risk */}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[15px] font-semibold whitespace-nowrap text-[#111827] tabular-nums">
              {order.completedQty} / {order.totalQty}{" "}
              <span className="font-sans font-medium text-[#4B5563]">pcs</span>
            </span>

            {order.defectQty > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FECDD3] bg-[#FFF1F2] px-2.5 py-0.5 font-mono text-sm font-semibold whitespace-nowrap text-[#BE123C] tabular-nums">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {order.defectQty}{" "}
                  {order.defectQty === 1 ? "defect" : "defects"}
                </span>
              </span>
            )}
          </div>

          <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-[#EFECE4]">
            <motion.div
              initial={false}
              animate={{ width: `${progressPct}%` }}
              transition={{ type: "spring", stiffness: 160, damping: 24 }}
              className={`relative h-full overflow-hidden rounded-full ${statusStyle.barClass}`}
            >
              {isActiveStitching && !prefersReducedMotion && (
                <span
                  aria-hidden="true"
                  className="animate-progress-shimmer pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/40 to-transparent"
                />
              )}
            </motion.div>
          </div>

          {inlineReason && (
            <div
              className={`mt-3 flex items-center gap-2 rounded-xl border px-3 py-1.5 text-sm leading-snug font-semibold ${
                isCutoffBreached
                  ? "border-[#FECDD3] bg-[#FFF1F2] text-[#9F1239]"
                  : "border-[#FDE68A] bg-[#FEF3C7]/80 text-[#92400E]"
              }`}
            >
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span className="min-w-0">{inlineReason}</span>
            </div>
          )}
        </div>

        {/* Column 3 — ETA & Action (Right-Aligned, Never Wraps) */}
        <div className="flex items-center justify-between gap-3 border-t border-[#EFECE4] pt-3.5 md:flex-col md:items-end md:justify-center md:gap-2.5 md:border-t-0 md:pt-0">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-sm font-semibold whitespace-nowrap tabular-nums ${
              isCutoffBreached
                ? "border-[#FECDD3] bg-[#FFF1F2] text-[#BE123C]"
                : "border-[#E2DFD7] bg-[#F7F6F2] text-[#374151]"
            }`}
          >
            <Clock className="h-4 w-4 shrink-0" />
            <span>
              {isCutoffBreached
                ? "Cutoff Breached"
                : formatHoursRemaining(order.estimatedHoursRemaining)}
            </span>
          </span>

          <span className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-[#E2DFD7] bg-white px-4 text-sm font-semibold whitespace-nowrap text-[#111827] transition-colors group-hover:border-[#065F46]/50 group-hover:bg-[#ECFDF5]/60 group-hover:text-[#065F46]">
            <span>Inspect</span>
            <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
          </span>
        </div>
      </div>
    </motion.article>
  );
}
