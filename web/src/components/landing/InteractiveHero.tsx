"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AnimatePresence,
  motion,
  useInView,
  useReducedMotion,
  useScroll,
  useTransform,
} from "framer-motion";
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  AudioLines,
  Check,
  CheckCircle2,
  Cpu,
  Layers,
  Play,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from "lucide-react";
import { getWorkshopState } from "@/lib/api";
import { formatPkr } from "@/lib/format";
import { LandingBackdrop } from "@/components/landing/LandingBackdrop";
import { AnimatedNumber } from "@/components/motion/AnimatedNumber";
import {
  DataBeamConnector,
  type BeamState,
} from "@/components/motion/DataBeamConnector";
import { MagneticButton } from "@/components/motion/MagneticButton";
import { RevealSection } from "@/components/motion/RevealSection";
import { SpotlightTiltCard } from "@/components/motion/SpotlightTiltCard";
import { TelemetryMarquee } from "@/components/motion/TelemetryMarquee";

type TriggerId = "voice" | "photo" | "batch";
type ApprovalPhase = "idle" | "paused" | "approving" | "approved";

const WAVEFORM_HEIGHTS = [36, 72, 52, 92, 64, 100, 44, 82, 58, 94, 48, 70, 38, 60];
const EQ_BARS = [0.42, 0.92, 0.62, 1, 0.55];

const formatMeters = (v: number) => `${v.toFixed(2)}m`;
const formatInt = (v: number) => `${Math.round(v)}`;
const formatSignedPkr = (v: number) => `+${formatPkr(v)}`;

