"use client";

import React from "react";
import { motion, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/cn";

export type BeamState = "idle" | "alert" | "approved" | "batch";

interface DataBeamConnectorProps {
  state: BeamState;
  pulseNonce?: number;
  className?: string;
}

const STATE_PALETTE: Record<
  BeamState,
  {
    stroke: string;
    glow: string;
    dot: string;
    badgeBg: string;
    badgeBorder: string;
    badgeText: string;
    label: string;
    duration: number;
  }
> = {
  idle: {
    stroke: "#065F46",
    glow: "rgba(6, 95, 70, 0.32)",
    dot: "#10B981",
    badgeBg: "bg-white",
    badgeBorder: "border-[#E2DFD7]",
    badgeText: "text-[#065F46]",
    label: "Live Sync",
    duration: 2.8,
  },
  alert: {
    stroke: "#BE123C",
    glow: "rgba(190, 18, 60, 0.45)",
    dot: "#F59E0B",
    badgeBg: "bg-[#FFF1F2]",
    badgeBorder: "border-[#FECDD3]",
    badgeText: "text-[#BE123C]",
    label: "Alert Pulse",
    duration: 1.1,
  },
  approved: {
    stroke: "#047857",
    glow: "rgba(16, 185, 129, 0.55)",
    dot: "#10B981",
    badgeBg: "bg-[#ECFDF5]",
    badgeBorder: "border-[#A7F3D0]",
    badgeText: "text-[#065F46]",
    label: "HITL Synced",
    duration: 1.4,
  },
  batch: {
    stroke: "#065F46",
    glow: "rgba(16, 185, 129, 0.45)",
    dot: "#10B981",
    badgeBg: "bg-[#ECFDF5]",
    badgeBorder: "border-[#A7F3D0]",
    badgeText: "text-[#065F46]",
    label: "+40 Logged",
    duration: 1.5,
  },
};

export function DataBeamConnector({
  state,
  pulseNonce = 0,
  className,
}: DataBeamConnectorProps) {
  const prefersReducedMotion = useReducedMotion();
  const palette = STATE_PALETTE[state];

  return (
    <div
      aria-hidden="true"
      className={cn(
        "relative flex items-center justify-center select-none",
        className,
      )}
    >
      {/* Desktop Horizontal Curved SVG Beam */}
      <div className="hidden h-full w-full flex-col items-center justify-center lg:flex">
        <div className="relative flex w-full items-center justify-center">
          <svg
            viewBox="0 0 84 180"
            fill="none"
            className="h-44 w-full overflow-visible"
            preserveAspectRatio="none"
          >
            {/* Base dashed track */}
            <path
              d="M 4 56 C 32 56, 52 90, 80 90"
              stroke="#CFCBC0"
              strokeWidth="1.75"
              strokeDasharray="4 4"
              strokeLinecap="round"
            />
            <path
              d="M 4 124 C 32 124, 52 90, 80 90"
              stroke="#CFCBC0"
              strokeWidth="1.75"
              strokeDasharray="4 4"
              strokeLinecap="round"
            />

            {/* Primary glowing animated signal path */}
            <motion.path
              key={`h-beam-1-${state}-${pulseNonce}`}
              d="M 4 56 C 32 56, 52 90, 80 90"
              stroke={palette.stroke}
              strokeWidth={state === "idle" ? 2 : 2.75}
              strokeLinecap="round"
              strokeDasharray="24 96"
              animate={
                prefersReducedMotion
                  ? { strokeDashoffset: 0, opacity: 0.7 }
                  : { strokeDashoffset: [120, -120] }
              }
              transition={
                prefersReducedMotion
                  ? { duration: 0.2 }
                  : {
                      duration: palette.duration,
                      repeat: Infinity,
                      ease: "linear",
                    }
              }
              style={{
                filter: `drop-shadow(0 0 5px ${palette.glow})`,
              }}
            />

            {/* Secondary return / parallel stream */}
            <motion.path
              key={`h-beam-2-${state}-${pulseNonce}`}
              d="M 4 124 C 32 124, 52 90, 80 90"
              stroke={state === "alert" ? "#B45309" : palette.dot}
              strokeWidth={state === "idle" ? 1.75 : 2.25}
              strokeLinecap="round"
              strokeDasharray="18 102"
              animate={
                prefersReducedMotion
                  ? { strokeDashoffset: 0, opacity: 0.6 }
                  : { strokeDashoffset: [120, -120] }
              }
              transition={
                prefersReducedMotion
                  ? { duration: 0.2 }
                  : {
                      duration: palette.duration * 1.15,
                      delay: palette.duration * 0.35,
                      repeat: Infinity,
                      ease: "linear",
                    }
              }
              style={{
                filter: `drop-shadow(0 0 4px ${palette.glow})`,
              }}
            />

            {/* Endpoint anchor nodes */}
            <circle cx="4" cy="56" r="3.5" fill={palette.stroke} />
            <circle cx="4" cy="124" r="3" fill={palette.dot} />
            <motion.circle
              cx="80"
              cy="90"
              r="4.5"
              fill={palette.stroke}
              animate={
                prefersReducedMotion
                  ? undefined
                  : state === "alert" || state === "approved"
                    ? { scale: [1, 1.45, 1], opacity: [1, 0.7, 1] }
                    : { scale: [1, 1.18, 1] }
              }
              transition={{
                duration: state === "idle" ? 2.2 : 0.9,
                repeat: Infinity,
              }}
            />
          </svg>

          {/* Center status micro-pill */}
          <motion.span
            key={`pill-d-${state}`}
            initial={prefersReducedMotion ? undefined : { scale: 0.92, opacity: 0.7 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.2 }}
            className={cn(
              "absolute inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px] font-bold whitespace-nowrap shadow-xs transition-colors",
              palette.badgeBg,
              palette.badgeBorder,
              palette.badgeText,
            )}
          >
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                !prefersReducedMotion && "animate-pulse",
              )}
              style={{ backgroundColor: palette.stroke }}
            />
            <span>{palette.label}</span>
          </motion.span>
        </div>
      </div>

      {/* Mobile Vertical SVG Beam */}
      <div className="flex h-12 w-full items-center justify-center lg:hidden">
        <div className="relative flex h-full w-40 items-center justify-center">
          <svg viewBox="0 0 160 48" fill="none" className="h-12 w-40">
            <path
              d="M 80 4 L 80 44"
              stroke="#CFCBC0"
              strokeWidth="2"
              strokeDasharray="4 4"
              strokeLinecap="round"
            />
            <motion.path
              key={`v-beam-${state}-${pulseNonce}`}
              d="M 80 4 L 80 44"
              stroke={palette.stroke}
              strokeWidth="3"
              strokeLinecap="round"
              strokeDasharray="14 36"
              animate={
                prefersReducedMotion
                  ? { strokeDashoffset: 0 }
                  : { strokeDashoffset: [50, -50] }
              }
              transition={
                prefersReducedMotion
                  ? { duration: 0.2 }
                  : {
                      duration: palette.duration * 0.75,
                      repeat: Infinity,
                      ease: "linear",
                    }
              }
              style={{
                filter: `drop-shadow(0 0 5px ${palette.glow})`,
              }}
            />
            <circle cx="80" cy="5" r="3" fill={palette.stroke} />
            <circle cx="80" cy="43" r="3.5" fill={palette.stroke} />
          </svg>

          <span
            className={cn(
              "absolute inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-xs font-bold shadow-xs",
              palette.badgeBg,
              palette.badgeBorder,
              palette.badgeText,
            )}
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: palette.stroke }}
            />
            <span>{palette.label}</span>
          </span>
        </div>
      </div>
    </div>
  );
}
