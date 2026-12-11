"use client";

import React from "react";
import { cn } from "@/lib/cn";

export interface TelemetryPill {
  id: string;
  label: string;
  tone: "emerald" | "amber" | "ink";
}

const DEFAULT_TELEMETRY_PILLS: TelemetryPill[] = [
  { id: "ord-402", label: "ORD-402 · 145/200 stitched", tone: "emerald" },
  { id: "nova-qc", label: "Nova 2 Lite · Vision QC Active", tone: "emerald" },
  { id: "voxtral", label: "Voxtral · Urdu Voice Ready", tone: "emerald" },
  { id: "sfn-hitl", label: "Step Functions · HITL Armed", tone: "amber" },
  { id: "mat-01", label: "MAT-01 · 26.0m Monitored", tone: "ink" },
  { id: "alfaisal", label: "Al-Faisal Unit · Synthetic Data", tone: "ink" },
  { id: "shield", label: "Profit Shield · PKR 43,320 Guarded", tone: "emerald" },
  { id: "ledger", label: "Karigar Ledger · Zero Auto-Cut", tone: "amber" },
];

const DOT_TONES: Record<TelemetryPill["tone"], string> = {
  emerald: "bg-[#065F46]",
  amber: "bg-[#B45309]",
  ink: "bg-[#374151]",
};

interface TelemetryMarqueeProps {
  items?: TelemetryPill[];
  className?: string;
}

export function TelemetryMarquee({
  items = DEFAULT_TELEMETRY_PILLS,
  className,
}: TelemetryMarqueeProps) {
  const renderTrack = (copyKey: string, ariaHidden?: boolean) => (
    <div
      key={copyKey}
      aria-hidden={ariaHidden}
      className="kp-marquee-track flex shrink-0 items-center gap-3 pr-3"
    >
      {items.map((item) => (
        <span
          key={`${copyKey}-${item.id}`}
          className="inline-flex shrink-0 items-center gap-2 rounded-full border border-[#E2DFD7] bg-white px-4 py-2 font-mono text-sm font-semibold text-[#111827] shadow-[0_1px_2px_rgba(17,24,39,0.03)] transition-colors hover:border-[#065F46]/40 hover:bg-[#ECFDF5]/40"
        >
          <span className="relative flex h-2 w-2 shrink-0">
            <span
              className={cn(
                "absolute inline-flex h-full w-full animate-ping rounded-full opacity-50",
                DOT_TONES[item.tone],
              )}
            />
            <span
              className={cn(
                "relative inline-flex h-2 w-2 rounded-full",
                DOT_TONES[item.tone],
              )}
            />
          </span>
          <span className="whitespace-nowrap">{item.label}</span>
        </span>
      ))}
    </div>
  );

  return (
    <div
      aria-label="Live workshop and AWS pipeline status ribbon"
      className={cn(
        "kp-marquee-group relative w-full overflow-x-clip border-b border-[#E2DFD7] bg-[#F7F6F2] py-3.5 select-none",
        className,
      )}
    >
      {/* Left & Right paper-canvas fade masks */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 z-10 w-12 bg-gradient-to-r from-[#F7F6F2] to-transparent sm:w-24"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 z-10 w-12 bg-gradient-to-l from-[#F7F6F2] to-transparent sm:w-24"
      />

      <div className="flex w-max">
        {renderTrack("track-a", false)}
        {renderTrack("track-b", true)}
      </div>
    </div>
  );
}
