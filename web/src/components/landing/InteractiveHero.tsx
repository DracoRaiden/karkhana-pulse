"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  AudioLines,
  Check,
  CheckCircle2,
  Cpu,
  Layers,
  RotateCcw,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { getWorkshopState } from "@/lib/api";
import { formatPkr } from "@/lib/format";
import { LandingBackdrop } from "@/components/landing/LandingBackdrop";

type TriggerId = "voice" | "photo" | "batch";
type ApprovalPhase = "idle" | "paused" | "approving" | "approved";

const WAVEFORM_HEIGHTS = [36, 72, 52, 92, 64, 100, 44, 82, 58, 94, 48, 70, 38, 60];

function AnimatedPkr({ value, className }: { value: number; className?: string }) {
  const prefersReducedMotion = useReducedMotion();
  const [display, setDisplay] = useState(value);
  const previousRef = useRef(value);

  useEffect(() => {
    const start = previousRef.current;
    const end = value;
    previousRef.current = value;

    if (prefersReducedMotion || start === end) {
      setDisplay(end);
      return;
    }

    const duration = 680;
    const startTime = performance.now();
    let frameId = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(start + (end - start) * eased));
      if (t < 1) {
        frameId = requestAnimationFrame(tick);
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [value, prefersReducedMotion]);

  return (
    <span className={`font-mono tabular-nums ${className ?? ""}`}>
      {formatPkr(display)}
    </span>
  );
}

export function InteractiveHero() {
  const prefersReducedMotion = useReducedMotion();

  const [lastTrigger, setLastTrigger] = useState<TriggerId | null>(null);
  const [triggerNonce, setTriggerNonce] = useState(0);
  const [crisisActive, setCrisisActive] = useState(false);
  const [approvalPhase, setApprovalPhase] = useState<ApprovalPhase>("idle");
  const [batchLogged, setBatchLogged] = useState(false);
  const [voicePlaying, setVoicePlaying] = useState(false);
  const [liveOrderCount, setLiveOrderCount] = useState<number | null>(null);

  const timersRef = useRef<number[]>([]);

  const clearTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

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
  }, []);

  const handleTrigger = (id: TriggerId) => {
    clearTimers();
    setLastTrigger(id);
    setTriggerNonce((n) => n + 1);

    if (id === "voice") {
      setVoicePlaying(true);
      const stopVoice = window.setTimeout(() => setVoicePlaying(false), 1600);
      timersRef.current.push(stopVoice);
      setCrisisActive(true);
      setApprovalPhase("paused");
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
  };

  const handleApproveRescue = () => {
    if (approvalPhase !== "paused") return;
    setApprovalPhase("approving");
    const delay = prefersReducedMotion ? 120 : 950;
    const doneTimer = window.setTimeout(() => {
      setApprovalPhase("approved");
    }, delay);
    timersRef.current.push(doneTimer);
  };

  const handleReplay = () => {
    clearTimers();
    setLastTrigger(null);
    setCrisisActive(false);
    setApprovalPhase("idle");
    setBatchLogged(false);
    setVoicePlaying(false);
  };

  const isDelayed = crisisActive && approvalPhase !== "approved";
  const isRescued = crisisActive && approvalPhase === "approved";
  const pkrProtected = isRescued ? 12500 + 43320 : 12500;
  const pkrAtRisk = isDelayed ? 45000 : 0;
  const fabricMeters = crisisActive ? 14.75 : 26;
  const fabricPercent = Math.round((fabricMeters / 40) * 100);
  const hoodiePieces = batchLogged ? 150 : 110;
  const hoodiePercent = Math.round((hoodiePieces / 160) * 100);

  return (
    <>
      {/* SECTION 1: Full-Page Editorial Hero */}
      <section className="relative flex min-h-[calc(100dvh-4.5rem)] flex-col justify-center overflow-hidden border-b border-[#E2DFD7] bg-[#F7F6F2] py-20 sm:py-28">
        <LandingBackdrop variant="hero" />
        <div className="relative z-10 mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <h1 className="text-[38px] leading-[1.08] font-extrabold tracking-tight text-[#111827] sm:text-5xl lg:text-[60px]">
              Floor sends WhatsApp.{" "}
              <span className="text-[#065F46]">Owner stays in control.</span>
            </h1>

            <p className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-[#374151] sm:text-xl">
              Turn Urdu voice notes and photos into live factory updates and
              1-tap approvals.
            </p>

            <div className="mt-9 flex flex-col items-stretch justify-center gap-3.5 sm:flex-row sm:items-center">
              <Link
                href="/owner?tour=start"
                className="inline-flex min-h-13 items-center justify-center gap-2 rounded-xl bg-[#065F46] px-7 text-base font-semibold text-white shadow-sm transition-colors hover:bg-[#047857]"
              >
                <span>Launch Real Workshop</span>
                <ArrowRight className="h-5 w-5" />
              </Link>

              <Link
                href="/floor"
                className="inline-flex min-h-13 items-center justify-center gap-2 rounded-xl border border-[#CFCBC0] bg-white px-7 text-base font-semibold text-[#111827] transition-colors hover:border-[#065F46] hover:bg-[#ECFDF5]/40"
              >
                <Smartphone className="h-5 w-5 text-[#065F46]" />
                <span>Open Floor Phone</span>
              </Link>
            </div>

            <div className="mt-14 flex justify-center">
              <a
                href="#try-it"
                className="inline-flex min-h-12 items-center gap-2 rounded-full border border-[#E2DFD7] bg-white/90 px-5 text-sm font-semibold text-[#374151] shadow-xs backdrop-blur-xs transition-colors hover:border-[#065F46] hover:text-[#065F46]"
              >
                <span>Try Interactive Sandbox</span>
                <ArrowDown className="h-4 w-4 text-[#065F46]" />
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 2: Dedicated Full-Page Interactive Workshop Sandbox */}
      <section
        id="try-it"
        className="relative scroll-mt-18 flex min-h-[100dvh] flex-col justify-center overflow-hidden border-b border-[#E2DFD7] bg-white py-24 sm:py-32 lg:py-36"
      >
        <LandingBackdrop variant="sandbox" />
        <div className="relative z-10 mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-[30px] leading-tight font-extrabold tracking-tight text-[#111827] sm:text-4xl">
              Try the live workshop sandbox.
            </h2>
            <p className="mt-3 text-base text-[#374151] sm:text-lg">
              Tap a floor message on the left and watch the Owner Board react.
            </p>
          </div>

          {/* Centerpiece Split-Screen Interactive Stage */}
          <div className="mt-10 rounded-3xl border border-[#E2DFD7] bg-[#F7F6F2] p-3 shadow-lg shadow-[#111827]/[0.05] sm:p-5">
          {/* Stage Top Bar */}
          <div className="mb-3 flex items-center justify-between gap-3 px-1 sm:mb-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#374151]">
              <span className="h-2.5 w-2.5 rounded-full bg-[#065F46]" />
              <span>Interactive Workshop Sandbox</span>
            </div>

            <button
              type="button"
              onClick={handleReplay}
              disabled={!lastTrigger}
              aria-label="Replay interactive demo"
              className="inline-flex min-h-12 items-center gap-1.5 rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] px-3.5 text-sm font-semibold text-[#374151] transition-colors hover:border-[#065F46] hover:text-[#065F46] disabled:opacity-45 cursor-pointer disabled:cursor-default"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Replay</span>
            </button>
          </div>

          {/* Connected Two-Panel Stage */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-5">
            {/* LEFT PANEL: Tappable Floor Phone (WhatsApp Frame) */}
            <div className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-[#E2DFD7] bg-[#F7F6F2] lg:col-span-5">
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
                    {/* Trigger 1: Voice Note */}
                    <motion.button
                      type="button"
                      whileTap={prefersReducedMotion ? undefined : { scale: 0.985 }}
                      onClick={() => handleTrigger("voice")}
                      className={`flex min-h-14 w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-all cursor-pointer ${
                        lastTrigger === "voice"
                          ? "border-[#065F46] bg-[#ECFDF5] ring-2 ring-[#065F46]/15"
                          : "border-[#E2DFD7] bg-white hover:border-[#065F46]"
                      }`}
                    >
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#065F46]">
                        <AudioLines className="h-5 w-5" />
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
                      whileTap={prefersReducedMotion ? undefined : { scale: 0.985 }}
                      onClick={() => handleTrigger("photo")}
                      className={`flex min-h-14 w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-all cursor-pointer ${
                        lastTrigger === "photo"
                          ? "border-[#065F46] bg-[#ECFDF5] ring-2 ring-[#065F46]/15"
                          : "border-[#E2DFD7] bg-white hover:border-[#065F46]"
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
                      whileTap={prefersReducedMotion ? undefined : { scale: 0.985 }}
                      onClick={() => handleTrigger("batch")}
                      className={`flex min-h-14 w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-all cursor-pointer ${
                        lastTrigger === "batch"
                          ? "border-[#065F46] bg-[#ECFDF5] ring-2 ring-[#065F46]/15"
                          : "border-[#E2DFD7] bg-white hover:border-[#065F46]"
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
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.22 }}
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
                                      className="w-1 flex-1 rounded-full bg-[#065F46]"
                                      animate={
                                        voicePlaying && !prefersReducedMotion
                                          ? {
                                              height: [
                                                `${Math.max(24, height * 0.45)}%`,
                                                `${height}%`,
                                                `${Math.max(28, height * 0.5)}%`,
                                              ],
                                            }
                                          : { height: `${height * 0.65}%` }
                                      }
                                      transition={
                                        voicePlaying && !prefersReducedMotion
                                          ? {
                                              duration: 0.48,
                                              repeat: Infinity,
                                              delay: idx * 0.04,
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
                                    duration: prefersReducedMotion ? 0.05 : 1.5,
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
            </div>

            {/* RIGHT PANEL: Synchronized Owner Board */}
            <div className="flex min-w-0 flex-col justify-between gap-4 rounded-2xl border border-[#E2DFD7] bg-white p-4 sm:p-5 lg:col-span-7">
              {/* Board Header + Live PKR Strip */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2DFD7] pb-3.5">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-[#065F46]" />
                  <h2 className="text-lg font-bold tracking-tight text-[#111827]">
                    Owner Board
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="flex items-center gap-2 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-1.5">
                    <span className="text-sm font-medium text-[#065F46]">
                      Protected
                    </span>
                    <AnimatedPkr
                      value={pkrProtected}
                      className="text-base font-extrabold text-[#065F46]"
                    />
                  </div>

                  <div
                    className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 transition-colors ${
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
                    <AnimatedPkr
                      value={pkrAtRisk}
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
                  className={`rounded-2xl border p-4 transition-colors ${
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
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-bold ${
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
                      Delayed · PKR 45,000 Fine Risk
                    </p>
                  ) : isRescued ? (
                    <p className="mt-1 font-mono text-sm font-bold text-[#065F46]">
                      Rescued · +PKR 43,320 Saved
                    </p>
                  ) : (
                    <p className="mt-1 font-mono text-sm text-[#4B5563] tabular-nums">
                      140 / 200 pcs · Cutoff 5 PM
                    </p>
                  )}
                </motion.div>

                {/* ORD-401 Hoodies */}
                <motion.div
                  layout
                  className={`rounded-2xl border p-4 transition-colors ${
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
                      {hoodiePieces}/160 pcs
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
                      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                    />
                  </div>

                  <AnimatePresence>
                    {batchLogged && (
                      <motion.div
                        initial={{ opacity: 0, y: 6, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0 }}
                        className="mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 font-mono text-sm font-bold text-[#065F46]"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Bilal Wage +PKR 7,200</span>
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
                    {crisisActive && (
                      <span className="rounded-full border border-[#FDE68A] bg-[#FEF3C7] px-2.5 py-0.5 text-sm font-bold text-[#B45309]">
                        Restock PO Ready
                      </span>
                    )}
                    <span
                      className={`font-mono text-sm font-bold tabular-nums ${
                        crisisActive ? "text-[#B45309]" : "text-[#065F46]"
                      }`}
                    >
                      {fabricMeters}m / 40m
                    </span>
                  </div>
                </div>

                <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-white ring-1 ring-[#E2DFD7]">
                  <motion.div
                    className={`h-full rounded-full ${
                      crisisActive ? "bg-[#B45309]" : "bg-[#065F46]"
                    }`}
                    initial={false}
                    animate={{ width: `${fabricPercent}%` }}
                    transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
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
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.25 }}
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

                      <button
                        type="button"
                        onClick={handleApproveRescue}
                        disabled={approvalPhase === "approving"}
                        className="mt-3 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#065F46] px-5 text-base font-semibold text-white shadow-xs transition-colors hover:bg-[#047857] disabled:opacity-80 cursor-pointer"
                      >
                        <ShieldCheck className="h-5 w-5" />
                        <span>
                          {approvalPhase === "approving"
                            ? "Approving in AWS Step Functions…"
                            : "Approve Rescue (AWS HITL)"}
                        </span>
                      </button>
                    </motion.div>
                  )}

                  {approvalPhase === "approved" && (
                    <motion.div
                      key="approval-done"
                      initial={{ opacity: 0, scale: 0.97 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.25 }}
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
          </div>
        </div>

        {/* Subtle Live API Status Pill */}
        <div className="mt-5 flex justify-center">
          <div className="inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-[#E2DFD7] bg-white px-4 py-1.5 text-sm font-medium text-[#374151]">
            <span
              className={`h-2 w-2 rounded-full ${
                liveOrderCount !== null ? "bg-[#065F46]" : "bg-[#B45309]"
              }`}
            />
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
