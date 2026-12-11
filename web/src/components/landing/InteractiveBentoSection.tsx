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
  Minus,
  Package,
  Plus,
  RotateCcw,
  ScanLine,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  User,
  Wallet,
  X,
  ZoomIn,
} from "lucide-react";
import { formatPkr } from "@/lib/format";
import { LandingBackdrop } from "@/components/landing/LandingBackdrop";
import { ImageLightboxModal } from "@/components/shared/ImageLightboxModal";
import { AnimatedNumber } from "@/components/motion/AnimatedNumber";
import {
  AnimatedSegmentedControl,
  type SegmentedOption,
} from "@/components/motion/AnimatedSegmentedControl";
import { RevealSection } from "@/components/motion/RevealSection";
import { SpotlightTiltCard } from "@/components/motion/SpotlightTiltCard";
import { StaggerGrid, StaggerItem } from "@/components/motion/StaggerGrid";

const RAW_WHATSAPP_LINES = [
  "Nordic ke 200 polo shirts ka order aa gaya (ORD-402)",
  "Master Tariq stitching line sambhal rahe hain",
  "Store mein 26 meter navy kapra bacha hai",
] as const;

const STRUCTURED_PILLS = [
  {
    kind: "Order",
    value: "ORD-402 (200 Polos)",
    icon: Package,
  },
  {
    kind: "Karigar",
    value: "Master Tariq",
    icon: User,
  },
  {
    kind: "Stock",
    value: "26m Navy Kapra",
    icon: Layers,
  },
] as const;

const GATE_LANG_OPTIONS: readonly SegmentedOption<"en" | "ur">[] = [
  { value: "en", label: "English" },
  { value: "ur", label: "Roman Urdu" },
];

const PRESET_QUANTITIES = [2, 6, 15] as const;

const formatMeters = (v: number) => `${v.toFixed(2)}m`;

