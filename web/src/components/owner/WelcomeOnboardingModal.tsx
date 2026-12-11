"use client";

import React, { useEffect } from "react";
import { ArrowRight, Compass, ShieldCheck, X } from "lucide-react";

interface WelcomeOnboardingModalProps {
  open: boolean;
  onStartGuided: () => void;
  onSkip: () => void;
}

const STEPS_PREVIEW = [
  {
    num: "1",
    title: "Watch 6 live garment orders",
    detail:
      "Track active export & local orders moving across Cutting, Stitching, Quality Check, and Dispatch.",
  },
  {
    num: "2",
    title: "Trigger a realistic floor crisis",
    detail:
      "Simulate a stitching machine jam & oil stain in one click right here—or send it live from your phone via QR.",
  },
  {
    num: "3",
    title: "Approve the AI recovery plan",
    detail:
      "Review the exact rupee math and approve via AWS Step Functions HITL to protect PKR 43,320.",
  },
] as const;

export function WelcomeOnboardingModal({
  open,
  onStartGuided,
  onSkip,
}: WelcomeOnboardingModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onSkip();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onSkip]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-modal-title"
      onClick={onSkip}
    >
      <div
        className="animate-fade-up w-full max-w-xl overflow-hidden rounded-3xl border border-[#E2DFD7] bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Accent Header */}
        <div className="border-b border-[#E2DFD7] bg-[#F7F6F2] px-6 py-5 sm:px-8 sm:py-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-1 text-sm font-semibold text-[#065F46]">
                <Compass className="h-4 w-4" />
                <span>60-Second Interactive Walkthrough</span>
              </span>
              <h2
                id="welcome-modal-title"
                className="font-display mt-3 text-2xl font-bold tracking-tight text-[#111827] sm:text-[28px]"
              >
                Welcome to Al-Faisal Stitching Unit
              </h2>
              <p className="mt-1 flex items-center gap-1.5 text-sm font-medium text-[#4B5563]">
                <ShieldCheck className="h-4 w-4 text-[#065F46]" />
                <span>Synthetic Demo Workshop · Live AWS Backend Ready</span>
              </p>
            </div>

            <button
              type="button"
              onClick={onSkip}
              aria-label="Close welcome guide"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#4B5563] transition-colors hover:bg-white hover:text-[#111827] cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* 3 Clear Numbered Steps */}
        <div className="space-y-4 px-6 py-6 sm:px-8">
          <ol className="space-y-4">
            {STEPS_PREVIEW.map((item) => (
              <li key={item.num} className="flex items-start gap-4">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#ECFDF5] font-mono text-base font-bold text-[#065F46] ring-1 ring-[#A7F3D0]">
                  {item.num}
                </span>
                <div>
                  <h3 className="text-base font-bold text-[#111827]">
                    {item.title}
                  </h3>
                  <p className="mt-0.5 text-base leading-relaxed text-[#374151]">
                    {item.detail}
                  </p>
                </div>
              </li>
            ))}
          </ol>

          {/* Actions */}
          <div className="mt-6 flex flex-col gap-3 border-t border-[#E2DFD7] pt-5 sm:flex-row sm:items-center sm:justify-between">
            <button
              type="button"
              onClick={onSkip}
              className="inline-flex min-h-12 items-center justify-center rounded-xl px-4 text-base font-semibold text-[#4B5563] transition-colors hover:bg-[#F7F6F2] hover:text-[#111827] cursor-pointer"
            >
              Skip &amp; explore freely
            </button>

            <button
              type="button"
              onClick={onStartGuided}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#065F46] px-6 text-base font-semibold text-white shadow-sm transition-colors hover:bg-[#047857] cursor-pointer"
            >
              <span>Start 3-Step Guided Demo</span>
              <ArrowRight className="h-5 w-5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
