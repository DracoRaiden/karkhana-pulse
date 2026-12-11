"use client";

import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  Layers,
  MapPin,
  MessageCircle,
  Mic,
  Package,
  Receipt,
  RotateCcw,
  ScanFace,
  Send,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  User,
  X,
} from "lucide-react";
import { formatPkr } from "@/lib/format";
import { LandingBackdrop } from "@/components/landing/LandingBackdrop";
import { AnimatedNumber } from "@/components/motion/AnimatedNumber";
import {
  AnimatedSegmentedControl,
  type SegmentedOption,
} from "@/components/motion/AnimatedSegmentedControl";
import { RevealSection } from "@/components/motion/RevealSection";
import { SpotlightTiltCard } from "@/components/motion/SpotlightTiltCard";
import { StaggerGrid, StaggerItem } from "@/components/motion/StaggerGrid";

// ---------------------------------------------------------------------------
// Card 1: Day-0 WhatsApp Setup data
// ---------------------------------------------------------------------------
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

// ---------------------------------------------------------------------------
// Card 3: Selfie Shift & Overtime options
// ---------------------------------------------------------------------------
const SHIFT_MODE_OPTIONS: readonly SegmentedOption<"8h" | "10h">[] = [
  { value: "8h", label: "8h Regular" },
  { value: "10h", label: "10h (2h OT)" },
];

// ---------------------------------------------------------------------------
// Card 4: Voice & Chat Hisaab Co-Pilot prompts
// ---------------------------------------------------------------------------
type CopilotPromptId = "profit" | "udhaar" | "advance";

const COPILOT_PROMPTS: readonly {
  id: CopilotPromptId;
  chipLabel: string;
  spokenText: string;
  mode: "qa" | "command";
}[] = [
  {
    id: "profit",
    chipLabel: "Net profit today?",
    spokenText: "Aaj ka asli net munafa kitna bana?",
    mode: "qa",
  },
  {
    id: "udhaar",
    chipLabel: "Who owes most?",
    spokenText: "Sab se zyada udhaar kis party par baqi hai?",
    mode: "qa",
  },
  {
    id: "advance",
    chipLabel: "Bilal 1,500 advance",
    spokenText: "Bilal ko 1,500 rupay advance diya hai, likh lo",
    mode: "command",
  },
];

// ---------------------------------------------------------------------------
// Card 5: Auto Stock Deduction presets
// ---------------------------------------------------------------------------
const DAMAGE_PRESETS = [4, 10, 15] as const;

// ---------------------------------------------------------------------------
// Card 6: Management Approval language options
// ---------------------------------------------------------------------------
const GATE_LANG_OPTIONS: readonly SegmentedOption<"en" | "ur">[] = [
  { value: "en", label: "English" },
  { value: "ur", label: "Roman Urdu" },
];

const formatMeters = (v: number) => `${v.toFixed(2)}m`;

