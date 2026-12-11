"use client";

import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Cpu,
  Mic,
  RotateCcw,
  ShieldCheck,
  TrendingDown,
} from "lucide-react";

const STEPS = [
  {
    id: 0,
    number: "01",
    title: "Floor Speaks Naturally",
    subtitle: "Urdu voice notes & defect photos — zero ERP forms",
  },
  {
    id: 1,
    number: "02",
    title: "Ripple Engine Protects Profit",
    subtitle: "Deterministic schedule math, cutoff risk & fabric shortage",
  },
  {
    id: 2,
    number: "03",
    title: "Owner Approves in One Tap",
    subtitle: "Durable AWS Step Functions human-in-the-loop gate",
  },
] as const;

export function InteractiveWalkthroughSection() {
  const [activeStep, setActiveStep] = useState<number>(0);
  const [previewLang, setPreviewLang] = useState<"romanUrdu" | "en">(
    "romanUrdu",
  );
  const [previewApproved, setPreviewApproved] = useState<boolean>(false);

  return (
    <section
      id="how-it-works"
      className="border-b border-[#E2DFD7] bg-[#F7F6F2] py-20 sm:py-24"
    >
      <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          <p className="text-sm font-bold uppercase tracking-wider text-[#065F46]">
            How It Works
          </p>
          <h2 className="font-display mt-3 text-3xl leading-tight font-bold tracking-tight text-[#111827] sm:text-4xl lg:text-[42px]">
            From a 10-second Urdu voice note to PKR 43,320 protected
          </h2>
          <p className="mt-4 text-lg leading-relaxed text-[#374151]">
            Tap each step below to follow a real stitching-line machine jam and
            oil-stain incident through Karkhana Pulse.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          {/* Left: 3 Large Tappable Numbered Steps */}
          <div
            role="tablist"
            aria-label="How Karkhana Pulse works"
            className="space-y-3 lg:col-span-5"
          >
            {STEPS.map((step) => {
              const active = activeStep === step.id;
              return (
                <button
                  key={step.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveStep(step.id)}
                  className={`flex min-h-22 w-full items-start gap-4 rounded-2xl border p-5 text-left transition-all cursor-pointer ${
                    active
                      ? "border-[#065F46] bg-white shadow-md shadow-[#065F46]/8"
                      : "border-[#E2DFD7] bg-white/70 hover:border-[#CFCBC0] hover:bg-white"
                  }`}
                >
                  <span
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl font-mono text-base font-bold transition-colors ${
                      active
                        ? "bg-[#065F46] text-white"
                        : "bg-[#EFECE4] text-[#374151]"
                    }`}
                  >
                    {step.number}
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-lg font-bold tracking-tight text-[#111827]">
                      {step.title}
                    </h3>
                    <p className="mt-1 text-base leading-snug text-[#4B5563]">
                      {step.subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right: Interactive Visual Mockup Stage */}
          <div className="rounded-3xl border border-[#E2DFD7] bg-white p-6 shadow-sm sm:p-8 lg:col-span-7">
            <AnimatePresence mode="wait">
              {activeStep === 0 && (
                <motion.div
                  key="step-0"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.24 }}
                  className="space-y-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2DFD7] pb-4">
                    <span className="text-sm font-bold text-[#065F46]">
                      Step 1 · Multimodal Floor Intake
                    </span>
                    <span className="rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-1 font-mono text-sm font-semibold text-[#065F46]">
                      Bedrock Nova 2 Lite + Voxtral Audio
                    </span>
                  </div>

                  {/* WhatsApp-Style Floor Bubble */}
                  <div className="rounded-2xl rounded-bl-md border border-[#A7F3D0] bg-[#ECFDF5]/65 p-5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-base font-bold text-[#111827]">
                        Master Tariq · Stitching Line 1
                      </span>
                      <span className="font-mono text-sm text-[#4B5563]">
                        10:04 AM
                      </span>
                    </div>

                    <div className="mt-3 flex items-center gap-2 text-sm font-semibold text-[#065F46]">
                      <Mic className="h-4 w-4" />
                      <span>Urdu Voice Note (0:09) transcribed automatically</span>
                    </div>

                    <p className="mt-2 text-base leading-relaxed text-[#111827]">
                      &ldquo;Master Tariq ki machine jam ho gayi, Order 402 ke 15
                      pieces pe oil stain aa gaya.&rdquo;
                    </p>

                    <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src="/demo/oil_stain_polo.png"
                        alt="Sample oil-stained navy polo shirt defect photo"
                        className="h-24 w-32 rounded-xl border border-[#E2DFD7] object-cover"
                      />
                      <div className="space-y-1.5">
                        <p className="flex items-center gap-1.5 text-sm font-bold text-[#111827]">
                          <Camera className="h-4 w-4 text-[#065F46]" />
                          <span>oil_stain_polo.png inspected by Vision QC</span>
                        </p>
                        <p className="text-sm text-[#374151]">
                          Classified as irreversible <strong>SCRAP</strong> (machine
                          oil stain) requiring replacement Navy Pique fabric.
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Extracted Structured Signals */}
                  <div>
                    <p className="text-sm font-semibold text-[#4B5563]">
                      Extracted in real time (zero typing by supervisor):
                    </p>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      <span className="rounded-xl bg-[#111827] px-3.5 py-1.5 font-mono text-sm font-bold text-white">
                        ORD-402
                      </span>
                      <span className="rounded-xl border border-[#FECDD3] bg-[#FFF1F2] px-3.5 py-1.5 text-sm font-semibold text-[#BE123C]">
                        Machine Jammed · Line 1
                      </span>
                      <span className="rounded-xl border border-[#FECDD3] bg-[#FFF1F2] px-3.5 py-1.5 font-mono text-sm font-semibold text-[#BE123C]">
                        15 pcs SCRAP
                      </span>
                    </div>
                  </div>
                </motion.div>
              )}

              {activeStep === 1 && (
                <motion.div
                  key="step-1"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.24 }}
                  className="space-y-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2DFD7] pb-4">
                    <span className="text-sm font-bold text-[#065F46]">
                      Step 2 · Deterministic Profit Shield
                    </span>
                    <span className="rounded-full border border-[#E2DFD7] bg-[#F7F6F2] px-3 py-1 font-mono text-sm font-semibold text-[#374151]">
                      Pure-Python Math · Zero Hallucination
                    </span>
                  </div>

                  {/* Visual Cutoff Breach Timeline */}
                  <div className="rounded-2xl border border-[#FECDD3] bg-[#FFF1F2] p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 text-base font-bold text-[#BE123C]">
                        <AlertTriangle className="h-5 w-5" />
                        <span>ORD-402 Air-Cargo Cutoff Breached</span>
                      </span>
                      <span className="font-mono text-sm font-bold text-[#BE123C]">
                        18h deadline · +4.2h slip
                      </span>
                    </div>

                    <div className="mt-4">
                      <div className="flex justify-between text-sm font-medium text-[#374151]">
                        <span>Before jam: 14.5h remaining</span>
                        <span className="font-bold text-[#BE123C]">
                          After jam: 22.2h
                        </span>
                      </div>
                      <div className="mt-2 h-3.5 w-full overflow-hidden rounded-full bg-white ring-1 ring-[#FECDD3]">
                        <div className="flex h-full w-full">
                          <div className="h-full w-[78%] bg-[#065F46]" />
                          <div className="h-full w-[22%] bg-[#BE123C]" />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Rupee Comparison Cards */}
                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                    <div className="rounded-2xl border border-[#FECDD3] bg-[#FFF1F2]/60 p-4">
                      <p className="text-sm font-semibold text-[#BE123C]">
                        Penalty at Risk
                      </p>
                      <p className="mt-1 font-mono text-2xl font-extrabold text-[#BE123C] tabular-nums">
                        PKR 45,000
                      </p>
                    </div>
                    <div className="rounded-2xl border border-[#E2DFD7] bg-[#F7F6F2] p-4">
                      <p className="text-sm font-semibold text-[#4B5563]">
                        Overtime Fix Cost
                      </p>
                      <p className="mt-1 font-mono text-2xl font-extrabold text-[#111827] tabular-nums">
                        PKR 1,680
                      </p>
                    </div>
                    <div className="rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5] p-4">
                      <p className="text-sm font-semibold text-[#047857]">
                        Net Profit Saved
                      </p>
                      <p className="mt-1 font-mono text-2xl font-extrabold text-[#047857] tabular-nums">
                        PKR 43,320
                      </p>
                    </div>
                  </div>

                  {/* Stock Cascade Callout */}
                  <div className="flex items-start gap-3 rounded-2xl border border-[#FDE68A] bg-[#FEF3C7]/70 p-4 text-sm text-[#92400E]">
                    <TrendingDown className="mt-0.5 h-5 w-5 shrink-0 text-[#B45309]" />
                    <p className="text-base leading-relaxed text-[#78350F]">
                      <strong>Fabric Auto-Deduction:</strong> 15 scrapped polos
                      deducted <strong>22.5m</strong> from{" "}
                      <span className="font-mono font-bold">MAT-01</span> (Navy
                      Pique), dropping stock below the 20m reorder threshold and
                      drafting a supplier restock PO.
                    </p>
                  </div>
                </motion.div>
              )}

              {activeStep === 2 && (
                <motion.div
                  key="step-2"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.24 }}
                  className="space-y-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2DFD7] pb-4">
                    <span className="text-sm font-bold text-[#065F46]">
                      Step 3 · Interactive HITL Approval Preview
                    </span>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-sm font-bold ${
                        previewApproved
                          ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
                          : "border-[#FDE68A] bg-[#FEF3C7] text-[#B45309]"
                      }`}
                    >
                      <Cpu className="h-4 w-4" />
                      <span>
                        {previewApproved
                          ? "Step Functions: APPROVED"
                          : "waitForTaskToken: PAUSED"}
                      </span>
                    </span>
                  </div>

                  {/* Mini Interactive Approval Card */}
                  <div className="rounded-2xl border border-[#E2DFD7] bg-[#F7F6F2] p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-lg font-bold text-[#111827]">
                        Approve 3.5h Overtime Shift on ORD-402
                      </h4>
                      <span className="rounded-lg bg-[#111827] px-2.5 py-1 font-mono text-sm font-bold text-white">
                        ORD-402
                      </span>
                    </div>

                    <p className="mt-2 text-base text-[#374151]">
                      Reassign Bilal &amp; Sajid to Line 2 to finish 15
                      replacement polos before the 4:00 AM air-cargo cutoff.
                      Spend{" "}
                      <strong className="font-mono text-[#111827]">
                        PKR 1,680
                      </strong>{" "}
                      to protect{" "}
                      <strong className="font-mono text-[#047857]">
                        PKR 45,000
                      </strong>
                      .
                    </p>

                    {/* Language Toggle */}
                    <div className="mt-4 rounded-xl border border-[#E2DFD7] bg-white p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[#4B5563]">
                          WhatsApp Dispatch Draft
                        </span>
                        <div className="inline-flex rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] p-1">
                          <button
                            type="button"
                            onClick={() => setPreviewLang("romanUrdu")}
                            className={`min-h-9 rounded-lg px-3 text-sm font-semibold transition-colors cursor-pointer ${
                              previewLang === "romanUrdu"
                                ? "bg-[#065F46] text-white"
                                : "text-[#374151] hover:text-[#111827]"
                            }`}
                          >
                            Roman Urdu
                          </button>
                          <button
                            type="button"
                            onClick={() => setPreviewLang("en")}
                            className={`min-h-9 rounded-lg px-3 text-sm font-semibold transition-colors cursor-pointer ${
                              previewLang === "en"
                                ? "bg-[#065F46] text-white"
                                : "text-[#374151] hover:text-[#111827]"
                            }`}
                          >
                            English
                          </button>
                        </div>
                      </div>

                      <p className="mt-3 text-base leading-relaxed text-[#111827]">
                        {previewLang === "romanUrdu"
                          ? "Assalam o Alaikum Bilal aur Sajid — ORD-402 ke 15 naye polo pieces kal subah 4 baje se pehle ready karne hain. Aap ka 3.5 ghante overtime (PKR 1,680) approve ho gaya hai."
                          : "Hello Bilal & Sajid — please shift to Line 2 for 3.5 hours of approved overtime (PKR 1,680) to complete 15 replacement Navy Polos for ORD-402 ahead of the 4:00 AM export cutoff."}
                      </p>
                    </div>

                    {/* Interactive Preview Action */}
                    <div className="mt-4 flex flex-wrap items-center gap-3">
                      {!previewApproved ? (
                        <button
                          type="button"
                          onClick={() => setPreviewApproved(true)}
                          className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#065F46] px-5 text-base font-semibold text-white shadow-xs transition-colors hover:bg-[#047857] cursor-pointer"
                        >
                          <ShieldCheck className="h-5 w-5" />
                          <span>Preview One-Tap Approval</span>
                        </button>
                      ) : (
                        <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                          <div className="inline-flex items-center gap-2 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-2.5 text-base font-bold text-[#047857]">
                            <CheckCircle2 className="h-5 w-5" />
                            <span>
                              SendTaskSuccess fired · PKR 43,320 protected!
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setPreviewApproved(false)}
                            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-[#E2DFD7] bg-white px-4 text-sm font-semibold text-[#374151] hover:bg-[#F7F6F2] cursor-pointer"
                          >
                            <RotateCcw className="h-4 w-4" />
                            <span>Replay gate</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </section>
  );
}
