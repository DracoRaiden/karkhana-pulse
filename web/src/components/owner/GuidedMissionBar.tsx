"use client";

import React from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  BellRing,
  CheckCircle2,
  Cpu,
  Loader2,
  QrCode,
  RotateCcw,
  Sparkles,
  UploadCloud,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import { formatPkr } from "@/lib/format";

export type MissionStep = 1 | 2 | 3 | 4;

interface GuidedMissionBarProps {
  visible: boolean;
  step: MissionStep;
  ordersCount: number;
  pkrSavedToday: number;
  pkrAtRisk: number;
  pendingCount: number;
  isSimulatingCrisis: boolean;
  isResetting: boolean;
  onAdvanceToCrisis: () => void;
  onSimulateCrisis: () => void;
  onOpenFloorQr: () => void;
  onOpenApprovals: (tab?: "pending" | "resolved") => void;
  onOpenBootstrap: () => void;
  onOpenWagesStock: () => void;
  onResetDemo: () => void;
  onDismiss: () => void;
}

const STEP_LABELS = [
  { num: 1, label: "1. Explore Baseline" },
  { num: 2, label: "2. Trigger Floor Crisis" },
  { num: 3, label: "3. Approve Recovery" },
] as const;

export function GuidedMissionBar({
  visible,
  step,
  ordersCount,
  pkrSavedToday,
  pkrAtRisk,
  pendingCount,
  isSimulatingCrisis,
  isResetting,
  onAdvanceToCrisis,
  onSimulateCrisis,
  onOpenFloorQr,
  onOpenApprovals,
  onOpenBootstrap,
  onOpenWagesStock,
  onResetDemo,
  onDismiss,
}: GuidedMissionBarProps) {
  const prefersReducedMotion = useReducedMotion();
  const isCompleted = step === 4;
  const protectedDelta = Math.max(0, pkrSavedToday - 12500);

  return (
    <AnimatePresence>
      {visible && (
        <motion.section
          key="guided-mission-bar"
          initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -10, scale: 0.99 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -10, scale: 0.99 }}
          transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
          aria-label="Guided 3-step demo walkthrough"
          className={`mt-5 rounded-2xl border p-5 shadow-xs sm:p-6 ${
            isCompleted
              ? "border-[#A7F3D0] bg-[#ECFDF5]"
              : "border-[#E2DFD7] bg-white"
          }`}
        >
      {/* Top Progress Strip + Dismiss */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2DFD7]/80 pb-4">
        <div className="flex flex-wrap items-center gap-2">
          {STEP_LABELS.map((item) => {
            const done = step > item.num;
            const current = step === item.num;
            return (
              <span
                key={item.num}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-sm font-semibold transition-colors ${
                  done
                    ? "bg-[#ECFDF5] text-[#047857] ring-1 ring-[#A7F3D0]"
                    : current
                      ? "bg-[#065F46] text-white"
                      : "bg-[#F7F6F2] text-[#4B5563] ring-1 ring-[#E2DFD7]"
                }`}
              >
                {done && <CheckCircle2 className="h-4 w-4" />}
                <span>{item.label}</span>
              </span>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Hide guided mission bar"
          className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-[#4B5563] transition-colors hover:bg-[#F7F6F2] hover:text-[#111827] cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Step 1: Explore Baseline */}
      {step === 1 && (
        <div className="mt-4 flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-[#111827]">
              Step 1 · Explore Your Live Workshop Baseline
            </h2>
            <p className="mt-1 text-base leading-relaxed text-[#374151]">
              Al-Faisal Stitching Unit currently has{" "}
              <strong className="font-mono text-[#111827]">
                {ordersCount} active orders
              </strong>{" "}
              and{" "}
              <strong className="font-mono text-[#047857]">
                {formatPkr(pkrSavedToday)}
              </strong>{" "}
              protected today. Click any order card below to inspect details, or
              move to Step 2 to test a live floor disruption.
            </p>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row lg:shrink-0">
            <button
              type="button"
              onClick={onOpenBootstrap}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] px-4 text-base font-semibold text-[#111827] transition-colors hover:border-[#CFCBC0] hover:bg-[#EFECE4] cursor-pointer"
            >
              <UploadCloud className="h-4 w-4 text-[#065F46]" />
              <span>Try Day-0 Bootstrap</span>
            </button>

            <button
              type="button"
              onClick={onAdvanceToCrisis}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#065F46] px-5 text-base font-semibold text-white shadow-xs transition-colors hover:bg-[#047857] cursor-pointer"
            >
              <span>Next: Trigger Floor Crisis</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Step 2: Trigger Live Floor Disruption */}
      {step === 2 && (
        <div className="mt-4 flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-[#111827]">
              Step 2 · Trigger a Live Floor Disruption
            </h2>
            <p className="mt-1 text-base leading-relaxed text-[#374151]">
              Fire the real Scenario 1 pipeline right here (uploads{" "}
              <span className="font-mono text-sm font-semibold">
                oil_stain_polo.png
              </span>{" "}
              + Roman Urdu report for{" "}
              <span className="font-mono text-sm font-semibold">ORD-402</span>),
              or scan the QR code to send a voice note or photo from your phone.
            </p>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row lg:shrink-0">
            <button
              type="button"
              onClick={onSimulateCrisis}
              disabled={isSimulatingCrisis}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#065F46] px-5 text-base font-semibold text-white shadow-xs transition-colors hover:bg-[#047857] disabled:cursor-not-allowed disabled:opacity-65 cursor-pointer"
            >
              {isSimulatingCrisis ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  <span>Running Bedrock + Ripple Engine…</span>
                </>
              ) : (
                <>
                  <Zap className="h-5 w-5" />
                  <span>Simulate Floor Crisis</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onOpenFloorQr}
              disabled={isSimulatingCrisis}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] px-4 text-base font-semibold text-[#111827] transition-colors hover:border-[#CFCBC0] hover:bg-[#EFECE4] cursor-pointer"
            >
              <QrCode className="h-5 w-5 text-[#065F46]" />
              <span>Open /floor on Phone</span>
            </button>
          </div>
        </div>
      )}

      {/* Step 3: Review & Approve Recovery */}
      {step === 3 && (
        <div className="mt-4 flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-[#111827]">
              Step 3 · Review &amp; Approve the AI Recovery Plan
            </h2>
            <p className="mt-1 text-base leading-relaxed text-[#374151]">
              <strong className="font-mono text-[#BE123C]">ORD-402</strong> is
              delayed with{" "}
              <strong className="font-mono text-[#BE123C]">
                {formatPkr(pkrAtRisk > 0 ? pkrAtRisk : 45000)}
              </strong>{" "}
              at risk. Tap below to inspect the PKR 1,680 overtime rescue,
              defect photo, and AWS Step Functions HITL gate.
            </p>
          </div>

          <button
            type="button"
            onClick={() => onOpenApprovals("pending")}
            className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#065F46] px-6 text-base font-semibold text-white shadow-sm transition-colors hover:bg-[#047857] cursor-pointer"
          >
            <BellRing className="h-5 w-5" />
            <span>Open Approvals Queue ({pendingCount})</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Step 4: Completed State */}
      {step === 4 && (
        <div className="mt-4 flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#065F46] text-white">
              <Sparkles className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-lg font-bold text-[#111827]">
                Demo Complete! You protected{" "}
                <span className="font-mono text-[#047857]">
                  {formatPkr(protectedDelta > 0 ? protectedDelta : pkrSavedToday)}
                </span>{" "}
                via AWS Step Functions HITL
              </h2>
              <p className="mt-1 text-base text-[#374151]">
                Total protected today is now{" "}
                <strong className="font-mono text-[#047857]">
                  {formatPkr(pkrSavedToday)}
                </strong>
                . Explore the Karigar Wages ledger, inspect AWS Execution Proof,
                or reset to replay.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 lg:shrink-0">
            <button
              type="button"
              onClick={onOpenWagesStock}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#A7F3D0] bg-white px-4 text-sm font-semibold text-[#065F46] hover:bg-[#F7F6F2] cursor-pointer"
            >
              <Wallet className="h-4 w-4" />
              <span>Wages &amp; Stock</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenApprovals("resolved")}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#A7F3D0] bg-white px-4 text-sm font-semibold text-[#065F46] hover:bg-[#F7F6F2] cursor-pointer"
            >
              <Cpu className="h-4 w-4" />
              <span>AWS Proof</span>
            </button>

            <button
              type="button"
              onClick={onResetDemo}
              disabled={isResetting}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#065F46] px-4 text-sm font-semibold text-white hover:bg-[#047857] disabled:opacity-60 cursor-pointer"
            >
              <RotateCcw
                className={`h-4 w-4 ${isResetting ? "animate-spin" : ""}`}
              />
              <span>Reset Demo</span>
            </button>
          </div>
        </div>
      )}
        </motion.section>
      )}
    </AnimatePresence>
  );
}
