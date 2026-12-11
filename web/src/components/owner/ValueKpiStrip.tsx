"use client";

import React, { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowUpRight,
  BellRing,
  Layers,
  ShieldCheck,
} from "lucide-react";
import type { WorkshopStateSnapshot } from "@/types/contracts";
import { formatPkr } from "@/lib/format";
import { AnimatedNumber } from "@/components/motion/AnimatedNumber";
import { SpotlightTiltCard } from "@/components/motion/SpotlightTiltCard";

interface ValueKpiStripProps {
  state: WorkshopStateSnapshot | null;
  loading: boolean;
  onOpenApprovals: () => void;
}

const formatInt = (v: number) => `${Math.round(v)}`;

export function ValueKpiStrip({
  state,
  loading,
  onOpenApprovals,
}: ValueKpiStripProps) {
  const prevSavedRef = useRef<number | null>(null);
  const [pulseSaved, setPulseSaved] = useState(false);

  const pkrSavedToday = state?.pkrSavedToday ?? 0;

  useEffect(() => {
    if (
      prevSavedRef.current !== null &&
      pkrSavedToday > prevSavedRef.current
    ) {
      setPulseSaved(true);
      const timer = setTimeout(() => setPulseSaved(false), 2400);
      prevSavedRef.current = pkrSavedToday;
      return () => clearTimeout(timer);
    }
    prevSavedRef.current = pkrSavedToday;
  }, [pkrSavedToday]);

  const orders = state?.orders ?? [];
  const totalOrders = orders.length;
  const onTrackCount = orders.filter(
    (o) => o.status === "ON_TRACK" || o.status === "COMPLETED",
  ).length;
  const impactedCount = orders.filter(
    (o) => o.status === "AT_RISK" || o.status === "DELAYED",
  ).length;

  const pkrAtRisk = state?.pkrAtRisk ?? 0;
  const pendingCount = state?.pendingApprovals.length ?? 0;

  return (
    <section
      aria-label="Workshop KPI summary"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
    >
      {/* 1. Active Orders */}
      <SpotlightTiltCard
        tiltDisabled
        liftY={-3}
        className="h-full rounded-2xl border border-[#E2DFD7] bg-white p-5 shadow-[0_1px_3px_rgba(17,24,39,0.05)]"
      >
        <div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-[#4B5563]">
              Active Orders
            </span>
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#F7F6F2] text-[#065F46] ring-1 ring-[#E2DFD7]">
              <Layers className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-bold tracking-tight text-[#111827] tabular-nums">
            {loading && !state ? (
              "—"
            ) : (
              <AnimatedNumber value={totalOrders} format={formatInt} />
            )}
          </p>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold text-[#047857] tabular-nums">
            <AnimatedNumber
              value={onTrackCount}
              format={formatInt}
              className="font-sans"
            />{" "}
            on track
          </span>
          <span className="text-[#CFCBC0]">·</span>
          <span
            className={`font-semibold tabular-nums ${
              impactedCount > 0 ? "text-[#BE123C]" : "text-[#4B5563]"
            }`}
          >
            <AnimatedNumber
              value={impactedCount}
              format={formatInt}
              className="font-sans"
            />{" "}
            impacted
          </span>
        </div>
      </SpotlightTiltCard>

      {/* 2. PKR Protected Today */}
      <SpotlightTiltCard
        tiltDisabled
        liftY={-3}
        className={`h-full rounded-2xl border bg-white p-5 shadow-[0_1px_3px_rgba(17,24,39,0.05)] transition-all ${
          pulseSaved
            ? "animate-live-ring border-[#065F46] bg-[#ECFDF5]/40"
            : "border-[#E2DFD7]"
        }`}
      >
        <div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-[#4B5563]">
              PKR Protected Today
            </span>
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#047857] ring-1 ring-[#A7F3D0]">
              <ShieldCheck className="h-4 w-4" />
            </span>
          </div>
          <motion.p
            key={pkrSavedToday}
            initial={{ scale: 1.03 }}
            animate={{ scale: 1 }}
            transition={{ duration: 0.25 }}
            className="mt-3 break-words font-mono text-2xl font-bold tracking-tight text-[#047857] tabular-nums sm:text-[28px]"
          >
            {loading && !state ? (
              "—"
            ) : (
              <AnimatedNumber value={pkrSavedToday} format={formatPkr} />
            )}
          </motion.p>
        </div>
        <p className="mt-2 text-sm font-medium text-[#4B5563]">
          Net penalties saved via HITL
        </p>
      </SpotlightTiltCard>

      {/* 3. PKR At Risk */}
      <SpotlightTiltCard
        tiltDisabled
        liftY={-3}
        spotlightColor={
          pkrAtRisk > 0 ? "rgba(190, 18, 60, 0.08)" : "rgba(6, 95, 70, 0.08)"
        }
        borderGlowColor={
          pkrAtRisk > 0 ? "rgba(190, 18, 60, 0.28)" : "rgba(6, 95, 70, 0.22)"
        }
        className={`h-full rounded-2xl border p-5 shadow-[0_1px_3px_rgba(17,24,39,0.05)] transition-colors ${
          pkrAtRisk > 0
            ? "border-[#FECDD3] bg-[#FFF1F2]"
            : "border-[#E2DFD7] bg-white"
        }`}
      >
        <div>
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-sm font-semibold ${
                pkrAtRisk > 0 ? "text-[#BE123C]" : "text-[#4B5563]"
              }`}
            >
              PKR At Risk
            </span>
            <span
              className={`inline-flex h-9 w-9 items-center justify-center rounded-xl ${
                pkrAtRisk > 0
                  ? "bg-white text-[#BE123C] ring-1 ring-[#FECDD3]"
                  : "bg-[#F7F6F2] text-[#4B5563] ring-1 ring-[#E2DFD7]"
              }`}
            >
              <AlertTriangle className="h-4 w-4" />
            </span>
          </div>
          <motion.p
            key={pkrAtRisk}
            initial={{ scale: 1.03 }}
            animate={{ scale: 1 }}
            transition={{ duration: 0.25 }}
            className={`mt-3 break-words font-mono text-2xl font-bold tracking-tight tabular-nums sm:text-[28px] ${
              pkrAtRisk > 0 ? "text-[#BE123C]" : "text-[#111827]"
            }`}
          >
            {loading && !state ? (
              "—"
            ) : (
              <AnimatedNumber value={pkrAtRisk} format={formatPkr} />
            )}
          </motion.p>
        </div>
        <p
          className={`mt-2 text-sm font-medium ${
            pkrAtRisk > 0 ? "text-[#9F1239]" : "text-[#4B5563]"
          }`}
        >
          {pkrAtRisk > 0
            ? "Cutoff exposure awaiting action"
            : "No active cutoff exposure"}
        </p>
      </SpotlightTiltCard>

      {/* 4. Pending HITL Approvals */}
      <SpotlightTiltCard
        tiltDisabled
        liftY={-3}
        spotlightColor={
          pendingCount > 0 ? "rgba(180, 83, 9, 0.09)" : "rgba(6, 95, 70, 0.08)"
        }
        borderGlowColor={
          pendingCount > 0 ? "rgba(180, 83, 9, 0.30)" : "rgba(6, 95, 70, 0.22)"
        }
        className={`h-full rounded-2xl border shadow-[0_1px_3px_rgba(17,24,39,0.05)] transition-colors ${
          pendingCount > 0
            ? "border-[#FDE68A] bg-[#FEF3C7]/75 hover:border-[#B45309]/50 hover:bg-[#FEF3C7]"
            : "border-[#E2DFD7] bg-white hover:border-[#065F46]/40 hover:bg-[#F7F6F2]/50"
        }`}
      >
        <button
          type="button"
          onClick={onOpenApprovals}
          className="group flex h-full min-h-36 w-full flex-col justify-between p-5 text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#065F46] focus-visible:ring-inset"
        >
          <div className="flex w-full items-center justify-between gap-2">
            <span
              className={`text-sm font-semibold ${
                pendingCount > 0 ? "text-[#92400E]" : "text-[#4B5563]"
              }`}
            >
              Pending Approvals
            </span>
            <span
              className={`relative inline-flex h-9 w-9 items-center justify-center rounded-xl ${
                pendingCount > 0
                  ? "bg-white text-[#B45309] ring-1 ring-[#FDE68A]"
                  : "bg-[#F7F6F2] text-[#4B5563] ring-1 ring-[#E2DFD7]"
              }`}
            >
              {pendingCount > 0 && (
                <span className="absolute -top-1 -right-1 flex h-3 w-3">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#B45309] opacity-75" />
                  <span className="relative inline-flex h-3 w-3 rounded-full bg-[#B45309]" />
                </span>
              )}
              <BellRing className="h-4 w-4" />
            </span>
          </div>

          <div className="mt-3 flex w-full items-baseline justify-between gap-2">
            <p
              className={`font-mono text-3xl font-bold tracking-tight tabular-nums ${
                pendingCount > 0 ? "text-[#B45309]" : "text-[#111827]"
              }`}
            >
              {loading && !state ? (
                "—"
              ) : (
                <AnimatedNumber value={pendingCount} format={formatInt} />
              )}
            </p>
            <span className="inline-flex items-center gap-1 text-sm font-semibold text-[#065F46] transition-transform group-hover:translate-x-0.5">
              <span>Open queue</span>
              <ArrowUpRight className="h-4 w-4" />
            </span>
          </div>

          <p
            className={`mt-2 text-sm font-medium ${
              pendingCount > 0 ? "text-[#92400E]" : "text-[#4B5563]"
            }`}
          >
            {pendingCount > 0
              ? "Owner sign-off required"
              : "All Step Functions gates clear"}
          </p>
        </button>
      </SpotlightTiltCard>
    </section>
  );
}
