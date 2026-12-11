"use client";

import React, { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BellRing,
  Compass,
  ExternalLink,
  Kanban,
  QrCode,
  UploadCloud,
  Wallet,
  X,
} from "lucide-react";

type OwnerTab = "twin" | "wages-stock" | "bootstrap";

interface JudgeTourPopoverProps {
  open: boolean;
  onClose: () => void;
  onSelectTab: (tab: OwnerTab) => void;
  onOpenApprovals: () => void;
  onOpenFloorQr: () => void;
}

export function JudgeTourPopover({
  open,
  onClose,
  onSelectTab,
  onOpenApprovals,
  onOpenFloorQr,
}: JudgeTourPopoverProps) {
  const [stepIndex, setStepIndex] = useState<number>(0);

  if (!open) return null;

  const totalSteps = 4;

  const handleGoToStep = (next: number) => {
    const clamped = Math.max(0, Math.min(totalSteps - 1, next));
    setStepIndex(clamped);
    if (clamped === 0) {
      onSelectTab("twin");
    }
  };

  return (
    <aside
      role="region"
      aria-label="Judge Interactive Walkthrough"
      className="animate-fade-up fixed inset-x-3 bottom-3 z-40 sm:inset-x-auto sm:right-5 sm:bottom-5 sm:w-[390px]"
    >
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-slate-900/15 ring-1 ring-slate-900/5">
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-900 px-4 py-3 text-white">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-300">
              <Compass className="h-3.5 w-3.5" />
            </span>
            <span className="text-xs font-bold tracking-tight">
              Judge Interactive Tour
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="rounded-full bg-white/15 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-100 tabular-nums">
              {stepIndex + 1} / {totalSteps}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1 text-slate-300 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
              aria-label="Dismiss judge tour"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="grid grid-cols-4 gap-1 bg-slate-100 px-4 py-1.5">
          {[0, 1, 2, 3].map((idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => handleGoToStep(idx)}
              className={`h-1.5 rounded-full transition-colors cursor-pointer ${
                idx <= stepIndex ? "bg-emerald-500" : "bg-slate-300"
              }`}
              aria-label={`Jump to tour step ${idx + 1}`}
            />
          ))}
        </div>

        {/* Step Content */}
        <div className="p-4">
          {stepIndex === 0 && (
            <div>
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                <Kanban className="h-3.5 w-3.5" />
                <span>Step 1 · Digital Production Twin</span>
              </div>
              <h3 className="mt-1 text-sm font-bold text-slate-900">
                Live 4-Stage Factory Kanban
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                Inspect the synthetic Al-Faisal Stitching baseline: 6 orders
                across Cutting, Stitching, QC, and Dispatch. Watch hero export
                order{" "}
                <span className="rounded bg-slate-900 px-1 py-0.5 font-mono text-[10px] font-bold text-white">
                  ORD-402
                </span>{" "}
                carrying a{" "}
                <strong className="font-mono text-slate-900">PKR 45,000</strong>{" "}
                air-cargo late penalty.
              </p>
              <button
                type="button"
                onClick={() => onSelectTab("twin")}
                className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <Kanban className="h-3.5 w-3.5 text-emerald-600" />
                <span>Focus Production Twin</span>
              </button>
            </div>
          )}

          {stepIndex === 1 && (
            <div>
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-700">
                <QrCode className="h-3.5 w-3.5" />
                <span>Step 2 · Trigger Live Floor Chaos</span>
              </div>
              <h3 className="mt-1 text-sm font-bold text-slate-900">
                Fire Scenario 1 from Phone or Tab
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                Open the WhatsApp-style Floor Master app and trigger{" "}
                <strong>Scenario 1 (Juki Machine Jam + 15 Oil-Stained Polos)</strong>.
                Watch{" "}
                <span className="font-mono font-semibold text-slate-800">
                  ORD-402
                </span>{" "}
                flip to{" "}
                <span className="font-semibold text-rose-600">AT_RISK</span> and
                PKR 45,000 appear live over WebSocket.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <a
                  href="/floor"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-[11px] font-semibold text-white hover:bg-slate-800"
                >
                  <span>Open /floor in New Tab</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
                <button
                  type="button"
                  onClick={onOpenFloorQr}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <QrCode className="h-3.5 w-3.5 text-slate-600" />
                  <span>Pop Floor QR</span>
                </button>
              </div>
            </div>
          )}

          {stepIndex === 2 && (
            <div>
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-indigo-700">
                <BellRing className="h-3.5 w-3.5" />
                <span>Step 3 · Profit Shield &amp; AWS Step Functions HITL</span>
              </div>
              <h3 className="mt-1 text-sm font-bold text-slate-900">
                Approve Recovery &amp; Inspect AWS Proof
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                Open the slide-over Approvals drawer to compare the{" "}
                <strong>Rupee Impact Strip</strong> (PKR 1,680 overtime vs. PKR
                45,000 protected = PKR 43,320 net saved), edit Roman Urdu
                drafts, and click <strong>AWS Proof</strong> on any card to view
                the Step Functions execution ARN &amp; audit trail.
              </p>
              <button
                type="button"
                onClick={onOpenApprovals}
                className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-lg bg-amber-500 px-3 text-[11px] font-semibold text-white hover:bg-amber-600 cursor-pointer"
              >
                <BellRing className="h-3.5 w-3.5" />
                <span>Open HITL Approvals Drawer</span>
              </button>
            </div>
          )}

          {stepIndex === 3 && (
            <div>
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                <Wallet className="h-3.5 w-3.5" />
                <span>Step 4 · Wages, Stock &amp; Day-0 Onboarding</span>
              </div>
              <h3 className="mt-1 text-sm font-bold text-slate-900">
                Fair Karigar Wages &amp; 60-Second Setup
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                Verify zero auto-docking on karigar wages with 1-click bilingual
                WhatsApp Pay Slips, monitor low-stock SKUs, or seed a fresh
                factory twin from a messy Roman Urdu chat export or handwritten{" "}
                <em>parchi</em> photo.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onSelectTab("wages-stock")}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Wallet className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Karigar Wages &amp; Stock</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSelectTab("bootstrap")}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <UploadCloud className="h-3.5 w-3.5 text-indigo-600" />
                  <span>Day-0 Bootstrap</span>
                </button>
              </div>
            </div>
          )}

          {/* Footer Navigation */}
          <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Dismiss
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleGoToStep(stepIndex - 1)}
                disabled={stepIndex === 0}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back</span>
              </button>

              {stepIndex < totalSteps - 1 ? (
                <button
                  type="button"
                  onClick={() => handleGoToStep(stepIndex + 1)}
                  className="inline-flex h-8 items-center gap-1 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                >
                  <span>Next</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                >
                  <span>Finish Tour</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}
