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
      ? "rgba(190, 18, 60, 0.07)"
      : order.status === "AT_RISK"
        ? "rgba(180, 83, 9, 0.08)"
        : "rgba(6, 95, 70, 0.07)";

  const surfaceSpotlight = useMotionTemplate`radial-gradient(280px circle at ${mouseX}px ${mouseY}px, ${spotlightTint}, transparent 72%)`;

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
          ? { y: -4, transition: { type: "spring", stiffness: 360, damping: 24 } }
          : undefined
      }
      whileTap={prefersReducedMotion ? undefined : { scale: 0.99 }}
      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      className={`group relative block w-full overflow-hidden rounded-2xl border bg-white p-4 text-left shadow-[0_1px_3px_rgba(17,24,39,0.05)] transition-[border-color,box-shadow] hover:border-[#065F46]/55 hover:shadow-[0_12px_26px_-10px_rgba(6,95,70,0.16),0_3px_8px_-3px_rgba(17,24,39,0.06)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#065F46] cursor-pointer sm:p-5 ${
        isRecentlyUpdated
          ? "animate-live-ring border-[#065F46]"
          : isCutoffBreached
            ? "animate-crimson-breathe border-[#FECDD3]"
            : isAtRisk
              ? "border-[#FDE68A]"
              : "border-[#E2DFD7]"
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

      <div className="relative z-10">
        {/* 1. Top Row: Order Code + Single Clear Status Pill */}
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-sm font-bold text-[#111827]">
            {order.orderCode}
          </span>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-sm font-semibold ${statusStyle.badgeClass}`}
          >
            <span className="relative flex h-2 w-2">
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
        </div>

        {/* Single crisp inline reason strip ONLY on DELAYED / AT_RISK cards */}
        {inlineReason && (
          <div
            className={`mt-3.5 flex items-start gap-2 rounded-xl border px-3 py-2 text-sm font-semibold leading-snug ${
              isCutoffBreached
                ? "border-[#FECDD3] bg-[#FFF1F2] text-[#9F1239]"
                : "border-[#FDE68A] bg-[#FEF3C7]/80 text-[#92400E]"
            }`}
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{inlineReason}</span>
          </div>
        )}

        {/* 4. Bottom Row: Clear ETA / Cutoff Status + Inspect Cue */}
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

          <span className="inline-flex items-center gap-1 font-semibold text-[#065F46] transition-transform duration-200 group-hover:translate-x-1">
            <span>Inspect</span>
            <ArrowRight className="h-4 w-4" />
          </span>
        </div>
      </div>
    </motion.article>
  );
}