export function InteractiveBentoSection() {
  const prefersReducedMotion = useReducedMotion();

  // Card 1: Start from Old WhatsApp Chats
  const [chatParsed, setChatParsed] = useState(false);

  // Card 2: Photo Defect & Stock Check (Real photo + Lightbox + 3-tier Anti-Fraud)
  const [scanPhase, setScanPhase] = useState<"idle" | "scanning" | "scanned">(
    "idle",
  );
  const [affectedQty, setAffectedQty] = useState<number>(15);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const scanTimerRef = useRef<number | null>(null);

  // Card 3: Fair Karigar Pay Ledger
  const [defectFlagged, setDefectFlagged] = useState(false);

  // Card 4: 1-Tap Owner Safety Gate
  const [gateLang, setGateLang] = useState<"en" | "ur">("ur");
  const [gateDecision, setGateDecision] = useState<
    "paused" | "approved" | "rejected"
  >("paused");
  const [approveRingNonce, setApproveRingNonce] = useState(0);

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
    const delay = prefersReducedMotion ? 120 : 1050;
    scanTimerRef.current = window.setTimeout(() => {
      setScanPhase("scanned");
    }, delay);
  };

  const handleToggleApprove = () => {
    setGateDecision((prev) => {
      const next = prev === "approved" ? "paused" : "approved";
      if (next === "approved") {
        setApproveRingNonce((n) => n + 1);
      }
      return next;
    });
  };

  const clampQty = (raw: number) => Math.max(1, Math.min(30, Math.round(raw)));

  const clothNeeded = affectedQty * 0.75;
  const remainingCloth = Math.max(0, 26.0 - clothNeeded);
  const reviewHoldPkr = Math.round(affectedQty * 210 * 0.5);
  const needsRestock = remainingCloth < 20;

  const fabricMeters = scanPhase === "scanned" ? remainingCloth : 26;
  const fabricWidth = Math.round((fabricMeters / 40) * 100);

  const antiFraudTier: "small" | "medium" | "bulk" =
    affectedQty <= 3 ? "small" : affectedQty <= 8 ? "medium" : "bulk";

  const trackProgress = gateDecision === "paused" ? 0.5 : 1;
  const trackColor =
    gateDecision === "approved"
      ? "#065F46"
      : gateDecision === "rejected"
        ? "#BE123C"
        : "#B45309";

  return (
    <>
      <section
        id="features"
        className="relative scroll-mt-18 flex min-h-[100dvh] flex-col justify-center overflow-x-clip border-b border-[#E2DFD7] bg-white/90 py-28 sm:py-36 lg:py-44"
      >
      <LandingBackdrop variant="bento" />
      <div className="relative z-10 mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8">
        <RevealSection className="mx-auto max-w-2xl text-center">
          <h2 className="text-[30px] leading-tight font-extrabold tracking-tight text-[#111827] sm:text-4xl">
            Click each card to test.
          </h2>
          <p className="mt-3 text-base text-[#374151] sm:text-lg">
            Tap any live control below to see the factory twin react.
          </p>
        </RevealSection>

        <StaggerGrid className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
          {/* CARD 1: Day-0 WhatsApp Setup */}
          <StaggerItem>
            <SpotlightTiltCard
              as="article"
              className="h-full rounded-3xl border border-[#E2DFD7] bg-white p-5 shadow-xs sm:p-7"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]">
                    <FileSpreadsheet className="h-5 w-5" />
                  </span>
                  <span className="rounded-full border border-[#E2DFD7] bg-[#F7F6F2] px-3 py-1 text-sm font-semibold text-[#374151]">
                    Quick Setup
                  </span>
                </div>

                <h3 className="mt-4 text-xl font-bold tracking-tight text-[#111827]">
                  Start from Old WhatsApp Chats
                </h3>
                <p className="mt-1 text-base text-[#374151]">
                  Drop your existing group chat. Skip typing everything again.
                </p>

                {/* Interactive Toy: popLayout morph */}
                <div className="mt-5 min-h-[186px] overflow-hidden rounded-2xl border border-[#E2DFD7] bg-[#F7F6F2] p-4">
                  <AnimatePresence mode="popLayout" initial={false}>
                    {!chatParsed ? (
                      <motion.div
                        key="raw-lines"
                        layout
                        initial={{ opacity: 0, scale: 0.96, y: 6 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.94, y: -8 }}
                        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                        className="space-y-2.5"
                      >
                        {RAW_WHATSAPP_LINES.map((line, idx) => (
                          <motion.div
                            key={line}
                            layout
                            initial={
                              prefersReducedMotion ? undefined : { opacity: 0, x: -6 }
                            }
                            animate={{ opacity: 1, x: 0 }}
                            transition={{ delay: idx * 0.04, duration: 0.2 }}
                            className="rounded-xl border border-[#E2DFD7] bg-white px-3.5 py-2.5 text-sm font-medium text-[#374151]"
                          >
                            &ldquo;{line}&rdquo;
                          </motion.div>
                        ))}
                      </motion.div>
                    ) : (
                      <motion.div
                        key="parsed-pills"
                        layout
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0, scale: 0.95 }}
                        transition={{ duration: 0.2 }}
                        className="space-y-2.5"
                      >
                        {STRUCTURED_PILLS.map((pill, idx) => {
                          const Icon = pill.icon;
                          return (
                            <motion.div
                              key={pill.kind}
                              layout
                              initial={
                                prefersReducedMotion
                                  ? { opacity: 0 }
                                  : { opacity: 0, y: 12, scale: 0.94 }
                              }
                              animate={{ opacity: 1, y: 0, scale: 1 }}
                              transition={{
                                type: "spring",
                                stiffness: 360,
                                damping: 24,
                                delay: idx * 0.06,
                              }}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-3.5 py-2.5 shadow-2xs"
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

              <motion.button
                type="button"
                whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                onClick={() => setChatParsed((prev) => !prev)}
                className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#065F46] px-5 text-base font-semibold text-white transition-colors hover:bg-[#047857] cursor-pointer"
              >
                {chatParsed ? (
                  <>
                    <RotateCcw className="h-4 w-4" />
                    <span>Organized · Show Raw Chats</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    <span>Organize Chats</span>
                  </>
                )}
              </motion.button>
            </SpotlightTiltCard>
          </StaggerItem>

          {/* CARD 2: Photo Defect & Stock Check (Real Photo, Lightbox & Anti-Fraud) */}
          <StaggerItem>
            <SpotlightTiltCard
              as="article"
              className="h-full rounded-3xl border border-[#E2DFD7] bg-white p-5 shadow-xs sm:p-7"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]">
                    <Camera className="h-5 w-5" />
                  </span>
                  <span className="rounded-full border border-[#E2DFD7] bg-[#F7F6F2] px-3 py-1 text-sm font-semibold text-[#374151]">
                    Anti-Fraud Check
                  </span>
                </div>

                <h3 className="mt-4 text-xl font-bold tracking-tight text-[#111827]">
                  Photo Defect &amp; Stock Check
                </h3>
                <p className="mt-1 text-base text-[#374151]">
                  Verify oil stains, calculate cloth loss, and catch inflated
                  scrap claims.
                </p>

                {/* Interactive Toy */}
                <div className="mt-5 space-y-3.5 rounded-2xl border border-[#E2DFD7] bg-[#F7F6F2] p-4">
                  {/* Real Clickable Photo Preview + Laser Scanline + Click-to-Zoom Pill */}
                  <button
                    type="button"
                    onClick={() => setLightboxOpen(true)}
                    aria-label="Zoom in on stained navy polo shirt photo"
                    className="group relative block aspect-[16/10] w-full overflow-hidden rounded-xl border border-[#CFCBC0] bg-white text-left cursor-zoom-in focus:outline-none focus:ring-2 focus:ring-[#065F46]"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/demo/stained-polo-shirt.jpg"
                      alt="Real oil-stained navy polo shirt reported by a karigar"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                    />

                    {/* Subtle Click to zoom overlay pill */}
                    <span className="pointer-events-none absolute right-2.5 bottom-2.5 inline-flex items-center gap-1.5 rounded-full bg-[#111827]/75 px-3 py-1 text-sm font-semibold text-white backdrop-blur-xs transition-colors group-hover:bg-[#065F46]">
                      <ZoomIn className="h-3.5 w-3.5" />
                      <span>Click to zoom</span>
                    </span>

                    {/* Smooth continuous laser scanline while scanning */}
                    {scanPhase === "scanning" && !prefersReducedMotion && (
                      <>
                        <motion.div
                          initial={{ top: "0%" }}
                          animate={{ top: ["0%", "94%", "0%"] }}
                          transition={{
                            duration: 1.0,
                            repeat: Infinity,
                            ease: "easeInOut",
                          }}
                          className="pointer-events-none absolute right-0 left-0 h-1 bg-[#10B981] shadow-[0_0_16px_5px_rgba(16,185,129,0.85)]"
                        />
                        <div className="pointer-events-none absolute inset-0 bg-[#065F46]/15" />
                      </>
                    )}

                    {/* Glowing defect detection reticle over stain area */}
                    <AnimatePresence>
                      {scanPhase === "scanned" && (
                        <motion.div
                          initial={{ opacity: 0, scale: 1.25 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={{ opacity: 0, scale: 0.9 }}
                          transition={{
                            type: "spring",
                            stiffness: 360,
                            damping: 22,
                          }}
                          className="pointer-events-none absolute top-[28%] left-[34%] h-14 w-14 rounded-lg border-2 border-[#BE123C] bg-[#BE123C]/15 shadow-[0_0_14px_rgba(190,18,60,0.55)]"
                        >
                          <span className="absolute -top-1 -left-1 h-2.5 w-2.5 border-t-2 border-l-2 border-white" />
                          <span className="absolute -top-1 -right-1 h-2.5 w-2.5 border-t-2 border-r-2 border-white" />
                          <span className="absolute -bottom-1 -left-1 h-2.5 w-2.5 border-b-2 border-l-2 border-white" />
                          <span className="absolute -right-1 -bottom-1 h-2.5 w-2.5 border-r-2 border-b-2 border-white" />
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </button>

                  {/* Affected Quantity Stepper + Quick Presets (2, 6, 15) */}
                  <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[#E2DFD7] bg-white px-3 py-2.5">
                    <label
                      htmlFor="bento-shirts-affected"
                      className="text-sm font-bold text-[#111827]"
                    >
                      Shirts affected
                    </label>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="inline-flex items-center overflow-hidden rounded-xl border border-[#CFCBC0] bg-[#F7F6F2]">
                        <button
                          type="button"
                          onClick={() => setAffectedQty((q) => clampQty(q - 1))}
                          disabled={affectedQty <= 1}
                          aria-label="Decrease shirts affected"
                          className="inline-flex min-h-11 min-w-11 items-center justify-center text-[#111827] transition-colors hover:bg-white disabled:opacity-40 cursor-pointer"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <input
                          id="bento-shirts-affected"
                          type="number"
                          min={1}
                          max={30}
                          value={affectedQty}
                          onChange={(e) => {
                            const parsed = Number.parseInt(e.target.value, 10);
                            if (!Number.isNaN(parsed)) {
                              setAffectedQty(clampQty(parsed));
                            }
                          }}
                          className="min-h-11 w-12 bg-white text-center font-mono text-base font-bold text-[#111827] tabular-nums focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setAffectedQty((q) => clampQty(q + 1))}
                          disabled={affectedQty >= 30}
                          aria-label="Increase shirts affected"
                          className="inline-flex min-h-11 min-w-11 items-center justify-center text-[#111827] transition-colors hover:bg-white disabled:opacity-40 cursor-pointer"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>

                      <div
                        className="flex items-center gap-1.5"
                        role="group"
                        aria-label="Quick shirt count presets"
                      >
                        {PRESET_QUANTITIES.map((preset) => {
                          const active = affectedQty === preset;
                          return (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setAffectedQty(preset)}
                              className={`inline-flex min-h-11 min-w-10 items-center justify-center rounded-xl border px-2.5 font-mono text-sm font-bold transition-colors cursor-pointer ${
                                active
                                  ? "border-[#065F46] bg-[#065F46] text-white"
                                  : "border-[#E2DFD7] bg-[#F7F6F2] text-[#374151] hover:border-[#065F46] hover:text-[#065F46]"
                              }`}
                            >
                              {preset}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Dynamic 3-Signal Analysis Output */}
                  <div className="space-y-2.5">
                    {scanPhase === "scanned" ? (
                      <motion.div
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{
                          type: "spring",
                          stiffness: 340,
                          damping: 24,
                        }}
                        className="space-y-2.5"
                      >
                        {/* Signal 1: Stain Confirmed */}
                        <div className="flex items-center gap-2 rounded-xl border border-[#E2DFD7] bg-white px-3 py-2 text-sm font-semibold text-[#111827]">
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#065F46]" />
                          <span>
                            Oil stain confirmed (Scrap) · Visible in photo: 1
                            shirt
                          </span>
                        </div>

                        {/* Signal 2: Inventory Impact (Navy Cotton Fabric) */}
                        <div className="rounded-xl border border-[#E2DFD7] bg-white p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-bold">
                            <span className="text-[#374151]">
                              Navy Cotton Fabric
                            </span>
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`rounded-full border px-2.5 py-0.5 text-sm font-bold ${
                                  needsRestock
                                    ? "border-[#FDE68A] bg-[#FEF3C7] text-[#B45309]"
                                    : "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]"
                                }`}
                              >
                                {needsRestock
                                  ? "Restock Required (< 20m)"
                                  : "Stock OK"}
                              </span>
                              <span
                                className={`font-mono tabular-nums ${
                                  needsRestock
                                    ? "text-[#B45309]"
                                    : "text-[#065F46]"
                                }`}
                              >
                                <AnimatedNumber
                                  value={fabricMeters}
                                  format={formatMeters}
                                />{" "}
                                (-{clothNeeded.toFixed(2)}m)
                              </span>
                            </div>
                          </div>
                          <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#F7F6F2] ring-1 ring-[#E2DFD7]">
                            <motion.div
                              className={`h-full rounded-full transition-colors duration-300 ${
                                needsRestock ? "bg-[#B45309]" : "bg-[#065F46]"
                              }`}
                              initial={false}
                              animate={{ width: `${fabricWidth}%` }}
                              transition={{
                                type: "spring",
                                stiffness: 160,
                                damping: 24,
                              }}
                            />
                          </div>
                        </div>

                        {/* Signal 3: 3-Tier Anti-Fraud & Fair Pay Check */}
                        <div
                          className={`flex items-start gap-2.5 rounded-xl border p-3 text-sm leading-relaxed font-semibold transition-colors ${
                            antiFraudTier === "small"
                              ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]"
                              : antiFraudTier === "medium"
                                ? "border-[#FDE68A] bg-[#FEF3C7] text-[#92400E]"
                                : "border-[#FECDD3] bg-[#FFF1F2] text-[#BE123C]"
                          }`}
                        >
                          {antiFraudTier === "small" ? (
                            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
                          ) : antiFraudTier === "medium" ? (
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                          ) : (
                            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                          )}
                          <span>
                            {antiFraudTier === "small"
                              ? `Verified · Single photo matches small claim. Wage hold (PKR ${reviewHoldPkr.toLocaleString("en-US")}) sent for management review — earned pay untouched.`
                              : antiFraudTier === "medium"
                                ? `Photo Mismatch (1 shirt shown vs. ${affectedQty} claimed) · Group photo or scrap-bin count required before releasing ${clothNeeded.toFixed(2)}m cloth.`
                                : `High-Risk Bulk Claim (1 shirt shown vs. ${affectedQty} claimed) · Physical scrap-bin check & management approval required before releasing ${clothNeeded.toFixed(2)}m cloth or requesting restock.`}
                          </span>
                        </div>
                      </motion.div>
                    ) : (
                      <div className="rounded-xl border border-[#E2DFD7] bg-white p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-bold">
                          <span className="text-[#374151]">
                            Navy Cotton Fabric
                          </span>
                          <span className="font-mono text-[#065F46] tabular-nums">
                            <AnimatedNumber value={26} format={formatMeters} />{" "}
                            / 40m
                          </span>
                        </div>
                        <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#F7F6F2] ring-1 ring-[#E2DFD7]">
                          <div
                            className="h-full rounded-full bg-[#065F46]"
                            style={{ width: "65%" }}
                          />
                        </div>
                        <p className="mt-2.5 text-sm font-medium text-[#4B5563]">
                          {scanPhase === "scanning"
                            ? "Analyzing stain photo and checking claim count…"
                            : "Pick a shirt count (2, 6, or 15) and tap below to test cloth math and anti-fraud checks."}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <motion.button
                type="button"
                whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                onClick={handleScanPhoto}
                disabled={scanPhase === "scanning"}
                className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#065F46] px-5 text-base font-semibold text-white transition-colors hover:bg-[#047857] disabled:opacity-75 cursor-pointer"
              >
                {scanPhase === "scanned" ? (
                  <>
                    <RotateCcw className="h-4 w-4" />
                    <span>Reset Check</span>
                  </>
                ) : (
                  <>
                    <ScanLine className="h-4 w-4" />
                    <span>
                      {scanPhase === "scanning"
                        ? "Analyzing Photo…"
                        : "Analyze Photo & Stock"}
                    </span>
                  </>
                )}
              </motion.button>
            </SpotlightTiltCard>
          </StaggerItem>

          {/* CARD 3: Fair Karigar Pay Ledger */}
          <StaggerItem>
            <SpotlightTiltCard
              as="article"
              className="h-full rounded-3xl border border-[#E2DFD7] bg-white p-5 shadow-xs sm:p-7"
            >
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
                  Clear Karigar Pay (Hisaab)
                </h3>
                <p className="mt-1 text-base text-[#374151]">
                  Counts every stitched piece. Mistakes never cut pay
                  automatically.
                </p>

                {/* Interactive Toy */}
                <div className="mt-5 min-h-[186px] rounded-2xl border border-[#E2DFD7] bg-[#F7F6F2] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#A7F3D0] bg-white p-3.5">
                    <div>
                      <p className="text-base font-bold text-[#111827]">
                        Master Tariq
                      </p>
                      <p className="text-sm text-[#4B5563]">
                        42 shirts stitched today
                      </p>
                    </div>

                    {/* Emerald Shield Bounce Locking PKR 5,880 Untouched */}
                    <motion.div
                      key={defectFlagged ? "locked-bounce" : "locked-steady"}
                      animate={
                        defectFlagged && !prefersReducedMotion
                          ? {
                              scale: [1, 1.09, 0.97, 1.02, 1],
                              boxShadow: [
                                "0 0 0 0 rgba(6,95,70,0)",
                                "0 0 0 7px rgba(6,95,70,0.22)",
                                "0 0 0 0 rgba(6,95,70,0)",
                              ],
                            }
                          : { scale: 1 }
                      }
                      transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-1.5"
                    >
                      <motion.span
                        animate={
                          defectFlagged && !prefersReducedMotion
                            ? { rotate: [0, -14, 10, 0] }
                            : { rotate: 0 }
                        }
                        transition={{ duration: 0.45 }}
                        className="inline-flex"
                      >
                        <ShieldCheck className="h-4 w-4 text-[#065F46]" />
                      </motion.span>
                      <span className="font-mono text-sm font-extrabold text-[#065F46] tabular-nums sm:text-base">
                        Earned: <AnimatedNumber value={5880} format={formatPkr} />{" "}
                        · Safe
                      </span>
                    </motion.div>
                  </div>

                  <div className="mt-3 min-h-[80px]">
                    <AnimatePresence mode="wait">
                      {defectFlagged ? (
                        <motion.div
                          key="hold-chip"
                          initial={{ opacity: 0, y: 10, scale: 0.95 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: -6, scale: 0.96 }}
                          transition={{ type: "spring", stiffness: 360, damping: 24 }}
                          className="space-y-1.5 rounded-xl border border-[#FDE68A] bg-[#FEF3C7] px-3.5 py-3 shadow-2xs"
                        >
                          <div className="flex items-start gap-2 text-sm font-bold text-[#B45309]">
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                            <span>
                              15 stained shirts (PKR 1,575) · Waiting for
                              Management Review
                            </span>
                          </div>
                          <p className="text-sm font-medium text-[#374151]">
                            Nothing is deducted until you check the photo and
                            decide.
                          </p>
                        </motion.div>
                      ) : (
                        <motion.div
                          key="no-hold"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          className="flex min-h-[68px] items-center rounded-xl border border-dashed border-[#CFCBC0] px-3.5 py-2.5 text-sm leading-relaxed font-medium text-[#4B5563]"
                        >
                          What if 15 shirts get stained? Tap below to see how
                          earned wages stay protected.
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </div>
              </div>

              <motion.button
                type="button"
                whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                onClick={() => setDefectFlagged((prev) => !prev)}
                className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#065F46] px-5 text-base font-semibold text-white transition-colors hover:bg-[#047857] cursor-pointer"
              >
                {defectFlagged ? (
                  <>
                    <RotateCcw className="h-4 w-4" />
                    <span>Reset</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-4 w-4" />
                    <span>Report Stain Mistake</span>
                  </>
                )}
              </motion.button>
            </SpotlightTiltCard>
          </StaggerItem>

          {/* CARD 4: 1-Tap Owner Safety Gate */}
          <StaggerItem>
            <SpotlightTiltCard
              as="article"
              className="h-full rounded-3xl border border-[#E2DFD7] bg-white p-5 shadow-xs sm:p-7"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]">
                    <ShieldCheck className="h-5 w-5" />
                  </span>
                  <span className="rounded-full border border-[#E2DFD7] bg-[#F7F6F2] px-3 py-1 text-sm font-semibold text-[#374151]">
                    1-Tap Control
                  </span>
                </div>

                <h3 className="mt-4 text-xl font-bold tracking-tight text-[#111827]">
                  Management Approval in 1 Tap
                </h3>
                <p className="mt-1 text-base text-[#374151]">
                  AI writes the fix and message. Nothing is sent until you tap
                  Approve.
                </p>

                {/* Interactive Toy */}
                <div className="mt-5 rounded-2xl border border-[#E2DFD7] bg-[#F7F6F2] p-4">
                  {/* 3-Node Approval Track with Animated SVG Progress Line */}
                  <div className="relative">
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 300 12"
                      fill="none"
                      className="pointer-events-none absolute top-1/2 right-8 left-8 z-0 h-3 w-[calc(100%-4rem)] -translate-y-1/2"
                      preserveAspectRatio="none"
                    >
                      <path
                        d="M 0 6 L 300 6"
                        stroke="#CFCBC0"
                        strokeWidth="2.5"
                        strokeDasharray="4 4"
                      />
                      <motion.path
                        d="M 0 6 L 300 6"
                        stroke={trackColor}
                        strokeWidth="3"
                        strokeLinecap="round"
                        initial={false}
                        animate={{ pathLength: trackProgress }}
                        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                      />
                    </svg>

                    <div className="relative z-10 grid grid-cols-3 items-center gap-2">
                      <div className="flex flex-col items-center rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-2 text-center shadow-2xs">
                        <span className="text-sm leading-tight font-bold text-[#065F46]">
                          AI Ready
                        </span>
                      </div>

                      <motion.div
                        layout
                        className={`flex flex-col items-center rounded-xl border px-2 py-2 text-center shadow-2xs transition-colors duration-300 ${
                          gateDecision === "paused"
                            ? "border-[#FDE68A] bg-[#FEF3C7] text-[#B45309]"
                            : gateDecision === "approved"
                              ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]"
                              : "border-[#FECDD3] bg-[#FFF1F2] text-[#BE123C]"
                        }`}
                      >
                        <span className="text-sm leading-tight font-bold">
                          {gateDecision === "paused"
                            ? "Waiting for You"
                            : gateDecision === "approved"
                              ? "Approved"
                              : "Rejected"}
                        </span>
                      </motion.div>

                      <motion.div
                        layout
                        className={`flex flex-col items-center rounded-xl border px-2 py-2 text-center shadow-2xs transition-colors duration-300 ${
                          gateDecision === "approved"
                            ? "border-[#A7F3D0] bg-[#065F46] text-white"
                            : gateDecision === "rejected"
                              ? "border-[#FECDD3] bg-[#BE123C] text-white"
                              : "border-[#E2DFD7] bg-white text-[#4B5563]"
                        }`}
                      >
                        <span className="text-sm leading-tight font-bold">
                          {gateDecision === "rejected"
                            ? "Not Sent"
                            : "Sent & Done"}
                        </span>
                      </motion.div>
                    </div>
                  </div>

                  {/* Live Language Switcher (AnimatedSegmentedControl) + 1-Line WhatsApp Draft */}
                  <div className="mt-3.5 rounded-xl border border-[#E2DFD7] bg-white p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[#4B5563]">
                        WhatsApp Draft
                      </span>
                      <AnimatedSegmentedControl
                        options={GATE_LANG_OPTIONS}
                        value={gateLang}
                        onChange={setGateLang}
                        layoutId="bento-gate-lang-pill"
                        ariaLabel="WhatsApp draft language"
                        className="rounded-xl border-[#E2DFD7] bg-[#F7F6F2] p-1"
                        buttonClassName="min-h-10 rounded-lg px-3 py-1.5 text-sm"
                      />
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
                          ? "Sajid bhai, Order 402 ke liye 4 ghante overtime approve ho gaya (PKR 1,680)."
                          : "Sajid: 4h overtime on Order 402 is approved (PKR 1,680)."}
                      </motion.p>
                    </AnimatePresence>
                  </div>
                </div>
              </div>

              {/* Approve / Reject Pill Controls with Expanding Emerald Pulse Ring */}
              <div className="mt-4 flex items-center gap-2.5">
                <div className="relative flex-1">
                  <AnimatePresence>
                    {approveRingNonce > 0 &&
                      gateDecision === "approved" &&
                      !prefersReducedMotion && (
                        <motion.span
                          key={approveRingNonce}
                          aria-hidden="true"
                          initial={{ scale: 0.94, opacity: 0.75 }}
                          animate={{ scale: 1.12, opacity: 0 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.65, ease: "easeOut" }}
                          className="pointer-events-none absolute inset-0 rounded-xl border-2 border-[#065F46]"
                        />
                      )}
                  </AnimatePresence>

                  <motion.button
                    type="button"
                    whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
                    onClick={handleToggleApprove}
                    className={`relative inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 text-base font-semibold transition-colors cursor-pointer ${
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
                  </motion.button>
                </div>

                <motion.button
                  type="button"
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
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
                </motion.button>
              </div>
            </SpotlightTiltCard>
          </StaggerItem>
        </StaggerGrid>
      </div>
    </section>

    <ImageLightboxModal
      imageUrl={lightboxOpen ? "/demo/stained-polo-shirt.jpg" : null}
      caption="Real oil-stained navy polo shirt · 1 shirt visible in karigar photo"
      onClose={() => setLightboxOpen(false)}
    />
    </>
  );
}