export function InteractiveHero() {
  const prefersReducedMotion = useReducedMotion();

  const stageSectionRef = useRef<HTMLElement | null>(null);
  const stageCardRef = useRef<HTMLDivElement | null>(null);
  const stageInView = useInView(stageCardRef, { amount: 0.25, once: true });

  const { scrollYProgress: stageScroll } = useScroll({
    target: stageSectionRef,
    offset: ["start end", "end start"],
  });
  const stageY = useTransform(stageScroll, [0, 0.5, 1], [18, 0, -18]);
  const stageScale = useTransform(stageScroll, [0, 0.45, 1], [0.985, 1, 0.99]);

  const [lastTrigger, setLastTrigger] = useState<TriggerId | null>(null);
  const [triggerNonce, setTriggerNonce] = useState(0);
  const [crisisActive, setCrisisActive] = useState(false);
  const [approvalPhase, setApprovalPhase] = useState<ApprovalPhase>("idle");
  const [batchLogged, setBatchLogged] = useState(false);
  const [voicePlaying, setVoicePlaying] = useState(false);
  const [voiceHovered, setVoiceHovered] = useState(false);
  const [liveOrderCount, setLiveOrderCount] = useState<number | null>(null);
  const [autoDemoMode, setAutoDemoMode] = useState(true);
  const [autoPulseApprove, setAutoPulseApprove] = useState(false);

  const timersRef = useRef<number[]>([]);
  const userInteractedRef = useRef(false);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  const cancelAutoPlay = useCallback(() => {
    if (userInteractedRef.current) return;
    userInteractedRef.current = true;
    setAutoDemoMode(false);
    setAutoPulseApprove(false);
    clearTimers();
  }, [clearTimers]);

  const fireTrigger = useCallback(
    (id: TriggerId, isAuto = false) => {
      if (!isAuto) {
        userInteractedRef.current = true;
        setAutoDemoMode(false);
        setAutoPulseApprove(false);
      }
      clearTimers();
      setLastTrigger(id);
      setTriggerNonce((n) => n + 1);

      if (id === "voice") {
        setVoicePlaying(true);
        const stopVoice = window.setTimeout(() => setVoicePlaying(false), 1800);
        timersRef.current.push(stopVoice);
        setCrisisActive(true);
        setApprovalPhase("paused");
        if (isAuto) {
          const pulseTimer = window.setTimeout(() => {
            if (!userInteractedRef.current) {
              setAutoPulseApprove(true);
            }
          }, 900);
          timersRef.current.push(pulseTimer);
        }
        return;
      }

      if (id === "photo") {
        setVoicePlaying(false);
        setCrisisActive(true);
        setApprovalPhase("paused");
        return;
      }

      setVoicePlaying(false);
      setBatchLogged(true);
    },
    [clearTimers],
  );

  // Fetch optional live backend order count silently
  useEffect(() => {
    let active = true;
    getWorkshopState()
      .then((snapshot) => {
        if (active && Array.isArray(snapshot.orders)) {
          setLiveOrderCount(snapshot.orders.length);
        }
      })
      .catch(() => {
        // Offline / static preview: silently stay in instant local sandbox mode.
      });

    return () => {
      active = false;
      clearTimers();
    };
  }, [clearTimers]);

  // Auto-choreographed ambient loop when sandbox enters viewport (unless user interacted)
  useEffect(() => {
    if (!stageInView || prefersReducedMotion || !autoDemoMode) return;
    if (userInteractedRef.current) return;

    const startTimer = window.setTimeout(() => {
      if (!userInteractedRef.current) {
        fireTrigger("voice", true);
      }
    }, 1800);
    timersRef.current.push(startTimer);

    return () => {
      window.clearTimeout(startTimer);
    };
  }, [stageInView, prefersReducedMotion, autoDemoMode, fireTrigger]);

  const handleApproveRescue = () => {
    cancelAutoPlay();
    if (approvalPhase !== "paused") return;
    setApprovalPhase("approving");
    const delay = prefersReducedMotion ? 120 : 850;
    const doneTimer = window.setTimeout(() => {
      setApprovalPhase("approved");
      setTriggerNonce((n) => n + 1);
    }, delay);
    timersRef.current.push(doneTimer);
  };

  const handleReplay = () => {
    userInteractedRef.current = true;
    setAutoDemoMode(false);
    setAutoPulseApprove(false);
    clearTimers();
    setLastTrigger(null);
    setCrisisActive(false);
    setApprovalPhase("idle");
    setBatchLogged(false);
    setVoicePlaying(false);
  };

  const handleToggleAutoDemo = () => {
    clearTimers();
    if (autoDemoMode) {
      userInteractedRef.current = true;
      setAutoDemoMode(false);
      setAutoPulseApprove(false);
      return;
    }
    // Restart fresh auto-demo preview
    userInteractedRef.current = false;
    setLastTrigger(null);
    setCrisisActive(false);
    setApprovalPhase("idle");
    setBatchLogged(false);
    setVoicePlaying(false);
    setAutoPulseApprove(false);
    setAutoDemoMode(true);
    const t = window.setTimeout(() => {
      if (!userInteractedRef.current) {
        fireTrigger("voice", true);
      }
    }, 600);
    timersRef.current.push(t);
  };

  const isDelayed = crisisActive && approvalPhase !== "approved";
  const isRescued = crisisActive && approvalPhase === "approved";
  const pkrProtected = isRescued ? 12500 + 43320 : 12500;
  const pkrAtRisk = isDelayed ? 45000 : 0;
  const fabricMeters = crisisActive ? 14.75 : 26;
  const fabricPercent = Math.round((fabricMeters / 40) * 100);
  const hoodiePieces = batchLogged ? 150 : 110;
  const hoodiePercent = Math.round((hoodiePieces / 160) * 100);

  const beamState: BeamState = isDelayed
    ? "alert"
    : isRescued
      ? "approved"
      : lastTrigger === "batch"
        ? "batch"
        : "idle";

  const showVoiceEq = (voicePlaying || voiceHovered || lastTrigger === "voice") && !prefersReducedMotion;

  return (
    <>
      {/* SECTION 1: Full-Page Editorial Hero */}
      <section className="relative flex min-h-[calc(100dvh-4.5rem)] flex-col justify-center overflow-x-clip border-b border-[#E2DFD7] bg-[#F7F6F2]/80 py-20 sm:py-28">
        <LandingBackdrop variant="hero" />
        <div className="relative z-10 mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <motion.h1
              initial={prefersReducedMotion ? false : { opacity: 0, y: 18, filter: "blur(4px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              transition={{ duration: 0.58, ease: [0.22, 1, 0.36, 1] }}
              className="text-[38px] leading-[1.08] font-extrabold tracking-tight text-[#111827] sm:text-5xl lg:text-[60px]"
            >
              Floor sends WhatsApp.{" "}
              <span className="text-[#065F46]">Owner stays in control.</span>
            </motion.h1>

            <motion.p
              initial={prefersReducedMotion ? false : { opacity: 0, y: 14, filter: "blur(3px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              transition={{ duration: 0.54, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
              className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-[#374151] sm:text-xl"
            >
              Turn Urdu voice notes and photos into live factory updates and
              1-tap approvals.
            </motion.p>

            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.16, ease: [0.22, 1, 0.36, 1] }}
              className="mt-9 flex flex-col items-stretch justify-center gap-3.5 sm:flex-row sm:items-center"
            >
              <MagneticButton
                href="/owner?tour=start"
                className="min-h-13 w-full items-center justify-center rounded-xl bg-[#065F46] px-7 text-base font-semibold text-white shadow-sm transition-colors hover:bg-[#047857] sm:w-auto"
              >
                <span>Launch Real Workshop</span>
                <ArrowRight className="kp-mag-arrow h-5 w-5" />
              </MagneticButton>

              <motion.div
                whileHover={prefersReducedMotion ? undefined : { y: -2 }}
                whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                className="flex"
              >
                <Link
                  href="/floor"
                  className="inline-flex min-h-13 w-full items-center justify-center gap-2 rounded-xl border border-[#CFCBC0] bg-white px-7 text-base font-semibold text-[#111827] shadow-xs transition-colors hover:border-[#065F46] hover:bg-[#ECFDF5]/40 sm:w-auto"
                >
                  <Smartphone className="h-5 w-5 text-[#065F46]" />
                  <span>Open Floor Phone</span>
                </Link>
              </motion.div>
            </motion.div>

            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.5, delay: 0.28 }}
              className="mt-14 flex justify-center"
            >
              <a
                href="#try-it"
                className="group inline-flex min-h-12 items-center gap-2 rounded-full border border-[#E2DFD7] bg-white/90 px-5 text-sm font-semibold text-[#374151] shadow-xs backdrop-blur-xs transition-all hover:-translate-y-0.5 hover:border-[#065F46] hover:text-[#065F46] hover:shadow-sm"
              >
                <span>Try Interactive Sandbox</span>
                <motion.span
                  animate={prefersReducedMotion ? undefined : { y: [0, 3, 0] }}
                  transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
                  className="inline-flex"
                >
                  <ArrowDown className="h-4 w-4 text-[#065F46]" />
                </motion.span>
              </a>
            </motion.div>
          </div>
        </div>
      </section>

      {/* LIVE FACTORY HEARTBEAT RIBBON */}
      <TelemetryMarquee />

      {/* SECTION 2: Dedicated Full-Page Interactive Workshop Sandbox */}
      <section
        id="try-it"
        ref={stageSectionRef}
        className="relative scroll-mt-18 flex min-h-[100dvh] flex-col justify-center overflow-x-clip border-b border-[#E2DFD7] bg-white/90 py-24 sm:py-32 lg:py-36"
      >
        <LandingBackdrop variant="sandbox" />
        <div className="relative z-10 mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <RevealSection className="mx-auto max-w-2xl text-center">
            <h2 className="text-[30px] leading-tight font-extrabold tracking-tight text-[#111827] sm:text-4xl">
              Try the live workshop sandbox.
            </h2>
            <p className="mt-3 text-base text-[#374151] sm:text-lg">
              Tap a floor message on the left and watch the Owner Board react.
            </p>
          </RevealSection>

          {/* Centerpiece Split-Screen Interactive Stage with Scroll-Linked Depth */}
          <motion.div
            ref={stageCardRef}
            style={
              prefersReducedMotion
                ? undefined
                : { y: stageY, scale: stageScale }
            }
            className="mt-10 rounded-3xl border border-[#E2DFD7] bg-[#F7F6F2] p-3 shadow-lg shadow-[#111827]/[0.05] sm:p-5"
          >
            {/* Stage Top Bar */}
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5 px-1 sm:mb-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#374151]">
                <span className="relative flex h-2.5 w-2.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#065F46] opacity-55" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#065F46]" />
                </span>
                <span>Interactive Workshop Sandbox</span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleToggleAutoDemo}
                  className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold transition-colors cursor-pointer ${
                    autoDemoMode
                      ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]"
                      : "border-[#E2DFD7] bg-white text-[#4B5563] hover:border-[#065F46] hover:text-[#065F46]"
                  }`}
                >
                  {autoDemoMode ? (
                    <Sparkles className="h-3.5 w-3.5" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                  <span>Auto-demo</span>
                </button>

                <button
                  type="button"
                  onClick={handleReplay}
                  disabled={!lastTrigger}
                  aria-label="Replay interactive demo"
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#E2DFD7] bg-white px-3.5 text-sm font-semibold text-[#374151] transition-colors hover:border-[#065F46] hover:text-[#065F46] disabled:opacity-45 cursor-pointer disabled:cursor-default"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>Replay</span>
                </button>
              </div>
            </div>

            {/* Connected Two-Panel Stage with Animated DataBeamConnector */}
            <div className="grid grid-cols-1 items-stretch gap-2 lg:grid-cols-[minmax(0,5fr)_76px_minmax(0,7fr)] lg:gap-0">
              {/* LEFT PANEL: Tappable Floor Phone (WhatsApp Frame) */}
              <SpotlightTiltCard
                tiltDisabled
                liftY={0}
                className="flex min-w-0 flex-col rounded-2xl border border-[#E2DFD7] bg-[#F7F6F2]"
              >
                {/* WhatsApp-style Phone Header */}
                <div className="flex items-center justify-between gap-2 bg-[#065F46] px-4 py-3 text-white">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-sm font-bold text-white">
                      AF
                    </span>
                    <div>
                      <p className="text-base leading-tight font-bold">
                        Floor Phone
                      </p>
                      <p className="text-sm text-[#A7F3D0]">Al-Faisal Floor</p>
                    </div>
                  </div>
                  <span className="rounded-full bg-white/15 px-3 py-1 font-mono text-sm font-semibold text-[#ECFDF5]">
                    WhatsApp
                  </span>
                </div>

                {/* Prompt Cue + 3 Trigger Chips */}
                <div className="flex flex-1 flex-col justify-between gap-4 p-4">
                  <div>
                    <p className="text-sm font-semibold text-[#065F46]">
                      Tap a floor message to watch the Owner Board react live ↓
                    </p>

                    <div className="mt-3 flex flex-col gap-2.5">
                      {/* Trigger 1: Voice Note with Multi-Bar Bouncing Equalizer */}
                      <motion.button
                        type="button"
                        whileHover={prefersReducedMotion ? undefined : { y: -2 }}
                        whileTap={prefersReducedMotion ? undefined : { scale: 0.985 }}
                        onPointerEnter={() => {
                          cancelAutoPlay();
                          setVoiceHovered(true);
                        }}
                        onPointerLeave={() => setVoiceHovered(false)}
                        onClick={() => fireTrigger("voice")}
                        className={`flex min-h-14 w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-all cursor-pointer ${
                          lastTrigger === "voice"
                            ? "border-[#065F46] bg-[#ECFDF5] shadow-xs ring-2 ring-[#065F46]/15"
                            : "border-[#E2DFD7] bg-white hover:border-[#065F46] hover:shadow-xs"
                        }`}
                      >
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#065F46]">
                          {showVoiceEq ? (
                            <span
                              aria-hidden="true"
                              className="flex h-5 items-end gap-[2.5px]"
                            >
                              {EQ_BARS.map((peak, idx) => (
                                <motion.span
                                  key={idx}
                                  className="w-[3px] origin-bottom rounded-full bg-[#065F46]"
                                  style={{ height: "100%" }}
                                  animate={{
                                    scaleY: [
                                      Math.max(0.25, peak * 0.35),
                                      peak,
                                      Math.max(0.28, peak * 0.45),
                                    ],
                                  }}
                                  transition={{
                                    duration: 0.55 + idx * 0.06,
                                    repeat: Infinity,
                                    repeatType: "mirror",
                                    ease: "easeInOut",
                                    delay: idx * 0.07,
                                  }}
                                />
                              ))}
                            </span>
                          ) : (
                            <AudioLines className="h-5 w-5" />
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-base leading-snug font-bold text-[#111827]">
                            Machine jam + 15 oil stains
                          </span>
                          <span className="block text-sm text-[#4B5563]">
                            Urdu Voice Note · 0:09
                          </span>
                        </span>
                      </motion.button>

                      {/* Trigger 2: Defect Photo */}
                      <motion.button
                        type="button"
                        whileHover={prefersReducedMotion ? undefined : { y: -2 }}
                        whileTap={prefersReducedMotion ? undefined : { scale: 0.985 }}
                        onPointerEnter={cancelAutoPlay}
                        onClick={() => fireTrigger("photo")}
                        className={`flex min-h-14 w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-all cursor-pointer ${
                          lastTrigger === "photo"
                            ? "border-[#065F46] bg-[#ECFDF5] shadow-xs ring-2 ring-[#065F46]/15"
                            : "border-[#E2DFD7] bg-white hover:border-[#065F46] hover:shadow-xs"
                        }`}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src="/demo/oil_stain_polo.png"
                          alt="Oil-stained polo thumbnail"
                          className="h-10 w-10 shrink-0 rounded-xl border border-[#E2DFD7] object-cover"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block text-base leading-snug font-bold text-[#111827]">
                            Send stained polo photo
                          </span>
                          <span className="block text-sm text-[#4B5563]">
                            Defect Photo · ORD-402
                          </span>
                        </span>
                      </motion.button>

                      {/* Trigger 3: Batch Done */}
                      <motion.button
                        type="button"
                        whileHover={prefersReducedMotion ? undefined : { y: -2 }}
                        whileTap={prefersReducedMotion ? undefined : { scale: 0.985 }}
                        onPointerEnter={cancelAutoPlay}
                        onClick={() => fireTrigger("batch")}
                        className={`flex min-h-14 w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-all cursor-pointer ${
                          lastTrigger === "batch"
                            ? "border-[#065F46] bg-[#ECFDF5] shadow-xs ring-2 ring-[#065F46]/15"
                            : "border-[#E2DFD7] bg-white hover:border-[#065F46] hover:shadow-xs"
                        }`}
                      >
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#065F46]">
                          <CheckCircle2 className="h-5 w-5" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-base leading-snug font-bold text-[#111827]">
                            Bilal finished 40 hoodies
                          </span>
                          <span className="block text-sm text-[#4B5563]">
                            Batch Done · ORD-401
                          </span>
                        </span>
                      </motion.button>
                    </div>
                  </div>

                  {/* Outgoing WhatsApp Sent Bubble */}
                  <div className="min-h-[128px] rounded-2xl border border-[#E2DFD7] bg-white p-3.5">
                    <AnimatePresence mode="wait">
                      {!lastTrigger ? (
                        <motion.div
                          key="idle-chat"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          className="flex h-full min-h-[100px] items-center justify-center text-center text-sm font-medium text-[#4B5563]"
                        >
                          Sent message appears here →
                        </motion.div>
                      ) : (
                        <motion.div
                          key={`${lastTrigger}-${triggerNonce}`}
                          initial={{ opacity: 0, y: 10, scale: 0.98 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                          className="space-y-2.5"
                        >
                          <div className="rounded-2xl rounded-tr-sm border border-[#A7F3D0] bg-[#ECFDF5] p-3">
                            {lastTrigger === "voice" && (
                              <div className="space-y-2">
                                <div className="flex items-center gap-2">
                                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#065F46] text-white">
                                    <AudioLines className="h-4 w-4" />
                                  </span>
                                  <div className="flex h-7 flex-1 items-center gap-1">
                                    {WAVEFORM_HEIGHTS.map((height, idx) => (
                                      <motion.span
                                        key={idx}
                                        className="h-full w-1 flex-1 origin-center rounded-full bg-[#065F46]"
                                        animate={
                                          voicePlaying && !prefersReducedMotion
                                            ? {
                                                scaleY: [
                                                  Math.max(0.24, (height / 100) * 0.4),
                                                  height / 100,
                                                  Math.max(0.28, (height / 100) * 0.45),
                                                ],
                                              }
                                            : { scaleY: (height / 100) * 0.65 }
                                        }
                                        transition={
                                          voicePlaying && !prefersReducedMotion
                                            ? {
                                                duration: 0.48,
                                                repeat: Infinity,
                                                delay: idx * 0.035,
                                              }
                                            : { duration: 0.2 }
                                        }
                                      />
                                    ))}
                                  </div>
                                  <span className="font-mono text-sm font-semibold text-[#065F46] tabular-nums">
                                    0:09
                                  </span>
                                </div>
                                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#A7F3D0]">
                                  <motion.div
                                    className="h-full rounded-full bg-[#065F46]"
                                    initial={{ width: "0%" }}
                                    animate={{ width: "100%" }}
                                    transition={{
                                      duration: prefersReducedMotion ? 0.05 : 1.7,
                                      ease: "linear",
                                    }}
                                  />
                                </div>
                                <div className="flex items-center gap-2.5 pt-0.5">
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src="/demo/oil_stain_polo.png"
                                    alt="Stained navy polo"
                                    className="h-12 w-12 shrink-0 rounded-lg border border-[#A7F3D0] object-cover"
                                  />
                                  <p className="text-sm font-medium text-[#111827]">
                                    &ldquo;Machine jam, 15 polo pe oil stain.&rdquo;
                                  </p>
                                </div>
                              </div>
                            )}

                            {lastTrigger === "photo" && (
                              <div className="flex items-center gap-3">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src="/demo/oil_stain_polo.png"
                                  alt="Oil-stained polo defect photo"
                                  className="h-16 w-16 shrink-0 rounded-xl border border-[#A7F3D0] object-cover"
                                />
                                <div className="min-w-0">
                                  <p className="text-base font-bold text-[#111827]">
                                    15 stained polos
                                  </p>
                                  <p className="text-sm text-[#374151]">
                                    ORD-402 · Scrap detected
                                  </p>
                                </div>
                              </div>
                            )}

                            {lastTrigger === "batch" && (
                              <div className="flex items-center gap-2.5">
                                <Check className="h-5 w-5 shrink-0 text-[#065F46]" />
                                <p className="text-base font-semibold text-[#111827]">
                                  &ldquo;Bilal ne 40 hoodies complete kar li.&rdquo;
                                </p>
                              </div>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E2DFD7] bg-[#F7F6F2] px-3 py-1 font-mono text-sm font-semibold text-[#374151]">
                              <Cpu className="h-3.5 w-3.5 text-[#065F46]" />
                              {lastTrigger === "batch"
                                ? "Bedrock Nova · Piece Ledger"
                                : "Bedrock Vision · Voxtral Audio"}
                            </span>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </div>
              </SpotlightTiltCard>

              {/* LIVE ANIMATED SVG SIGNAL BEAM CONNECTOR */}
              <DataBeamConnector state={beamState} pulseNonce={triggerNonce} />

              {/* RIGHT PANEL: Synchronized Owner Board */}
              <SpotlightTiltCard
                tiltDisabled
                liftY={0}
                className="flex min-w-0 flex-col rounded-2xl border border-[#E2DFD7] bg-white p-4 sm:p-5"
              >
                <div className="flex h-full flex-col justify-between gap-4">
                  {/* Board Header + Live Rolling PKR Strip */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2DFD7] pb-3.5">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="h-5 w-5 text-[#065F46]" />
                      <h3 className="text-lg font-bold tracking-tight text-[#111827]">
                        Owner Board
                      </h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <div className="flex items-center gap-2 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-1.5">
                        <span className="text-sm font-medium text-[#065F46]">
                          Protected
                        </span>
                        <AnimatedNumber
                          value={pkrProtected}
                          format={formatPkr}
                          className="text-base font-extrabold text-[#065F46]"
                        />
                      </div>

                      <div
                        className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 transition-colors duration-300 ${
                          pkrAtRisk > 0
                            ? "border-[#FECDD3] bg-[#FFF1F2]"
                            : "border-[#E2DFD7] bg-[#F7F6F2]"
                        }`}
                      >
                        <span
                          className={`text-sm font-medium ${
                            pkrAtRisk > 0 ? "text-[#BE123C]" : "text-[#4B5563]"
                          }`}
                        >
                          At Risk
                        </span>
                        <AnimatedNumber
                          value={pkrAtRisk}
                          format={formatPkr}
                          className={`text-base font-extrabold ${
                            pkrAtRisk > 0 ? "text-[#BE123C]" : "text-[#111827]"
                          }`}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Two Mini Order Cards */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {/* ORD-402 Polo Shirts */}
                    <motion.div
                      layout
                      className={`rounded-2xl border p-4 transition-colors duration-300 ${
                        isDelayed
                          ? "border-[#FECDD3] bg-[#FFF1F2]"
                          : isRescued
                            ? "border-[#A7F3D0] bg-[#ECFDF5]/60"
                            : "border-[#E2DFD7] bg-[#F7F6F2]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-sm font-bold text-[#111827]">
                          ORD-402
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-bold transition-colors ${
                            isDelayed
                              ? "bg-[#BE123C] text-white"
                              : "bg-[#ECFDF5] text-[#065F46] ring-1 ring-[#A7F3D0]"
                          }`}
                        >
                          {isDelayed ? (
                            <>
                              <AlertTriangle className="h-3.5 w-3.5" />
                              <span>Delayed</span>
                            </>
                          ) : (
                            <span>On Track</span>
                          )}
                        </span>
                      </div>

                      <p className="mt-2 text-base font-bold text-[#111827]">
                        Polo Shirts
                      </p>

                      {isDelayed ? (
                        <p className="mt-1 font-mono text-sm font-bold text-[#BE123C]">
                          Delayed ·{" "}
                          <AnimatedNumber value={45000} format={formatPkr} /> Fine
                          Risk
                        </p>
                      ) : isRescued ? (
                        <p className="mt-1 font-mono text-sm font-bold text-[#065F46]">
                          Rescued ·{" "}
                          <AnimatedNumber
                            value={43320}
                            format={formatSignedPkr}
                          />{" "}
                          Saved
                        </p>
                      ) : (
                        <p className="mt-1 font-mono text-sm text-[#4B5563] tabular-nums">
                          <AnimatedNumber value={145} format={formatInt} /> / 200
                          pcs · Cutoff 5 PM
                        </p>
                      )}
                    </motion.div>

                    {/* ORD-401 Hoodies */}
                    <motion.div
                      layout
                      className={`rounded-2xl border p-4 transition-colors duration-300 ${
                        batchLogged
                          ? "border-[#A7F3D0] bg-[#ECFDF5]/55"
                          : "border-[#E2DFD7] bg-[#F7F6F2]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-sm font-bold text-[#111827]">
                          ORD-401
                        </span>
                        <span className="font-mono text-sm font-bold text-[#065F46] tabular-nums">
                          <AnimatedNumber value={hoodiePieces} format={formatInt} />
                          /160 pcs
                        </span>
                      </div>

                      <p className="mt-2 text-base font-bold text-[#111827]">
                        Hoodies
                      </p>

                      <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-white ring-1 ring-[#E2DFD7]">
                        <motion.div
                          className="h-full rounded-full bg-[#065F46]"
                          initial={false}
                          animate={{ width: `${hoodiePercent}%` }}
                          transition={{ type: "spring", stiffness: 180, damping: 24 }}
                        />
                      </div>

                      <AnimatePresence>
                        {batchLogged && (
                          <motion.div
                            initial={{ opacity: 0, y: 6, scale: 0.94 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ type: "spring", stiffness: 360, damping: 24 }}
                            className="mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 font-mono text-sm font-bold text-[#065F46]"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>
                              Bilal Wage{" "}
                              <AnimatedNumber
                                value={7200}
                                format={formatSignedPkr}
                              />
                            </span>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </motion.div>
                  </div>

                  {/* MAT-01 Fabric Live Gauge */}
                  <div className="rounded-2xl border border-[#E2DFD7] bg-[#F7F6F2] p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#111827]">
                        <Layers className="h-4 w-4 text-[#065F46]" />
                        <span>MAT-01 Navy Fabric</span>
                      </span>

                      <div className="flex items-center gap-2">
                        <AnimatePresence>
                          {crisisActive && (
                            <motion.span
                              initial={{ opacity: 0, scale: 0.9 }}
                              animate={{ opacity: 1, scale: 1 }}
                              exit={{ opacity: 0, scale: 0.9 }}
                              className="rounded-full border border-[#FDE68A] bg-[#FEF3C7] px-2.5 py-0.5 text-sm font-bold text-[#B45309]"
                            >
                              Restock PO Ready
                            </motion.span>
                          )}
                        </AnimatePresence>
                        <span
                          className={`font-mono text-sm font-bold tabular-nums ${
                            crisisActive ? "text-[#B45309]" : "text-[#065F46]"
                          }`}
                        >
                          <AnimatedNumber
                            value={fabricMeters}
                            format={formatMeters}
                          />{" "}
                          / 40m
                        </span>
                      </div>
                    </div>

                    <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-white ring-1 ring-[#E2DFD7]">
                      <motion.div
                        className={`h-full rounded-full transition-colors duration-300 ${
                          crisisActive ? "bg-[#B45309]" : "bg-[#065F46]"
                        }`}
                        initial={false}
                        animate={{ width: `${fabricPercent}%` }}
                        transition={{ type: "spring", stiffness: 160, damping: 24 }}
                      />
                    </div>
                  </div>

                  {/* 1-Tap HITL Approval Slide-in Slot */}
                  <div className="min-h-[124px]">
                    <AnimatePresence mode="wait">
                      {approvalPhase === "idle" && (
                        <motion.div
                          key="approval-idle"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          className="flex min-h-[124px] items-center justify-between gap-3 rounded-2xl border border-dashed border-[#CFCBC0] bg-[#F7F6F2]/70 px-4 py-3"
                        >
                          <span className="text-base font-medium text-[#4B5563]">
                            Waiting for a floor alert to trigger 1-tap approval.
                          </span>
                          <span className="shrink-0 rounded-full border border-[#E2DFD7] bg-white px-3 py-1 font-mono text-sm font-semibold text-[#374151]">
                            Step Functions
                          </span>
                        </motion.div>
                      )}

                      {(approvalPhase === "paused" ||
                        approvalPhase === "approving") && (
                        <motion.div
                          key="approval-paused"
                          initial={{ opacity: 0, y: 12, scale: 0.98 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: -8 }}
                          transition={{ type: "spring", stiffness: 320, damping: 26 }}
                          className="rounded-2xl border border-[#FDE68A] bg-[#FEF3C7]/75 p-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-sm font-bold text-[#B45309]">
                              1-Tap Owner Approval
                            </span>
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FDE68A] bg-white px-3 py-0.5 font-mono text-sm font-bold text-[#B45309]">
                              <Cpu className="h-3.5 w-3.5" />
                              <span>
                                {approvalPhase === "approving"
                                  ? "Step Functions: Resuming…"
                                  : "Step Functions: Paused"}
                              </span>
                            </span>
                          </div>

                          <p className="mt-2 text-base font-bold text-[#111827]">
                            Move Sajid (4h OT · PKR 1,680) → Save PKR 43,320
                          </p>

                          <div className="relative mt-3">
                            {autoPulseApprove &&
                              approvalPhase === "paused" &&
                              !prefersReducedMotion && (
                                <motion.span
                                  aria-hidden="true"
                                  className="pointer-events-none absolute -inset-1 rounded-2xl border-2 border-[#065F46]/45"
                                  animate={{
                                    scale: [1, 1.025, 1],
                                    opacity: [0.85, 0.2, 0.85],
                                  }}
                                  transition={{
                                    duration: 1.8,
                                    repeat: Infinity,
                                    ease: "easeInOut",
                                  }}
                                />
                              )}
                            <motion.button
                              type="button"
                              whileTap={
                                prefersReducedMotion ? undefined : { scale: 0.98 }
                              }
                              onPointerEnter={cancelAutoPlay}
                              onClick={handleApproveRescue}
                              disabled={approvalPhase === "approving"}
                              className="relative inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#065F46] px-5 text-base font-semibold text-white shadow-xs transition-colors hover:bg-[#047857] disabled:opacity-80 cursor-pointer"
                            >
                              <ShieldCheck className="h-5 w-5" />
                              <span>
                                {approvalPhase === "approving"
                                  ? "Approving in AWS Step Functions…"
                                  : "Approve Rescue (AWS HITL)"}
                              </span>
                            </motion.button>
                          </div>
                        </motion.div>
                      )}

                      {approvalPhase === "approved" && (
                        <motion.div
                          key="approval-done"
                          initial={{ opacity: 0, scale: 0.96 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={{ opacity: 0 }}
                          transition={{ type: "spring", stiffness: 320, damping: 24 }}
                          className="flex min-h-[124px] flex-col justify-center gap-2 rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5] p-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-2 text-base font-bold text-[#065F46]">
                              <CheckCircle2 className="h-5 w-5" />
                              <span>Rescue Approved · ORD-402 On Track</span>
                            </span>
                            <span className="rounded-full border border-[#A7F3D0] bg-white px-3 py-0.5 font-mono text-sm font-bold text-[#065F46]">
                              Step Functions: Approved
                            </span>
                          </div>

                          <p className="font-mono text-base font-extrabold text-[#065F46] tabular-nums">
                            +PKR 43,320 protected · Sajid notified on WhatsApp
                          </p>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </div>
              </SpotlightTiltCard>
            </div>
          </motion.div>

          {/* Subtle Live API Status Pill */}
          <div className="mt-5 flex justify-center">
            <div className="inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-[#E2DFD7] bg-white px-4 py-1.5 text-sm font-medium text-[#374151] shadow-2xs">
              <span className="relative flex h-2 w-2">
                <span
                  className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-60 ${
                    liveOrderCount !== null ? "bg-[#065F46]" : "bg-[#B45309]"
                  }`}
                />
                <span
                  className={`relative inline-flex h-2 w-2 rounded-full ${
                    liveOrderCount !== null ? "bg-[#065F46]" : "bg-[#B45309]"
                  }`}
                />
              </span>
              {liveOrderCount !== null ? (
                <>
                  <span>
                    Live Workshop Online ·{" "}
                    <strong className="font-mono text-[#111827] tabular-nums">
                      {liveOrderCount}
                    </strong>{" "}
                    active orders
                  </span>
                  <span className="font-mono text-sm text-[#4B5563]">
                    GET /api/state
                  </span>
                </>
              ) : (
                <span>Instant Local Sandbox · Synthetic Workshop Data</span>
              )}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