export function InteractiveBentoSection() {
  const prefersReducedMotion = useReducedMotion();

  // Card 1: Start from Old WhatsApp Chats
  const [chatParsed, setChatParsed] = useState(false);

  // Card 2: Price-Creep Alert (Supplier Bill Scanner)
  const [billScanned, setBillScanned] = useState(false);
  const [pushbackSent, setPushbackSent] = useState(false);

  // Card 3: Selfie Shift Attendance & Overtime Pay
  const [shiftStep, setShiftStep] = useState<"idle" | "in" | "out">("idle");
  const [shiftMode, setShiftMode] = useState<"8h" | "10h">("10h");

  // Card 4: Voice & Chat Hisaab Co-Pilot
  const [activePromptId, setActivePromptId] =
    useState<CopilotPromptId>("profit");
  const [isListening, setIsListening] = useState(false);
  const [usedVoice, setUsedVoice] = useState(false);
  const [advanceStatus, setAdvanceStatus] = useState<
    "pending" | "saved" | "cancelled"
  >("pending");
  const voiceTimerRef = useRef<number | null>(null);

  // Card 5: Automated Stock Updates & Restock Message
  const [damagedQty, setDamagedQty] = useState<number>(15);
  const [damageLogged, setDamageLogged] = useState(false);
  const [restockSent, setRestockSent] = useState(false);

  // Card 6: Management Approval in 1 Tap
  const [gateLang, setGateLang] = useState<"en" | "ur">("ur");
  const [gateDecision, setGateDecision] = useState<
    "paused" | "approved" | "rejected"
  >("paused");
  const [approveRingNonce, setApproveRingNonce] = useState(0);

  useEffect(() => {
    return () => {
      if (voiceTimerRef.current !== null) {
        window.clearTimeout(voiceTimerRef.current);
      }
    };
  }, []);

  // Card 3 derived payroll math (mirrors agents/app/services/rekognition_attendance.py)
  // REGULAR_SHIFT_HOURS = 8.0, overtime_hourly_pkr = 420, regular_hourly_pkr = round(420 / 1.5) = 280
  const regularHours = 8;
  const overtimeHours = shiftMode === "10h" ? 2 : 0;
  const regularPayPkr = regularHours * 280; // PKR 2,240
  const overtimePayPkr = overtimeHours * 420; // PKR 840 or 0
  const totalShiftPayPkr = regularPayPkr + overtimePayPkr; // PKR 3,080 or 2,240

  const handleShiftAction = () => {
    if (shiftStep === "idle") {
      setShiftStep("in");
    } else if (shiftStep === "in") {
      setShiftStep("out");
    } else {
      setShiftStep("idle");
    }
  };

  // Card 4 voice simulation
  const handleSelectPrompt = (id: CopilotPromptId, viaVoice = false) => {
    setActivePromptId(id);
    setUsedVoice(viaVoice);
    if (id === "advance") {
      setAdvanceStatus("pending");
    }
  };

  const handleVoiceCommand = () => {
    if (isListening) return;
    const currentIdx = COPILOT_PROMPTS.findIndex(
      (p) => p.id === activePromptId,
    );
    const nextPrompt =
      COPILOT_PROMPTS[(currentIdx + 1) % COPILOT_PROMPTS.length];

    setIsListening(true);
    const delay = prefersReducedMotion ? 120 : 850;
    voiceTimerRef.current = window.setTimeout(() => {
      setIsListening(false);
      handleSelectPrompt(nextPrompt.id, true);
    }, delay);
  };

  const activePrompt =
    COPILOT_PROMPTS.find((p) => p.id === activePromptId) ?? COPILOT_PROMPTS[0];

  // Card 5 derived stock math (mirrors agents/app/engines/wage_stock_engine.py)
  // ORD-402 uses MAT-01 at 0.75m per scrapped shirt; starts at 26.0m, reorder threshold 20.0m
  const clothDeducted = damagedQty * 0.75;
  const currentStockMeters = damageLogged
    ? Math.max(0, 26.0 - clothDeducted)
    : 26.0;
  const belowThreshold = damageLogged && currentStockMeters < 20.0;
  const stockBarPct = Math.round((currentStockMeters / 40) * 100);
  const recommendedPoMeters = 30;
  const recommendedPoCostPkr = recommendedPoMeters * 650; // PKR 19,500

  // Card 6 derived track state
  const handleToggleApprove = () => {
    setGateDecision((prev) => {
      const next = prev === "approved" ? "paused" : "approved";
      if (next === "approved") {
        setApproveRingNonce((n) => n + 1);
      }
      return next;
    });
  };

  const trackProgress = gateDecision === "paused" ? 0.5 : 1;
  const trackColor =
    gateDecision === "approved"
      ? "#065F46"
      : gateDecision === "rejected"
        ? "#BE123C"
        : "#B45309";

  return (
    <section
      id="features"
      className="relative flex min-h-[100dvh] scroll-mt-18 flex-col justify-center overflow-x-clip border-b border-[#E2DFD7] bg-white/75 py-24 sm:py-32 lg:py-40"
    >
      <LandingBackdrop variant="bento" />
      <div className="relative z-10 mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8">
        <RevealSection className="mx-auto max-w-2xl text-center">
          <h2 className="text-[30px] leading-tight font-extrabold tracking-tight text-[#111827] sm:text-4xl">
            Click each card to test.
          </h2>
          <p className="mt-3 text-base text-[#374151] sm:text-lg">
            Tap any live control below to see how Karkhana Pulse protects your
            workshop.
          </p>
        </RevealSection>

        <StaggerGrid className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
          {/* =============================================================== */}
          {/* CARD 1: Start from Old WhatsApp Chats (KEPT)                    */}
          {/* =============================================================== */}
          <StaggerItem>
            <SpotlightTiltCard
              as="article"
              className="flex h-full flex-col justify-between rounded-3xl border border-[#E2DFD7] bg-white p-5 shadow-xs sm:p-7"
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
                <div className="mt-5 min-h-[208px] overflow-hidden rounded-2xl border border-[#E2DFD7] bg-[#F7F6F2] p-4">
                  <AnimatePresence mode="popLayout" initial={false}>
                    {!chatParsed ? (
                      <motion.div
                        key="raw-lines"
                        layout
                        initial={{ opacity: 0, scale: 0.96, y: 6 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.94, y: -8 }}
                        transition={{
                          duration: 0.24,
                          ease: [0.22, 1, 0.36, 1],
                        }}
                        className="space-y-2.5"
                      >
                        {RAW_WHATSAPP_LINES.map((line, idx) => (
                          <motion.div
                            key={line}
                            layout
                            initial={
                              prefersReducedMotion
                                ? undefined
                                : { opacity: 0, x: -6 }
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

          {/* =============================================================== */}
          {/* CARD 2: Price-Creep Alerts (2ND POSITION — HIGH PRIORITY)       */}
          {/* =============================================================== */}
          <StaggerItem>
            <SpotlightTiltCard
              as="article"
              spotlightColor="rgba(190, 18, 60, 0.07)"
              className="flex h-full flex-col justify-between rounded-3xl border border-[#E2DFD7] bg-white p-5 shadow-xs sm:p-7"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-[#FECDD3] bg-[#FFF1F2] text-[#BE123C]">
                    <TrendingUp className="h-5 w-5" />
                  </span>
                  <span className="rounded-full border border-[#FECDD3] bg-[#FFF1F2] px-3 py-1 text-sm font-semibold text-[#BE123C]">
                    Price-Creep Alert
                  </span>
                </div>

                <h3 className="mt-4 text-xl font-bold tracking-tight text-[#111827]">
                  Catch Secret Supplier Price Spikes
                </h3>
                <p className="mt-1 text-base text-[#374151]">
                  Snap any paper bill. Auto-adds stock and flags quiet rate
                  hikes of 5% or more.
                </p>

                {/* Interactive Toy: Supplier Bill Scan -> Price-Creep Flag */}
                <div className="mt-5 min-h-[208px] rounded-2xl border border-[#E2DFD7] bg-[#F7F6F2] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold text-[#4B5563]">
                    <span className="inline-flex items-center gap-1.5 text-[#111827]">
                      <Receipt className="h-4 w-4 text-[#065F46]" />
                      <span>Faisalabad Looms Co.</span>
                    </span>
                    <span className="font-mono text-sm text-[#4B5563]">
                      Bill #FL-819
                    </span>
                  </div>

                  <div className="mt-3 space-y-2.5">
                    {/* Line Item 1: MAT-01 Navy Pique */}
                    <div
                      className={`rounded-xl border px-3.5 py-2.5 transition-colors ${
                        billScanned
                          ? "border-[#FECDD3] bg-[#FFF1F2]"
                          : "border-[#E2DFD7] bg-white"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-bold text-[#111827]">
                          Navy Cotton Pique · 30m
                        </span>
                        {billScanned ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#BE123C] px-2.5 py-0.5 font-mono text-sm font-bold text-white tabular-nums">
                            +12.3% SPIKE
                          </span>
                        ) : (
                          <span className="font-mono text-sm font-bold text-[#111827] tabular-nums">
                            PKR 730/m
                          </span>
                        )}
                      </div>
                      <p className="mt-1 font-mono text-sm text-[#4B5563] tabular-nums">
                        {billScanned
                          ? "Was PKR 650/m → Now PKR 730/m (+PKR 2,400 extra)"
                          : "Last paid baseline: PKR 650/m"}
                      </p>
                    </div>

                    {/* Line Item 2: MAT-05 Thread Cones */}
                    <div
                      className={`rounded-xl border px-3.5 py-2.5 transition-colors ${
                        billScanned
                          ? "border-[#FDE68A] bg-[#FEF3C7]/75"
                          : "border-[#E2DFD7] bg-white"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-bold text-[#111827]">
                          Embroidery Thread · 15 cones
                        </span>
                        {billScanned ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#B45309] px-2.5 py-0.5 font-mono text-sm font-bold text-white tabular-nums">
                            +7.4% SPIKE
                          </span>
                        ) : (
                          <span className="font-mono text-sm font-bold text-[#111827] tabular-nums">
                            PKR 365/cone
                          </span>
                        )}
                      </div>
                      <p className="mt-1 font-mono text-sm text-[#4B5563] tabular-nums">
                        {billScanned
                          ? "Was PKR 340 → Now PKR 365 · Stock auto-updated"
                          : "Last paid baseline: PKR 340/cone"}
                      </p>
                    </div>

                    {/* Optional WhatsApp Pushback Draft once sent */}
                    <AnimatePresence>
                      {billScanned && pushbackSent && (
                        <motion.div
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -4 }}
                          className="flex items-start gap-2 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-2 text-sm font-medium text-[#065F46]"
                        >
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                          <span>
                            WhatsApp pushback ready: &ldquo;Navy Pique jumped
                            PKR 650 → 730 (+12.3%). Please revise rate.&rdquo;
                          </span>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </div>
              </div>

              {!billScanned ? (
                <motion.button
                  type="button"
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                  onClick={() => setBillScanned(true)}
                  className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#065F46] px-5 text-base font-semibold text-white transition-colors hover:bg-[#047857] cursor-pointer"
                >
                  <AlertTriangle className="h-4 w-4" />
                  <span>Check Bill for Price Spikes</span>
                </motion.button>
              ) : (
                <div className="mt-4 flex items-center gap-2.5">
                  <motion.button
                    type="button"
                    whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                    onClick={() => setPushbackSent((prev) => !prev)}
                    className={`inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl px-4 text-base font-semibold text-white transition-colors cursor-pointer ${
                      pushbackSent
                        ? "bg-[#047857]"
                        : "bg-[#BE123C] hover:bg-[#9F1239]"
                    }`}
                  >
                    {pushbackSent ? (
                      <>
                        <CheckCircle2 className="h-4 w-4" />
                        <span>Pushback Ready</span>
                      </>
                    ) : (
                      <>
                        <MessageCircle className="h-4 w-4" />
                        <span>Challenge Vendor</span>
                      </>
                    )}
                  </motion.button>
                  <motion.button
                    type="button"
                    whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
                    onClick={() => {
                      setBillScanned(false);
                      setPushbackSent(false);
                    }}
                    className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl border border-[#CFCBC0] bg-white px-4 text-base font-semibold text-[#111827] transition-colors hover:bg-[#F7F6F2] cursor-pointer"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Reset</span>
                  </motion.button>
                </div>
              )}
            </SpotlightTiltCard>
          </StaggerItem>

          {/* =============================================================== */}
          {/* CARD 3: Selfie Shift Attendance & Overtime Pay (NEW)            */}
          {/* =============================================================== */}
          <StaggerItem>
            <SpotlightTiltCard
              as="article"
              className="flex h-full flex-col justify-between rounded-3xl border border-[#E2DFD7] bg-white p-5 shadow-xs sm:p-7"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]">
                    <ScanFace className="h-5 w-5" />
                  </span>
                  <span className="rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-1 text-sm font-semibold text-[#065F46]">
                    Face + GPS
                  </span>
                </div>

                <h3 className="mt-4 text-xl font-bold tracking-tight text-[#111827]">
                  Selfie Attendance &amp; Overtime Pay
                </h3>
                <p className="mt-1 text-base text-[#374151]">
                  A 2-second selfie confirms the karigar&apos;s face and factory
                  GPS, then auto-calculates shift and overtime wages.
                </p>

                {/* Interactive Toy: Clock In -> Clock Out -> Automatic OT Pay */}
                <div className="mt-5 min-h-[218px] space-y-3 rounded-2xl border border-[#E2DFD7] bg-[#F7F6F2] p-4">
                  {/* Worker Header + Shift Length Toggle */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2DFD7] bg-white px-3.5 py-2.5">
                    <div>
                      <p className="text-base font-bold text-[#111827]">
                        Master Tariq
                      </p>
                      <p className="text-sm text-[#4B5563]">
                        Stitching · OT after 8h
                      </p>
                    </div>
                    <AnimatedSegmentedControl
                      options={SHIFT_MODE_OPTIONS}
                      value={shiftMode}
                      onChange={setShiftMode}
                      layoutId="bento-shift-mode-pill"
                      ariaLabel="Select shift length"
                      className="rounded-xl border-[#E2DFD7] bg-[#F7F6F2] p-1"
                      buttonClassName="min-h-10 rounded-lg px-2.5 py-1 text-sm"
                    />
                  </div>

                  {/* Verification Badges (Rekognition + GPS Geofence) */}
                  <div className="grid grid-cols-2 gap-2">
                    <div
                      className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold transition-colors ${
                        shiftStep !== "idle"
                          ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]"
                          : "border-[#E2DFD7] bg-white text-[#4B5563]"
                      }`}
                    >
                      <ScanFace className="h-4 w-4 shrink-0" />
                      <span className="truncate">
                        {shiftStep !== "idle" ? "Face 99.1%" : "Face Match"}
                      </span>
                    </div>

                    <div
                      className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold transition-colors ${
                        shiftStep !== "idle"
                          ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]"
                          : "border-[#E2DFD7] bg-white text-[#4B5563]"
                      }`}
                    >
                      <MapPin className="h-4 w-4 shrink-0" />
                      <span className="truncate">
                        {shiftStep !== "idle" ? "On-Site (18m)" : "GPS ≤ 300m"}
                      </span>
                    </div>
                  </div>

                  {/* Dynamic Shift Status & Pay Breakdown */}
                  <AnimatePresence mode="wait">
                    {shiftStep === "idle" ? (
                      <motion.div
                        key="shift-idle"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="rounded-xl border border-dashed border-[#CFCBC0] bg-white/70 px-3.5 py-3 text-sm font-medium text-[#4B5563]"
                      >
                        Tap below to clock Master Tariq in with a live selfie—no
                        proxy attendance from outside the factory.
                      </motion.div>
                    ) : shiftStep === "in" ? (
                      <motion.div
                        key="shift-in"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        className="flex items-center justify-between gap-2 rounded-xl border border-[#A7F3D0] bg-white px-3.5 py-3"
                      >
                        <div className="flex items-center gap-2 text-sm font-semibold text-[#065F46]">
                          <Clock className="h-4 w-4 shrink-0" />
                          <span>Clocked in at 09:00 AM PKT</span>
                        </div>
                        <span className="rounded-full bg-[#ECFDF5] px-2.5 py-0.5 font-mono text-sm font-bold text-[#065F46]">
                          Active
                        </span>
                      </motion.div>
                    ) : (
                      <motion.div
                        key="shift-out"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-3.5 py-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-bold text-[#065F46]">
                            {regularHours}h Regular
                            {overtimeHours > 0
                              ? ` + ${overtimeHours}h Overtime (1.5×)`
                              : " · No Overtime"}
                          </span>
                          <span className="font-mono text-base font-extrabold text-[#065F46] tabular-nums">
                            +
                            <AnimatedNumber
                              value={totalShiftPayPkr}
                              format={formatPkr}
                            />
                          </span>
                        </div>
                        <p className="mt-1 font-mono text-sm text-[#374151] tabular-nums">
                          {regularHours}h × 280
                          {overtimeHours > 0
                            ? ` + ${overtimeHours}h × 420`
                            : ""}{" "}
                          → Added straight to daily pay
                        </p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>

              <motion.button
                type="button"
                whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                onClick={handleShiftAction}
                className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#065F46] px-5 text-base font-semibold text-white transition-colors hover:bg-[#047857] cursor-pointer"
              >
                {shiftStep === "idle" ? (
                  <>
                    <ScanFace className="h-4 w-4" />
                    <span>Clock In with Selfie</span>
                  </>
                ) : shiftStep === "in" ? (
                  <>
                    <Clock className="h-4 w-4" />
                    <span>
                      Clock Out ({shiftMode === "10h" ? "10h Shift" : "8h Shift"}
                      ) &amp; Add Pay
                    </span>
                  </>
                ) : (
                  <>
                    <RotateCcw className="h-4 w-4" />
                    <span>Reset Shift Demo</span>
                  </>
                )}
              </motion.button>
            </SpotlightTiltCard>
          </StaggerItem>

          {/* =============================================================== */}
          {/* CARD 4: Voice & Chat Daily Hisaab Co-Pilot (NEW)                */}
          {/* =============================================================== */}
          <StaggerItem>
            <SpotlightTiltCard
              as="article"
              className="flex h-full flex-col justify-between rounded-3xl border border-[#E2DFD7] bg-white p-5 shadow-xs sm:p-7"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]">
                    <Mic className="h-5 w-5" />
                  </span>
                  <span className="rounded-full border border-[#E2DFD7] bg-[#F7F6F2] px-3 py-1 text-sm font-semibold text-[#374151]">
                    Voice + Chat AI
                  </span>
                </div>

                <h3 className="mt-4 text-xl font-bold tracking-tight text-[#111827]">
                  Voice &amp; Chat Hisaab Co-Pilot
                </h3>
                <p className="mt-1 text-base text-[#374151]">
                  Speak or type any question or command about today&apos;s
                  hisaab kitaab—answered live from your workshop books.
                </p>

                {/* Interactive Toy: Quick Prompt Chips + Live Contextual Reply */}
                <div className="mt-5 min-h-[218px] space-y-3 rounded-2xl border border-[#E2DFD7] bg-[#F7F6F2] p-4">
                  {/* Tappable Prompt Chips */}
                  <div className="flex flex-wrap gap-1.5">
                    {COPILOT_PROMPTS.map((p) => {
                      const active = activePromptId === p.id && !isListening;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => handleSelectPrompt(p.id, false)}
                          className={`inline-flex min-h-9 items-center rounded-full border px-3 text-sm font-semibold transition-colors cursor-pointer ${
                            active
                              ? "border-[#065F46] bg-[#065F46] text-white"
                              : "border-[#E2DFD7] bg-white text-[#374151] hover:border-[#065F46] hover:text-[#065F46]"
                          }`}
                        >
                          {p.chipLabel}
                        </button>
                      );
                    })}
                  </div>

                  {/* Mini Chat Conversation */}
                  <AnimatePresence mode="wait">
                    {isListening ? (
                      <motion.div
                        key="voice-listening"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="flex min-h-[146px] flex-col items-center justify-center gap-3 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-4 text-center"
                      >
                        <div className="flex items-center gap-1.5">
                          {[0, 1, 2, 3, 4].map((bar) => (
                            <motion.span
                              key={bar}
                              animate={
                                prefersReducedMotion
                                  ? { height: 18 }
                                  : { height: [10, 26, 12] }
                              }
                              transition={{
                                duration: 0.55,
                                repeat: Infinity,
                                delay: bar * 0.08,
                              }}
                              className="w-1.5 rounded-full bg-[#065F46]"
                            />
                          ))}
                        </div>
                        <p className="text-sm font-semibold text-[#065F46]">
                          Listening to Urdu / English voice command…
                        </p>
                      </motion.div>
                    ) : (
                      <motion.div
                        key={activePrompt.id}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.2 }}
                        className="space-y-2.5"
                      >
                        {/* Owner Question / Voice Command Bubble */}
                        <div className="flex justify-end">
                          <div className="inline-flex max-w-[92%] items-center gap-1.5 rounded-2xl rounded-br-sm bg-[#DCFCE7] px-3.5 py-2 text-sm font-semibold text-[#111827]">
                            {usedVoice && (
                              <Mic className="h-3.5 w-3.5 shrink-0 text-[#065F46]" />
                            )}
                            <span>&ldquo;{activePrompt.spokenText}&rdquo;</span>
                          </div>
                        </div>

                        {/* Contextual Co-Pilot Reply */}
                        <div className="rounded-2xl rounded-bl-sm border border-[#E2DFD7] bg-white p-3.5 text-sm text-[#111827] shadow-2xs">
                          {activePrompt.id === "profit" && (
                            <div className="space-y-1.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-bold text-[#065F46]">
                                  Today&apos;s True Net Profit
                                </span>
                                <span className="font-mono text-base font-extrabold text-[#065F46] tabular-nums">
                                  PKR 42,600
                                </span>
                              </div>
                              <p className="font-mono text-sm text-[#4B5563] tabular-nums">
                                Sales 84,000 − Expenses 12,500 − Wages 28,900
                              </p>
                            </div>
                          )}

                          {activePrompt.id === "udhaar" && (
                            <div className="space-y-1.5">
                              <p className="font-semibold text-[#111827]">
                                Top unpaid balance:{" "}
                                <span className="font-mono font-bold text-[#BE123C]">
                                  Nordic Apparel (PKR 68,000)
                                </span>
                              </p>
                              <p className="text-sm text-[#4B5563]">
                                Next: Al-Rehman Exports (PKR 48,000) · 1-tap
                                WhatsApp reminder ready.
                              </p>
                            </div>
                          )}

                          {activePrompt.id === "advance" && (
                            <div className="space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-bold text-[#111827]">
                                  Worker Advance · Bilal Ahmed
                                </span>
                                <span className="font-mono text-sm font-extrabold text-[#065F46] tabular-nums">
                                  PKR 1,500
                                </span>
                              </div>
                              {advanceStatus === "pending" ? (
                                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                  <button
                                    type="button"
                                    onClick={() => setAdvanceStatus("saved")}
                                    className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-[#065F46] px-3 text-sm font-semibold text-white hover:bg-[#047857] cursor-pointer"
                                  >
                                    <Check className="h-3.5 w-3.5" />
                                    <span>Confirm &amp; Save</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setAdvanceStatus("cancelled")
                                    }
                                    className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[#E2DFD7] bg-[#F7F6F2] px-3 text-sm font-semibold text-[#374151] hover:bg-white cursor-pointer"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                    <span>Cancel</span>
                                  </button>
                                </div>
                              ) : advanceStatus === "saved" ? (
                                <p className="inline-flex items-center gap-1.5 font-semibold text-[#065F46]">
                                  <CheckCircle2 className="h-4 w-4" />
                                  <span>
                                    Saved to books · Deducted from Bilal&apos;s
                                    pay slip
                                  </span>
                                </p>
                              ) : (
                                <p className="font-medium text-[#4B5563]">
                                  Cancelled — books untouched.
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>

              <motion.button
                type="button"
                whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                onClick={handleVoiceCommand}
                disabled={isListening}
                className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#065F46] px-5 text-base font-semibold text-white transition-colors hover:bg-[#047857] disabled:opacity-75 cursor-pointer"
              >
                <Mic className="h-4 w-4" />
                <span>
                  {isListening
                    ? "Listening…"
                    : "Try Next Voice Command / Question"}
                </span>
              </motion.button>
            </SpotlightTiltCard>
          </StaggerItem>

          {/* =============================================================== */}
          {/* CARD 5: Automated Stock Deduction & Restock Message (NEW)       */}
          {/* =============================================================== */}
          <StaggerItem>
            <SpotlightTiltCard
              as="article"
              className="flex h-full flex-col justify-between rounded-3xl border border-[#E2DFD7] bg-white p-5 shadow-xs sm:p-7"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]">
                    <Package className="h-5 w-5" />
                  </span>
                  <span className="rounded-full border border-[#E2DFD7] bg-[#F7F6F2] px-3 py-1 text-sm font-semibold text-[#374151]">
                    Auto Inventory
                  </span>
                </div>

                <h3 className="mt-4 text-xl font-bold tracking-tight text-[#111827]">
                  Auto Stock Drop &amp; Restock Message
                </h3>
                <p className="mt-1 text-base text-[#374151]">
                  When shirts get damaged, replacement cloth deducts
                  automatically and drafts a supplier restock message.
                </p>

                {/* Interactive Toy: Damage Presets -> Live Stock Bar -> Restock Draft */}
                <div className="mt-5 min-h-[218px] space-y-3 rounded-2xl border border-[#E2DFD7] bg-[#F7F6F2] p-4">
                  {/* Damaged Pieces Selector */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2DFD7] bg-white px-3.5 py-2.5">
                    <span className="text-sm font-bold text-[#111827]">
                      Damaged shirts (0.75m/pc)
                    </span>
                    <div
                      className="flex items-center gap-1.5"
                      role="group"
                      aria-label="Select damaged shirt count"
                    >
                      {DAMAGE_PRESETS.map((qty) => {
                        const active = damagedQty === qty;
                        return (
                          <button
                            key={qty}
                            type="button"
                            onClick={() => {
                              setDamagedQty(qty);
                              setRestockSent(false);
                            }}
                            className={`inline-flex min-h-9 min-w-10 items-center justify-center rounded-lg border px-2.5 font-mono text-sm font-bold transition-colors cursor-pointer ${
                              active
                                ? "border-[#065F46] bg-[#065F46] text-white"
                                : "border-[#E2DFD7] bg-[#F7F6F2] text-[#374151] hover:border-[#065F46] hover:text-[#065F46]"
                            }`}
                          >
                            {qty}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Live Navy Cotton Stock Meter */}
                  <div className="rounded-xl border border-[#E2DFD7] bg-white p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-bold">
                      <span className="text-[#111827]">
                        Navy Cotton Fabric (MAT-01)
                      </span>
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-sm font-bold ${
                            belowThreshold
                              ? "border-[#FDE68A] bg-[#FEF3C7] text-[#B45309]"
                              : "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]"
                          }`}
                        >
                          {belowThreshold ? "Low (< 20m)" : "Stock OK"}
                        </span>
                        <span
                          className={`font-mono tabular-nums ${
                            belowThreshold ? "text-[#B45309]" : "text-[#065F46]"
                          }`}
                        >
                          <AnimatedNumber
                            value={currentStockMeters}
                            format={formatMeters}
                          />
                        </span>
                      </div>
                    </div>

                    <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#F7F6F2] ring-1 ring-[#E2DFD7]">
                      <motion.div
                        className={`h-full rounded-full transition-colors duration-300 ${
                          belowThreshold ? "bg-[#B45309]" : "bg-[#065F46]"
                        }`}
                        initial={false}
                        animate={{ width: `${stockBarPct}%` }}
                        transition={{
                          type: "spring",
                          stiffness: 160,
                          damping: 24,
                        }}
                      />
                    </div>
                  </div>

                  {/* Restock Draft / Status */}
                  <AnimatePresence mode="wait">
                    {!damageLogged ? (
                      <motion.div
                        key="stock-idle"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="rounded-xl border border-dashed border-[#CFCBC0] bg-white/70 px-3.5 py-2.5 text-sm font-medium text-[#4B5563]"
                      >
                        Tap below to log {damagedQty} damaged shirts (−
                        {clothDeducted.toFixed(2)}m) and watch stock &amp;
                        restock alerts update.
                      </motion.div>
                    ) : belowThreshold ? (
                      <motion.div
                        key="stock-po"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        className={`rounded-xl border px-3.5 py-2.5 text-sm ${
                          restockSent
                            ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]"
                            : "border-[#FDE68A] bg-[#FEF3C7]/85 text-[#92400E]"
                        }`}
                      >
                        {restockSent ? (
                          <div className="flex items-start gap-2 font-semibold">
                            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                            <span>
                              Restock WhatsApp sent to Faisalabad Looms Co. for{" "}
                              {recommendedPoMeters}m (
                              {formatPkr(recommendedPoCostPkr)}).
                            </span>
                          </div>
                        ) : (
                          <div className="space-y-1">
                            <p className="font-bold">
                              Auto-Drafted Restock Message ({recommendedPoMeters}
                              m · {formatPkr(recommendedPoCostPkr)}):
                            </p>
                            <p className="font-medium text-[#111827]">
                              &ldquo;Assalam-o-Alaikum Faisalabad Looms, aaj
                              urgent {recommendedPoMeters}m Navy Pique (MAT-01)
                              chahiye. Delivery confirm karein.&rdquo;
                            </p>
                          </div>
                        )}
                      </motion.div>
                    ) : (
                      <motion.div
                        key="stock-ok"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        className="flex items-start gap-2 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-3.5 py-2.5 text-sm font-semibold text-[#065F46]"
                      >
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>
                          Deducted {clothDeducted.toFixed(2)}m automatically.
                          Still above 20m limit—no restock PO needed yet.
                        </span>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>

              {!damageLogged ? (
                <motion.button
                  type="button"
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                  onClick={() => setDamageLogged(true)}
                  className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#065F46] px-5 text-base font-semibold text-white transition-colors hover:bg-[#047857] cursor-pointer"
                >
                  <Layers className="h-4 w-4" />
                  <span>
                    Log {damagedQty} Damaged Shirts (−{clothDeducted.toFixed(2)}
                    m)
                  </span>
                </motion.button>
              ) : belowThreshold && !restockSent ? (
                <div className="mt-4 flex items-center gap-2.5">
                  <motion.button
                    type="button"
                    whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                    onClick={() => setRestockSent(true)}
                    className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#065F46] px-4 text-base font-semibold text-white transition-colors hover:bg-[#047857] cursor-pointer"
                  >
                    <Send className="h-4 w-4" />
                    <span>Send Restock Message</span>
                  </motion.button>
                  <motion.button
                    type="button"
                    whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
                    onClick={() => {
                      setDamageLogged(false);
                      setRestockSent(false);
                    }}
                    className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl border border-[#CFCBC0] bg-white px-4 text-base font-semibold text-[#111827] transition-colors hover:bg-[#F7F6F2] cursor-pointer"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Reset</span>
                  </motion.button>
                </div>
              ) : (
                <motion.button
                  type="button"
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                  onClick={() => {
                    setDamageLogged(false);
                    setRestockSent(false);
                  }}
                  className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#065F46] px-5 text-base font-semibold text-white transition-colors hover:bg-[#047857] cursor-pointer"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>Reset Stock Demo</span>
                </motion.button>
              )}
            </SpotlightTiltCard>
          </StaggerItem>

          {/* =============================================================== */}
          {/* CARD 6: Management Approval in 1 Tap (KEPT)                     */}
          {/* =============================================================== */}
          <StaggerItem>
            <SpotlightTiltCard
              as="article"
              className="flex h-full flex-col justify-between rounded-3xl border border-[#E2DFD7] bg-white p-5 shadow-xs sm:p-7"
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
                <div className="mt-5 min-h-[218px] rounded-2xl border border-[#E2DFD7] bg-[#F7F6F2] p-4">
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
                        transition={{
                          duration: 0.45,
                          ease: [0.22, 1, 0.36, 1],
                        }}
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
  );
}
