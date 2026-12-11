"use client";

import React from "react";
import type { WorkshopStateSnapshot } from "@/types/contracts";
import { formatPkr } from "@/lib/format";
import { AnimatedNumber } from "@/components/motion/AnimatedNumber";

interface ValueKpiStripProps {
  state: WorkshopStateSnapshot | null;
  loading: boolean;
}

const formatInt = (v: number) => `${Math.round(v)}`;

export function ValueKpiStrip({ state, loading }: ValueKpiStripProps) {
  if (loading && !state) {
    return (
      <section
        aria-label="Workshop metrics loading"
        className="grid grid-cols-1 gap-4 sm:grid-cols-3"
      >
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="h-[112px] animate-pulse rounded-2xl border border-[#E2DFD7] bg-white p-5"
          />
        ))}
      </section>
    );
  }

  const orders = state?.orders ?? [];
  const delayedCount = orders.filter((o) => o.status === "DELAYED").length;
  const atRiskCount = orders.filter((o) => o.status === "AT_RISK").length;
  const onTrackCount = orders.filter(
    (o) => o.status === "ON_TRACK" || o.status === "COMPLETED",
  ).length;
  const pkrSaved = state?.pkrSavedToday ?? 0;
  const pkrAtRisk = state?.pkrAtRisk ?? 0;

  const ordersSubline =
    delayedCount > 0
      ? `${delayedCount} delayed${atRiskCount > 0 ? ` · ${atRiskCount} at risk` : ""}`
      : atRiskCount > 0
        ? `${atRiskCount} at risk`
        : `${onTrackCount} on track`;

  return (
    <section
      aria-label="Workshop summary metrics"
      className="grid grid-cols-1 gap-4 sm:grid-cols-3"
    >
      {/* 1. Active Orders */}
      <div className="rounded-2xl border border-[#E2DFD7] bg-white px-5 py-4.5 shadow-2xs">
        <p className="text-sm font-medium text-[#4B5563]">Active Orders</p>
        <p className="mt-2 font-mono text-[28px] leading-tight font-bold tracking-tight text-[#111827] tabular-nums">
          <AnimatedNumber value={orders.length} format={formatInt} />
        </p>
        <p className="mt-1 text-sm text-[#4B5563]">{ordersSubline}</p>
      </div>

      {/* 2. PKR Protected */}
      <div className="rounded-2xl border border-[#E2DFD7] bg-white px-5 py-4.5 shadow-2xs">
        <p className="text-sm font-medium text-[#4B5563]">PKR Protected</p>
        <p className="mt-2 font-mono text-[28px] leading-tight font-bold tracking-tight text-[#065F46] tabular-nums">
          <AnimatedNumber value={pkrSaved} format={formatPkr} />
        </p>
        <p className="mt-1 text-sm text-[#4B5563]">
          Saved via management approvals
        </p>
      </div>

      {/* 3. PKR At Risk */}
      <div
        className={`rounded-2xl border px-5 py-4.5 shadow-2xs transition-colors ${
          pkrAtRisk > 0
            ? "border-[#FECDD3] bg-[#FFF1F2]/70"
            : "border-[#E2DFD7] bg-white"
        }`}
      >
        <p
          className={`text-sm font-medium ${
            pkrAtRisk > 0 ? "text-[#9F1239]" : "text-[#4B5563]"
          }`}
        >
          PKR At Risk
        </p>
        <p
          className={`mt-2 font-mono text-[28px] leading-tight font-bold tracking-tight tabular-nums ${
            pkrAtRisk > 0 ? "text-[#BE123C]" : "text-[#111827]"
          }`}
        >
          <AnimatedNumber value={pkrAtRisk} format={formatPkr} />
        </p>
        <p
          className={`mt-1 text-sm ${
            pkrAtRisk > 0 ? "text-[#9F1239]" : "text-[#4B5563]"
          }`}
        >
          {pkrAtRisk > 0 ? "Late penalty exposure" : "No cutoff fines at risk"}
        </p>
      </div>
    </section>
  );
}
