"use client";

import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  FileSpreadsheet,
  Layers,
  Lock,
  Package,
  RotateCcw,
  ScanLine,
  ShieldCheck,
  Sparkles,
  User,
  Wallet,
  X,
} from "lucide-react";
import { LandingBackdrop } from "@/components/landing/LandingBackdrop";

const RAW_WHATSAPP_LINES = [
  "ORD-402 200 polo Nordic",
  "Tariq stitching",
  "26m navy cloth",
] as const;

const STRUCTURED_PILLS = [
  {
    kind: "Order",
    value: "ORD-402 · 200 Polos",
    icon: Package,
  },
  {
    kind: "Karigar",
    value: "Master Tariq · Stitching",
    icon: User,
  },
  {
    kind: "Stock",
    value: "MAT-01 · 26m Navy",
    icon: Layers,
  },
] as const;

export function InteractiveBentoSection() {
  const prefersReducedMotion = useReducedMotion();

  // Card 1: Day-0 WhatsApp Setup
  const [chatParsed, setChatParsed] = useState(false);

  // Card 2: Photo Defect & Stock Check
  const [scanPhase, setScanPhase] = useState<"idle" | "scanning" | "scanned">(
    "idle",
  );
  const scanTimerRef = useRef<number | null>(null);

  // Card 3: Fair Karigar Pay Ledger
  const [defectFlagged, setDefectFlagged] = useState(false);

  // Card 4: 1-Tap Owner Safety Gate
  const [gateLang, setGateLang] = useState<"en" | "ur">("ur");
  const [gateDecision, setGateDecision] = useState<
    "paused" | "approved" | "rejected"
  >("paused");

  useEffect(() => {
    return () => {
      if (scanTimerRef.current !== null) {
        window.clearTimeout(scanTimerRef.current);
      }
    };
  }, []);

  const handleScanPhoto = () => {
    if (scanPhase === "scanned") {
      setScanPhase("idle");
      return;
    }
    if (scanPhase === "scanning") return;

    setScanPhase("scanning");
    const delay = prefersReducedMotion ? 120 : 850;
    scanTimerRef.current = window.setTimeout(() => {
      setScanPhase("scanned");
    }, delay);
  };

  const fabricMeters = scanPhase === "scanned" ? 14.75 : 26;
  const fabricWidth = Math.round((fabricMeters / 40) * 100);

  return (
    <section
      id="features"
      className="relative scroll-mt-18 flex min-h-[100dvh] flex-col justify-center overflow-hidden border-b border-[#E2DFD7] bg-white py-28 sm:py-36 lg:py-44"
    >
      <LandingBackdrop variant="bento" />
      <div className="relative z-10 mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-[30px] leading-tight font-extrabold tracking-tight text-[#111827] sm:text-4xl">
            Click each card to test.
          </h2>
          <p className="mt-3 text-base text-[#374151] sm:text-lg">
            Tap any live control below to see the factory twin react.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
          {/* CARD 1: Day-0 WhatsApp Setup */}
          <article className="flex flex-col justify-between rounded-3xl border border-[#E2DFD7] bg-white p-5 shadow-xs sm:p-7">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]">
                  <FileSpreadsheet className="h-5 w-5" />
                </span>
                <span className="rounded-full border border-[#E2DFD7] bg-[#F7F6F2] px-3 py-1 font-mono text-sm font-semibold text-[#374151]">
                  Bedrock Nova
                </span>
              </div>

              <h3 className="mt-4 text-xl font-bold tracking-tight text-[#111827]">
                Day-0 WhatsApp Setup
              </h3>
              <p className="mt-1 text-base text-[#374151]">
                Upload old chats. Skip manual data entry.
              </p>

              {/* Interactive Toy */}
              <div className="mt-5 min-h-[178px] rounded-2xl border border-[#E2DFD7] bg-[#F7F6F2] p-4">
                <AnimatePresence mode="wait">
                  {!chatParsed ? (
                    <motion.div
                      key="raw-lines"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.2 }}
                      className="space-y-2.5"
                    >
                      {RAW_WHATSAPP_LINES.map((line) => (
                        <div
                          key={line}
                          className="rounded-xl border border-[#E2DFD7] bg-white px-3.5 py-2.5 font-mono text-sm text-[#374151]"
                        >
                          &ldquo;{line}&rdquo;
                        </div>
                      ))}
                    </motion.div>
                  ) : (
                    <motion.div
                      key="parsed-pills"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.22 }}
                      className="space-y-2.5"
                    >
                      {STRUCTURED_PILLS.map((pill, idx) => {
                        const Icon = pill.icon;
                        return (
                          <motion.div
                            key={pill.kind}
                            initial={
                              prefersReducedMotion
                                ? { opacity: 0 }
                                : { opacity: 0, x: -8 }
                            }
                            animate={{ opacity: 1, x: 0 }}
                            transition={{ duration: 0.2, delay: idx * 0.05 }}
                            className="flex items-center justify-between gap-2 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-3.5 py-2.5"
                          >
                            <span className="inline-flex items-center gap-2 text-sm font-bold text-[#065F46]">
                              <Icon className="h-4 w-4 shrink-0" />
                              <span>{pill.kind}</span>
                            </span>
                            <span className="font-mono text-sm font-bold text-[#111827]">
                              {pill.value}
                            </span>
                          </motion.div>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setChatParsed((prev) => !prev)}
              className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#065F46] px-5 text-base font-semibold text-white transition-colors hover:bg-[#047857] cursor-pointer"
            >
              {chatParsed ? (
                <>
                  <RotateCcw className="h-4 w-4" />
                  <span>Show Raw Chat</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  <span>Parse Chat</span>
                </>
              )}
            </button>
          </article>

          {/* CARD 2: Photo Defect & Stock Check */}
          <article className="flex flex-col justify-between rounded-3xl border border-[#E2DFD7] bg-white p-5 shadow-xs sm:p-7">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]">
                  <Camera className="h-5 w-5" />
                </span>
                <span className="rounded-full border border-[#E2DFD7] bg-[#F7F6F2] px-3 py-1 font-mono text-sm font-semibold text-[#374151]">
                  Bedrock Vision
                </span>
              </div>

              <h3 className="mt-4 text-xl font-bold tracking-tight text-[#111827]">
                Photo Defect &amp; Stock Check
              </h3>
              <p className="mt-1 text-base text-[#374151]">
                Snap a stain. Stock updates itself.
              </p>

              {/* Interactive Toy */}
              <div className="mt-5 rounded-2xl border border-[#E2DFD7] bg-[#F7F6F2] p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  {/* Real Swatch + Emerald Scanner Beam */}
                  <div className="relative h-24 w-full shrink-0 overflow-hidden rounded-xl border border-[#CFCBC0] bg-white sm:w-28">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/demo/oil_stain_polo.png"
                      alt="Stained navy polo garment swatch"
                      className="h-full w-full object-cover"
                    />

                    {scanPhase === "scanning" && !prefersReducedMotion && (
                      <motion.div
                        initial={{ top: "0%" }}
                        animate={{ top: ["0%", "88%", "0%"] }}
                        transition={{ duration: 0.8, ease: "easeInOut" }}
                        className="pointer-events-none absolute right-0 left-0 h-1 bg-[#10B981] shadow-[0_0_14px_4px_rgba(16,185,129,0.75)]"
                      />
                    )}
                  </div>

                  {/* Vision Result */}
                  <div className="min-w-0 flex-1 space-y-2">
                    {scanPhase === "scanned" ? (
                      <motion.div
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="space-y-1.5"
                      >
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FECDD3] bg-[#FFF1F2] px-3 py-1 font-mono text-sm font-bold text-[#BE123C]">
                          15 Scrap · -11.25m Navy Fabric
                        </span>
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FDE68A] bg-[#FEF3C7] px-3 py-1 text-sm font-bold text-[#B45309]">
                          Restock PO Ready
                        </span>
                      </motion.div>
                    ) : (
                      <p className="text-base font-medium text-[#374151]">
                        {scanPhase === "scanning"
                          ? "Scanning oil stain…"
                          : "Ready to inspect stained polo photo."}
                      </p>
                    )}
                  </div>
                </div>

                {/* Live Fabric Bar */}
                <div className="mt-4">
                  <div className="flex items-center justify-between text-sm font-bold">
                    <span className="text-[#374151]">MAT-01 Navy Fabric</span>
                    <span
                      className={`font-mono tabular-nums ${
                        scanPhase === "scanned"
                          ? "text-[#B45309]"
                          : "text-[#065F46]"
                      }`}
                    >
                      {scanPhase === "scanned" ? "26m → 14.75m" : "26.0m / 40m"}
                    </span>
                  </div>
                  <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-white ring-1 ring-[#E2DFD7]">
                    <motion.div
                      className={`h-full rounded-full ${
                        scanPhase === "scanned"
                          ? "bg-[#B45309]"
                          : "bg-[#065F46]"
                      }`}
                      initial={false}
                      animate={{ width: `${fabricWidth}%` }}
                      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                    />
                  </div>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleScanPhoto}
              disabled={scanPhase === "scanning"}
              className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#065F46] px-5 text-base font-semibold text-white transition-colors hover:bg-[#047857] disabled:opacity-75 cursor-pointer"
            >
              {scanPhase === "scanned" ? (
                <>
                  <RotateCcw className="h-4 w-4" />
                  <span>Reset Stock</span>
                </>
              ) : (
                <>
                  <ScanLine className="h-4 w-4" />
                  <span>
                    {scanPhase === "scanning" ? "Scanning…" : "Scan Photo"}
                  </span>
                </>
              )}
            </button>
          </article>

          {/* CARD 3: Fair Karigar Pay Ledger */}
          <article className="flex flex-col justify-between rounded-3xl border border-[#E2DFD7] bg-white p-5 shadow-xs sm:p-7">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]">
                  <Wallet className="h-5 w-5" />
                </span>
                <span className="rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-1 font-mono text-sm font-semibold text-[#065F46]">
                  Zero Auto-Cut
                </span>
              </div>

              <h3 className="mt-4 text-xl font-bold tracking-tight text-[#111827]">
                Fair Karigar Pay Ledger
              </h3>
              <p className="mt-1 text-base text-[#374151]">
                Track every piece. Never auto-cut wages.
              </p>

              {/* Interactive Toy */}
              <div className="mt-5 min-h-[178px] rounded-2xl border border-[#E2DFD7] bg-[#F7F6F2] p-4">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#A7F3D0] bg-white p-3.5">
                  <div>
                    <p className="text-base font-bold text-[#111827]">
                      Master Tariq
                    </p>
                    <p className="text-sm text-[#4B5563]">
                      Stitching · 42 pieces logged
                    </p>
                  </div>

                  <motion.div
                    key={defectFlagged ? "locked-pulse" : "locked-steady"}
                    animate={
                      defectFlagged && !prefersReducedMotion
                        ? { scale: [1, 1.05, 1] }
                        : { scale: 1 }
                    }
                    transition={{ duration: 0.35 }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-1.5"
                  >
                    <Lock className="h-4 w-4 text-[#065F46]" />
                    <span className="font-mono text-base font-extrabold text-[#065F46] tabular-nums">
                      Earned: PKR 5,880
                    </span>
                  </motion.div>
                </div>

                <div className="mt-3 min-h-[68px]">
                  <AnimatePresence mode="wait">
                    {defectFlagged ? (
                      <motion.div
                        key="hold-chip"
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.2 }}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FDE68A] bg-[#FEF3C7] px-3.5 py-2.5"
                      >
                        <span className="inline-flex items-center gap-2 font-mono text-sm font-bold text-[#B45309] tabular-nums">
                          <AlertTriangle className="h-4 w-4 shrink-0" />
                          <span>PKR 1,575 · Owner Review Hold</span>
                        </span>
                        <span className="rounded-full bg-white px-2.5 py-0.5 text-sm font-bold text-[#065F46]">
                          Pay Locked Safe
                        </span>
                      </motion.div>
                    ) : (
                      <motion.div
                        key="no-hold"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="flex h-[56px] items-center rounded-xl border border-dashed border-[#CFCBC0] px-3.5 text-sm font-medium text-[#4B5563]"
                      >
                        Flag a defect to verify earned wages stay untouched.
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setDefectFlagged((prev) => !prev)}
              className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#065F46] px-5 text-base font-semibold text-white transition-colors hover:bg-[#047857] cursor-pointer"
            >
              {defectFlagged ? (
                <>
                  <RotateCcw className="h-4 w-4" />
                  <span>Clear Defect Flag</span>
                </>
              ) : (
                <>
                  <AlertTriangle className="h-4 w-4" />
                  <span>Flag Defect</span>
                </>
              )}
            </button>
          </article>

          {/* CARD 4: 1-Tap Owner Safety Gate */}
          <article className="flex flex-col justify-between rounded-3xl border border-[#E2DFD7] bg-white p-5 shadow-xs sm:p-7">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]">
                  <ShieldCheck className="h-5 w-5" />
                </span>
                <span className="rounded-full border border-[#E2DFD7] bg-[#F7F6F2] px-3 py-1 font-mono text-sm font-semibold text-[#374151]">
                  Step Functions
                </span>
              </div>

              <h3 className="mt-4 text-xl font-bold tracking-tight text-[#111827]">
                1-Tap Owner Safety Gate
              </h3>
              <p className="mt-1 text-base text-[#374151]">
                AI proposes fixes. You hold the final key.
              </p>

              {/* Interactive Toy */}
              <div className="mt-5 rounded-2xl border border-[#E2DFD7] bg-[#F7F6F2] p-4">
                {/* 3-Node AWS Step Functions Track */}
                <div className="grid grid-cols-3 items-center gap-2">
                  <div className="flex flex-col items-center rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-2 text-center">
                    <span className="font-mono text-sm font-bold text-[#065F46]">
                      AI Draft
                    </span>
                  </div>

                  <div
                    className={`flex flex-col items-center rounded-xl border px-2 py-2 text-center transition-colors ${
                      gateDecision === "paused"
                        ? "border-[#FDE68A] bg-[#FEF3C7] text-[#B45309]"
                        : gateDecision === "approved"
                          ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]"
                          : "border-[#FECDD3] bg-[#FFF1F2] text-[#BE123C]"
                    }`}
                  >
                    <span className="font-mono text-sm font-bold">
                      {gateDecision === "paused"
                        ? "Paused"
                        : gateDecision === "approved"
                          ? "Approved"
                          : "Rejected"}
                    </span>
                  </div>

                  <div
                    className={`flex flex-col items-center rounded-xl border px-2 py-2 text-center transition-colors ${
                      gateDecision === "approved"
                        ? "border-[#A7F3D0] bg-[#065F46] text-white"
                        : gateDecision === "rejected"
                          ? "border-[#FECDD3] bg-[#BE123C] text-white"
                          : "border-[#E2DFD7] bg-white text-[#4B5563]"
                    }`}
                  >
                    <span className="font-mono text-sm font-bold">
                      {gateDecision === "rejected" ? "Halted" : "Done"}
                    </span>
                  </div>
                </div>

                {/* Live Language Switcher + 1-Line WhatsApp Draft */}
                <div className="mt-3.5 rounded-xl border border-[#E2DFD7] bg-white p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-bold text-[#4B5563]">
                      WhatsApp Draft
                    </span>
                    <div className="inline-flex rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] p-1">
                      <button
                        type="button"
                        onClick={() => setGateLang("en")}
                        className={`min-h-12 rounded-lg px-3.5 text-sm font-semibold transition-colors cursor-pointer ${
                          gateLang === "en"
                            ? "bg-[#065F46] text-white"
                            : "text-[#374151] hover:text-[#111827]"
                        }`}
                      >
                        English
                      </button>
                      <button
                        type="button"
                        onClick={() => setGateLang("ur")}
                        className={`min-h-12 rounded-lg px-3.5 text-sm font-semibold transition-colors cursor-pointer ${
                          gateLang === "ur"
                            ? "bg-[#065F46] text-white"
                            : "text-[#374151] hover:text-[#111827]"
                        }`}
                      >
                        Roman Urdu
                      </button>
                    </div>
                  </div>

                  <AnimatePresence mode="wait">
                    <motion.p
                      key={gateLang}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.16 }}
                      className="mt-2.5 text-base font-medium text-[#111827]"
                    >
                      {gateLang === "ur"
                        ? "Sajid bhai: ORD-402 par 4h OT approve ho gaya (PKR 1,680)."
                        : "Sajid: 4h overtime on ORD-402 approved (PKR 1,680)."}
                    </motion.p>
                  </AnimatePresence>
                </div>
              </div>
            </div>

            {/* Approve / Reject Pill Controls */}
            <div className="mt-4 flex items-center gap-2.5">
              <button
                type="button"
                onClick={() =>
                  setGateDecision((prev) =>
                    prev === "approved" ? "paused" : "approved",
                  )
                }
                className={`inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl px-4 text-base font-semibold transition-colors cursor-pointer ${
                  gateDecision === "approved"
                    ? "bg-[#047857] text-white ring-2 ring-[#065F46]/25"
                    : "bg-[#065F46] text-white hover:bg-[#047857]"
                }`}
              >
                {gateDecision === "approved" ? (
                  <CheckCircle2 className="h-5 w-5" />
                ) : (
                  <Check className="h-5 w-5" />
                )}
                <span>Approve</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setGateDecision((prev) =>
                    prev === "rejected" ? "paused" : "rejected",
                  )
                }
                className={`inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border px-4 text-base font-semibold transition-colors cursor-pointer ${
                  gateDecision === "rejected"
                    ? "border-[#BE123C] bg-[#FFF1F2] text-[#BE123C]"
                    : "border-[#CFCBC0] bg-white text-[#111827] hover:border-[#BE123C] hover:text-[#BE123C]"
                }`}
              >
                <X className="h-5 w-5" />
                <span>Reject</span>
              </button>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}
