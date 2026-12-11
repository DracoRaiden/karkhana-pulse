"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  BellRing,
  Layers,
  ShieldCheck,
} from "lucide-react";
import type { WorkshopStateSnapshot } from "@/types/contracts";
import { formatPkr } from "@/lib/format";

interface ValueKpiStripProps {
  state: WorkshopStateSnapshot | null;
  loading: boolean;
  onOpenApprovals: () => void;
}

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
      const timer = setTimeout(() => setPulseSaved(false), 2200);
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
      className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4"
    >
      {/* 1. Active Orders */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-500">
            Active Orders
          </span>
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
            <Layers className="h-3.5 w-3.5" />
          </span>
        </div>
        <p className="mt-2.5 font-mono text-2xl font-bold tracking-tight text-slate-900 tabular-nums sm:text-[28px]">
          {loading && !state ? "—" : totalOrders}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="font-medium text-emerald-700 tabular-nums">
            {onTrackCount} on track
          </span>
          <span className="text-slate-300">·</span>
          <span
            className={`font-medium tabular-nums ${
              impactedCount > 0 ? "text-rose-600" : "text-slate-500"
            }`}
          >
            {impactedCount} delayed / at risk
          </span>
        </div>
      </div>

      {/* 2. PKR Protected Today */}
      <div
        className={`rounded-2xl border bg-white p-4 shadow-2xs transition-all sm:p-5 ${
          pulseSaved
            ? "animate-live-ring border-emerald-400 bg-emerald-50/30"
            : "border-slate-200"
        }`}
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-500">
            PKR Protected Today
          </span>
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
            <ShieldCheck className="h-3.5 w-3.5" />
          </span>
        </div>
        <p className="mt-2.5 break-words font-mono text-xl font-bold tracking-tight text-emerald-700 tabular-nums sm:text-2xl lg:text-[28px]">
          {loading && !state ? "—" : formatPkr(pkrSavedToday)}
        </p>
        <p className="mt-2 text-[11px] font-medium text-slate-500">
          Net penalties &amp; margin saved via HITL
        </p>
      </div>

      {/* 3. PKR At Risk */}
      <div
        className={`rounded-2xl border p-4 shadow-2xs transition-colors sm:p-5 ${
          pkrAtRisk > 0
            ? "border-rose-200 bg-rose-50/35"
            : "border-slate-200 bg-white"
        }`}
      >
        <div className="flex items-center justify-between">
          <span
            className={`text-xs font-semibold ${
              pkrAtRisk > 0 ? "text-rose-700" : "text-slate-500"
            }`}
          >
            PKR At Risk
          </span>
          <span
            className={`inline-flex h-7 w-7 items-center justify-center rounded-lg ${
              pkrAtRisk > 0
                ? "bg-rose-100 text-rose-600"
                : "bg-slate-100 text-slate-500"
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5" />
          </span>
        </div>
        <p
          className={`mt-2.5 break-words font-mono text-xl font-bold tracking-tight tabular-nums sm:text-2xl lg:text-[28px] ${
            pkrAtRisk > 0 ? "text-rose-600" : "text-slate-900"
          }`}
        >
          {loading && !state ? "—" : formatPkr(pkrAtRisk)}
        </p>
        <p className="mt-2 text-[11px] font-medium text-slate-500">
          {pkrAtRisk > 0
            ? "Export cutoff exposure awaiting action"
            : "No active cutoff penalty exposure"}
        </p>
      </div>

      {/* 4. Pending HITL Approvals (Interactive) */}
      <button
        type="button"
        onClick={onOpenApprovals}
        className={`group flex flex-col justify-between rounded-2xl border p-4 text-left shadow-2xs transition-all cursor-pointer sm:p-5 ${
          pendingCount > 0
            ? "border-amber-300 bg-amber-50/45 hover:border-amber-400 hover:bg-amber-50/70"
            : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/50"
        }`}
      >
        <div className="flex w-full items-center justify-between">
          <span
            className={`text-xs font-semibold ${
              pendingCount > 0 ? "text-amber-900" : "text-slate-500"
            }`}
          >
            Pending HITL Approvals
          </span>
          <span
            className={`relative inline-flex h-7 w-7 items-center justify-center rounded-lg ${
              pendingCount > 0
                ? "bg-amber-100 text-amber-700"
                : "bg-slate-100 text-slate-500"
            }`}
          >
            {pendingCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-500 opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-amber-500" />
              </span>
            )}
            <BellRing className="h-3.5 w-3.5" />
          </span>
        </div>

        <div className="mt-2.5 flex items-baseline justify-between gap-2">
          <p
            className={`font-mono text-2xl font-bold tracking-tight tabular-nums sm:text-[28px] ${
              pendingCount > 0 ? "text-amber-800" : "text-slate-900"
            }`}
          >
            {loading && !state ? "—" : pendingCount}
          </p>
          <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-slate-600 transition-transform group-hover:translate-x-0.5">
            Open queue
            <ArrowUpRight className="h-3.5 w-3.5" />
          </span>
        </div>

        <p className="mt-2 text-[11px] font-medium text-slate-500">
          {pendingCount > 0
            ? "Owner sign-off required before dispatch"
            : "All Step Functions gates clear"}
        </p>
      </button>
    </section>
  );
}
