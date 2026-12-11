"use client";

import React, { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  Calculator,
  Clock,
  Layers,
  MessageSquareWarning,
  Mic,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { LandingBackdrop } from "@/components/landing/LandingBackdrop";

type Mode = "before" | "after";

const CHAOS_CARDS = [
  {
    text: "Master Tariq: machine ruk gayi",
    tag: "Unread 3h ago",
    tilt: "sm:-rotate-2",
    offset: "sm:ml-0",
    tone: "border-[#FDE68A] bg-[#FEF3C7]/60 text-[#B45309]",
  },
  {
    text: "15 shirts pe stain lag gaya",
    tag: "No fabric stock update",
    tilt: "sm:rotate-1",
    offset: "sm:ml-6",
    tone: "border-[#FECDD3] bg-[#FFF1F2] text-[#BE123C]",
  },
  {
    text: "DHL pickup at 5 PM!",
    tag: "Missed cutoff",
    tilt: "sm:-rotate-1",
    offset: "sm:ml-2",
    tone: "border-[#FECDD3] bg-[#FFF1F2] text-[#BE123C]",
  },
] as const;

const PROBLEM_METERS = [
  {
    metric: "-PKR 45,000",
    label: "Late buyer penalty",
    fill: "88%",
    icon: AlertTriangle,
  },
  {
    metric: "Fabric empty",
    label: "Found out too late",
    fill: "14%",
    icon: Layers,
  },
  {
    metric: "Wage fights",
    label: "No piece-rate proof",
    fill: "76%",
    icon: Wallet,
  },
] as const;

const CALM_STEPS = [
  {
    num: "01",
    title: "Floor talks in Urdu",
    caption: "Voice or photo",
    chip: "Voxtral Audio",
    icon: Mic,
  },
  {
    num: "02",
    title: "AI does the math",
    caption: "Delays, fabric & wages",
    chip: "Bedrock Nova",
    icon: Calculator,
  },
  {
    num: "03",
    title: "Owner taps Approve",
    caption: "Nothing moves without you",
    chip: "Step Functions",
    icon: ShieldCheck,
  },
] as const;

const SOLUTION_METERS = [
  {
    metric: "+PKR 43,320",
    label: "Penalty prevented early",
    fill: "94%",
    icon: ShieldCheck,
  },
  {
    metric: "Auto-PO drafted",
    label: "Restock before stall",
    fill: "86%",
    icon: Layers,
  },
  {
    metric: "Fair pay slips",
    label: "Zero auto-deductions",
    fill: "100%",
    icon: Wallet,
  },
] as const;

export function BeforeAfterSection() {
  const [mode, setMode] = useState<Mode>("before");
  const prefersReducedMotion = useReducedMotion();

  return (
    <section
      id="before-after"
      className="relative scroll-mt-18 flex min-h-[100dvh] flex-col justify-center overflow-hidden border-b border-[#E2DFD7] bg-[#F7F6F2] py-28 sm:py-36 lg:py-44"
    >
      <LandingBackdrop variant="beforeAfter" />
      <div className="relative z-10 mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8">
        {/* Header + Tactile Segmented Toggle */}
        <div className="flex flex-col items-center text-center">
          <h2 className="text-[30px] leading-tight font-extrabold tracking-tight text-[#111827] sm:text-4xl">
            From WhatsApp chaos to calm control.
          </h2>

          <div
            role="tablist"
            aria-label="Compare before and after Karkhana Pulse"
            className="mt-7 inline-grid w-full max-w-xl grid-cols-2 rounded-2xl border border-[#E2DFD7] bg-white p-1.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "before"}
              onClick={() => setMode("before")}
              className={`relative min-h-12 rounded-xl px-3 py-2 text-sm leading-tight font-bold transition-colors sm:px-5 sm:text-base cursor-pointer ${
                mode === "before"
                  ? "text-white"
                  : "text-[#374151] hover:text-[#111827]"
              }`}
            >
              {mode === "before" && (
                <motion.span
                  layoutId="before-after-pill"
                  transition={{ type: "spring", stiffness: 420, damping: 34 }}
                  className="absolute inset-0 rounded-xl bg-[#BE123C] shadow-xs"
                />
              )}
              <span className="relative z-10">Without Us (Problem)</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={mode === "after"}
              onClick={() => setMode("after")}
              className={`relative min-h-12 rounded-xl px-3 py-2 text-sm leading-tight font-bold transition-colors sm:px-5 sm:text-base cursor-pointer ${
                mode === "after"
                  ? "text-white"
                  : "text-[#374151] hover:text-[#111827]"
              }`}
            >
              {mode === "after" && (
                <motion.span
                  layoutId="before-after-pill"
                  transition={{ type: "spring", stiffness: 420, damping: 34 }}
                  className="absolute inset-0 rounded-xl bg-[#065F46] shadow-xs"
                />
              )}
              <span className="relative z-10">
                With Karkhana Pulse (Solution)
              </span>
            </button>
          </div>
        </div>

        {/* Single Morphing Visual Canvas */}
        <div className="mt-8 overflow-hidden rounded-3xl border border-[#E2DFD7] bg-white p-4 shadow-xs sm:p-8">
          <AnimatePresence mode="wait">
            {mode === "before" ? (
              <motion.div
                key="scene-before"
                initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -10 }}
                transition={{ duration: 0.24 }}
                className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12 lg:gap-8"
              >
                {/* Left: 3 Messy Overlapping Chat / Clipboard Cards */}
                <div className="space-y-3.5 px-1 py-1 lg:col-span-7">
                  {CHAOS_CARDS.map((card, index) => (
                    <motion.div
                      key={card.text}
                      initial={
                        prefersReducedMotion
                          ? { opacity: 0 }
                          : { opacity: 0, x: -14, y: 8 }
                      }
                      animate={{ opacity: 1, x: 0, y: 0 }}
                      transition={{ duration: 0.26, delay: index * 0.06 }}
                      className={`rounded-2xl border border-[#E2DFD7] bg-white p-4 shadow-sm ${card.tilt} ${card.offset}`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FFF1F2] text-[#BE123C]">
                            <MessageSquareWarning className="h-5 w-5" />
                          </span>
                          <p className="text-base font-bold text-[#111827]">
                            &ldquo;{card.text}&rdquo;
                          </p>
                        </div>

                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-sm font-bold ${card.tone}`}
                        >
                          <Clock className="h-3.5 w-3.5" />
                          <span>{card.tag}</span>
                        </span>
                      </div>
                    </motion.div>
                  ))}
                </div>

                {/* Right: 3 Crimson Impact Meters */}
                <div className="space-y-3 lg:col-span-5">
                  {PROBLEM_METERS.map((item) => {
                    const Icon = item.icon;
                    return (
                      <div
                        key={item.metric}
                        className="rounded-2xl border border-[#FECDD3] bg-[#FFF1F2] p-4"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5">
                            <Icon className="h-5 w-5 shrink-0 text-[#BE123C]" />
                            <span className="font-mono text-lg font-extrabold text-[#BE123C] tabular-nums">
                              {item.metric}
                            </span>
                          </div>
                          <span className="text-sm font-semibold text-[#374151]">
                            {item.label}
                          </span>
                        </div>
                        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white">
                          <motion.div
                            initial={{ width: "0%" }}
                            animate={{ width: item.fill }}
                            transition={{ duration: 0.45, ease: "easeOut" }}
                            className="h-full rounded-full bg-[#BE123C]/80"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="scene-after"
                initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -10 }}
                transition={{ duration: 0.24 }}
                className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12 lg:gap-8"
              >
                {/* Left: Clean 3-Step Horizontal Flow (Vertical on Mobile) */}
                <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-stretch lg:col-span-7">
                  {CALM_STEPS.map((step, index) => {
                    const Icon = step.icon;
                    return (
                      <React.Fragment key={step.num}>
                        <motion.div
                          initial={
                            prefersReducedMotion
                              ? { opacity: 0 }
                              : { opacity: 0, y: 10 }
                          }
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.24, delay: index * 0.07 }}
                          className="flex flex-1 flex-col justify-between rounded-2xl border border-[#A7F3D0] bg-white p-4 shadow-xs"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#065F46]">
                                <Icon className="h-5 w-5" />
                              </span>
                              <span className="font-mono text-sm font-bold text-[#4B5563]">
                                {step.num}
                              </span>
                            </div>

                            <h3 className="mt-4 text-base font-bold text-[#111827]">
                              {step.title}
                            </h3>
                            <p className="mt-1 text-sm text-[#374151]">
                              {step.caption}
                            </p>
                          </div>

                          <span className="mt-4 inline-flex w-fit rounded-full border border-[#E2DFD7] bg-[#F7F6F2] px-2.5 py-0.5 font-mono text-sm font-semibold text-[#374151]">
                            {step.chip}
                          </span>
                        </motion.div>

                        {index < CALM_STEPS.length - 1 && (
                          <div className="flex items-center justify-center text-[#065F46]">
                            <ArrowDown className="h-5 w-5 sm:hidden" />
                            <ArrowRight className="hidden h-5 w-5 sm:block" />
                          </div>
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>

                {/* Right: 3 Matching Emerald Outcome Meters */}
                <div className="space-y-3 lg:col-span-5">
                  {SOLUTION_METERS.map((item) => {
                    const Icon = item.icon;
                    return (
                      <div
                        key={item.metric}
                        className="rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5] p-4"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5">
                            <Icon className="h-5 w-5 shrink-0 text-[#065F46]" />
                            <span className="font-mono text-lg font-extrabold text-[#065F46] tabular-nums">
                              {item.metric}
                            </span>
                          </div>
                          <span className="text-sm font-semibold text-[#374151]">
                            {item.label}
                          </span>
                        </div>
                        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white">
                          <motion.div
                            initial={{ width: "0%" }}
                            animate={{ width: item.fill }}
                            transition={{ duration: 0.45, ease: "easeOut" }}
                            className="h-full rounded-full bg-[#065F46]"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </section>
  );
}
