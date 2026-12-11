"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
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
  AudioLines,
  Check,
  CheckCircle2,
  Layers,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Square,
} from "lucide-react";
import { formatPkr } from "@/lib/format";
import { LandingBackdrop } from "@/components/landing/LandingBackdrop";
import { AnimatedNumber } from "@/components/motion/AnimatedNumber";
import {
  DataBeamConnector,
  type BeamState,
} from "@/components/motion/DataBeamConnector";
import { RevealSection } from "@/components/motion/RevealSection";
import { SpotlightTiltCard } from "@/components/motion/SpotlightTiltCard";

type TriggerId = "voice" | "photo" | "batch";
type ApprovalPhase = "idle" | "paused" | "approving" | "approved";

const WAVEFORM_HEIGHTS = [36, 72, 52, 92, 64, 100, 44, 82, 58, 94, 48, 70, 38, 60];
const EQ_BARS = [0.42, 0.92, 0.62, 1, 0.55];

const VOICE_AUDIO_SRC = "/demo/machine-jam-voice.mp4";
const VOICE_SCRIPT =
  "Assalam-o-Alaikum, Master Tariq bol raha hoon. Stitching machine jam ho gayi hai, aur Order 402 ki 15 polo shirts par oil stain lag gaya hai.";

const formatMeters = (v: number) => `${v.toFixed(2)}m`;
const formatInt = (v: number) => `${Math.round(v)}`;
const formatSignedPkr = (v: number) => `+${formatPkr(v)}`;
const formatClock = (seconds: number) => {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
};

export function InteractiveSandboxSection() {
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
  const [audioCurrentTime, setAudioCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [autoDemoMode, setAutoDemoMode] = useState(true);
  const [autoPulseApprove, setAutoPulseApprove] = useState(false);

  const timersRef = useRef<number[]>([]);
  const userInteractedRef = useRef(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioSessionRef = useRef(0);
  const voiceFallbackTimerRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  const stopVoiceAudio = useCallback(() => {
    audioSessionRef.current += 1;
    if (voiceFallbackTimerRef.current !== null) {
      window.clearTimeout(voiceFallbackTimerRef.current);
      voiceFallbackTimerRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.pause();
      try {
        audioRef.current.currentTime = 0;
      } catch {
        // Ignore seek errors before metadata is loaded
      }
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser speechSynthesis cancellation errors
      }
    }
    setAudioCurrentTime(0);
    setVoicePlaying(false);
  }, []);

  const playVoiceAudio = useCallback(() => {
    stopVoiceAudio();
    const sessionId = audioSessionRef.current;

    const speakWithSynthesis = () => {
      if (audioSessionRef.current !== sessionId) return;
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try {
          window.speechSynthesis.cancel();
          const utterance = new SpeechSynthesisUtterance(VOICE_SCRIPT);
          const voices = window.speechSynthesis.getVoices();
          const preferredVoice =
            voices.find((v) => /^(ur|hi|en-pk|en-in)/i.test(v.lang)) ??
            voices.find((v) => /urdu|hindi|pakistan|india/i.test(v.name)) ??
            voices.find((v) => /^en/i.test(v.lang));
          if (preferredVoice) {
            utterance.voice = preferredVoice;
            utterance.lang = preferredVoice.lang;
          } else {
            utterance.lang = "ur-PK";
          }
          utterance.rate = 0.96;

          utterance.onstart = () => {
            if (audioSessionRef.current === sessionId) {
              setVoicePlaying(true);
            }
          };
          utterance.onend = () => {
            if (audioSessionRef.current === sessionId) {
              setVoicePlaying(false);
            }
          };
          utterance.onerror = () => {
            if (audioSessionRef.current === sessionId) {
              setVoicePlaying(false);
            }
          };

          setVoicePlaying(true);
          window.speechSynthesis.speak(utterance);
          return;
        } catch {
          // Fall through to timed visual waveform fallback
        }
      }

      setVoicePlaying(true);
      voiceFallbackTimerRef.current = window.setTimeout(() => {
        if (audioSessionRef.current === sessionId) {
          setVoicePlaying(false);
        }
      }, 3200);
    };

    const audio = audioRef.current;
    if (!audio) {
      speakWithSynthesis();
      return;
    }

    try {
      audio.currentTime = 0;
    } catch {
      // Ignore seek errors before metadata loads
    }

    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch((err: unknown) => {
        if (audioSessionRef.current !== sessionId) return;
        // AbortError happens when user stops/switches quickly; do not trigger TTS
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        speakWithSynthesis();
      });
    }
  }, [stopVoiceAudio]);

  const handleToggleVoiceAudio = () => {
    cancelAutoPlay();
    if (voicePlaying) {
      stopVoiceAudio();
    } else {
      playVoiceAudio();
    }
  };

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
        setCrisisActive(true);
        setApprovalPhase("paused");
        if (!isAuto) {
          playVoiceAudio();
        } else {
          // Silent visual pulse during unprompted ambient auto-demo
          setVoicePlaying(true);
          const stopVisual = window.setTimeout(() => setVoicePlaying(false), 1800);
          timersRef.current.push(stopVisual);
          const pulseTimer = window.setTimeout(() => {
            if (!userInteractedRef.current) {
              setAutoPulseApprove(true);
            }
          }, 900);
          timersRef.current.push(pulseTimer);
        }
        return;
      }

      stopVoiceAudio();

      if (id === "photo") {
        setCrisisActive(true);
        setApprovalPhase("paused");
        return;
      }

      setBatchLogged(true);
    },
    [clearTimers, playVoiceAudio, stopVoiceAudio],
  );

  // Clean up timers and audio on unmount
  useEffect(() => {
    return () => {
      clearTimers();
      stopVoiceAudio();
    };
  }, [clearTimers, stopVoiceAudio]);

  // Auto-choreographed ambient loop when stage enters viewport (unless user interacted)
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
    stopVoiceAudio();
    setLastTrigger(null);
    setCrisisActive(false);
    setApprovalPhase("idle");
    setBatchLogged(false);
  };

  const handleToggleAutoDemo = () => {
    clearTimers();
    stopVoiceAudio();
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

  const showVoiceEq =
    (voicePlaying || voiceHovered) && !prefersReducedMotion;
  const audioProgressPct =
    audioDuration > 0
      ? Math.min(100, Math.round((audioCurrentTime / audioDuration) * 100))
      : 0;

  return (
    <section
      id="try-it"
      ref={stageSectionRef}
      className="relative scroll-mt-18 flex min-h-[100dvh] flex-col justify-center overflow-x-clip border-b border-[#E2DFD7] bg-white/90 py-24 sm:py-32 lg:py-36"
    >
      {/* Preloaded real recorded Urdu voice note */}
      <audio
        ref={audioRef}
        src={VOICE_AUDIO_SRC}
        preload="auto"
        onLoadedMetadata={(e) => {
          const dur = e.currentTarget.duration;
          if (Number.isFinite(dur) && dur > 0) {
            setAudioDuration(dur);
          }
        }}
        onPlay={() => setVoicePlaying(true)}
        onTimeUpdate={(e) => setAudioCurrentTime(e.currentTarget.currentTime)}
        onEnded={() => {
          setVoicePlaying(false);
          setAudioCurrentTime(0);
        }}
      />
      <LandingBackdrop variant="sandbox" />
      <div className="relative z-10 mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8">
        <RevealSection className="mx-auto max-w-3xl text-center">
          <h2 className="text-[30px] leading-tight font-extrabold tracking-tight text-[#111827] sm:text-4xl text-balance">
            See how one WhatsApp message updates your factory.
          </h2>
          <p className="mx-auto mt-3 max-w-2xl text-base text-[#374151] sm:text-lg text-balance">
            Tap a message from the Karigar&apos;s Phone on the left and watch
            the Management Board update instantly.
          </p>
        </RevealSection>

        {/* Centerpiece Split-Screen Interactive Stage with Scroll-Linked Depth */}
        <motion.div
          ref={stageCardRef}
          style={
            prefersReducedMotion ? undefined : { y: stageY, scale: stageScale }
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
              <span>Live Factory Flow</span>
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
                aria-label="Replay live factory flow"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#E2DFD7] bg-white px-3.5 text-sm font-semibold text-[#374151] transition-colors hover:border-[#065F46] hover:text-[#065F46] disabled:opacity-45 cursor-pointer disabled:cursor-default"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Replay</span>
              </button>
            </div>
          </div>

          {/* Connected Two-Panel Stage with Generous Center Connector Column */}
          <div className="grid grid-cols-1 items-stretch gap-3 lg:grid-cols-[minmax(0,1fr)_116px_minmax(0,1.25fr)] lg:gap-4">
            {/* LEFT PANEL: Karigar's Phone (WhatsApp Frame) */}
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
                      Karigar&apos;s Phone
                    </p>
                    <p className="text-sm text-[#A7F3D0]">
                      Al-Faisal Stitching Team
                    </p>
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
                    Tap a message to see the Management Board react ↓
                  </p>

                  <div className="mt-3 flex flex-col gap-2.5">
                    {/* Trigger 1: Voice Note with Real Playable Audio + Multi-Bar Equalizer */}
                    <motion.button
                      type="button"
                      whileHover={prefersReducedMotion ? undefined : { y: -2 }}
                      whileTap={
                        prefersReducedMotion ? undefined : { scale: 0.985 }
                      }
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
                          Urdu Voice Note ·{" "}
                          {audioDuration > 0
                            ? `${formatClock(audioDuration)} · Tap to play`
                            : "Tap to play"}
                        </span>
                      </span>
                    </motion.button>

                    {/* Trigger 2: Real Stained Polo Photo */}
                    <motion.button
                      type="button"
                      whileHover={prefersReducedMotion ? undefined : { y: -2 }}
                      whileTap={
                        prefersReducedMotion ? undefined : { scale: 0.985 }
                      }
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
                        src="/demo/stained-polo-shirt.jpg"
                        alt="Oil-stained polo shirt thumbnail"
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
                      whileTap={
                        prefersReducedMotion ? undefined : { scale: 0.985 }
                      }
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

                {/* Outgoing WhatsApp Sent Bubble (No technical AI tags) */}
                <div className="min-h-[136px] rounded-2xl border border-[#E2DFD7] bg-white p-3.5">
                  <AnimatePresence mode="wait">
                    {!lastTrigger ? (
                      <motion.div
                        key="idle-chat"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="flex h-full min-h-[108px] items-center justify-center text-center text-sm font-medium text-[#4B5563]"
                      >
                        Sent message appears here →
                      </motion.div>
                    ) : (
                      <motion.div
                        key={`${lastTrigger}-${triggerNonce}`}
                        initial={{ opacity: 0, y: 10, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{
                          duration: 0.24,
                          ease: [0.22, 1, 0.36, 1],
                        }}
                      >
                        <div className="rounded-2xl rounded-tr-sm border border-[#A7F3D0] bg-[#ECFDF5] p-3">
                          {lastTrigger === "voice" && (
                            <div className="space-y-2.5">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={handleToggleVoiceAudio}
                                  aria-label={
                                    voicePlaying
                                      ? "Stop voice note audio"
                                      : "Play voice note audio"
                                  }
                                  className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full bg-[#065F46] px-3 text-sm font-semibold text-white transition-colors hover:bg-[#047857] cursor-pointer"
                                >
                                  {voicePlaying ? (
                                    <>
                                      <Square className="h-3.5 w-3.5 fill-current" />
                                      <span>Stop</span>
                                    </>
                                  ) : (
                                    <>
                                      <Play className="h-3.5 w-3.5 fill-current" />
                                      <span>Play Audio</span>
                                    </>
                                  )}
                                </button>

                                <div className="flex h-7 flex-1 items-center gap-1">
                                  {WAVEFORM_HEIGHTS.map((height, idx) => (
                                    <motion.span
                                      key={idx}
                                      className="h-full w-1 flex-1 origin-center rounded-full bg-[#065F46]"
                                      animate={
                                        voicePlaying && !prefersReducedMotion
                                          ? {
                                              scaleY: [
                                                Math.max(
                                                  0.24,
                                                  (height / 100) * 0.4,
                                                ),
                                                height / 100,
                                                Math.max(
                                                  0.28,
                                                  (height / 100) * 0.45,
                                                ),
                                              ],
                                            }
                                          : { scaleY: (height / 100) * 0.55 }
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

                                {audioDuration > 0 && (
                                  <span className="shrink-0 font-mono text-sm font-semibold text-[#065F46] tabular-nums">
                                    {voicePlaying
                                      ? formatClock(audioCurrentTime)
                                      : formatClock(audioDuration)}
                                  </span>
                                )}
                              </div>

                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#A7F3D0]">
                                <div
                                  className="h-full rounded-full bg-[#065F46] transition-[width] duration-150 ease-linear"
                                  style={{ width: `${audioProgressPct}%` }}
                                />
                              </div>

                              <div className="flex items-center gap-2.5 pt-0.5">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src="/demo/stained-polo-shirt.jpg"
                                  alt="Stained navy polo shirt"
                                  className="h-12 w-12 shrink-0 rounded-lg border border-[#A7F3D0] object-cover"
                                />
                                <p className="text-sm leading-snug font-medium text-[#111827]">
                                  &ldquo;Master Tariq: machine jam ho gayi hai,
                                  15 polo shirts par oil stain lag gaya.&rdquo;
                                </p>
                              </div>
                            </div>
                          )}

                          {lastTrigger === "photo" && (
                            <div className="flex items-center gap-3">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src="/demo/stained-polo-shirt.jpg"
                                alt="Oil-stained polo defect photo"
                                className="h-16 w-16 shrink-0 rounded-xl border border-[#A7F3D0] object-cover"
                              />
                              <div className="min-w-0">
                                <p className="text-base font-bold text-[#111827]">
                                  15 stained polos reported
                                </p>
                                <p className="text-sm text-[#374151]">
                                  ORD-402 · Oil stain photo sent
                                </p>
                              </div>
                            </div>
                          )}

                          {lastTrigger === "batch" && (
                            <div className="flex items-center gap-2.5 py-2">
                              <Check className="h-5 w-5 shrink-0 text-[#065F46]" />
                              <p className="text-base font-semibold text-[#111827]">
                                &ldquo;Bilal ne 40 hoodies complete kar
                                li.&rdquo;
                              </p>
                            </div>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            </SpotlightTiltCard>

            {/* LIVE ANIMATED SVG SIGNAL BEAM CONNECTOR */}
            <DataBeamConnector
              state={beamState}
              pulseNonce={triggerNonce}
              className="lg:self-center"
            />

            {/* RIGHT PANEL: Synchronized Management Board */}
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
                      Management Board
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

                  {/* ORD-401 Hoodies with Status Pill */}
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
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-bold transition-colors ${
                          batchLogged
                            ? "bg-[#065F46] text-white"
                            : "bg-[#ECFDF5] text-[#065F46] ring-1 ring-[#A7F3D0]"
                        }`}
                      >
                        <span>{batchLogged ? "Ready for QC" : "On Track"}</span>
                      </span>
                    </div>

                    <div className="mt-2 flex items-baseline justify-between gap-2">
                      <p className="text-base font-bold text-[#111827]">
                        Hoodies
                      </p>
                      <span className="font-mono text-sm font-bold text-[#065F46] tabular-nums">
                        <AnimatedNumber
                          value={hoodiePieces}
                          format={formatInt}
                        />
                        /160 pcs
                      </span>
                    </div>

                    <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-white ring-1 ring-[#E2DFD7]">
                      <motion.div
                        className="h-full rounded-full bg-[#065F46]"
                        initial={false}
                        animate={{ width: `${hoodiePercent}%` }}
                        transition={{
                          type: "spring",
                          stiffness: 180,
                          damping: 24,
                        }}
                      />
                    </div>

                    <AnimatePresence>
                      {batchLogged && (
                        <motion.div
                          initial={{ opacity: 0, y: 6, scale: 0.94 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0 }}
                          transition={{
                            type: "spring",
                            stiffness: 360,
                            damping: 24,
                          }}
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

                {/* Inventory Card (Navy Cotton Fabric) */}
                <div className="rounded-2xl border border-[#E2DFD7] bg-[#F7F6F2] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#111827]">
                        <Layers className="h-4 w-4 text-[#065F46]" />
                        <span>Inventory</span>
                      </span>
                      <span className="text-sm font-medium text-[#4B5563]">
                        Navy Cotton Fabric (MAT-01)
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <AnimatePresence>
                        {crisisActive && (
                          <motion.div
                            initial={{ opacity: 0, scale: 0.9 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.9 }}
                            className="flex flex-wrap items-center gap-1.5"
                          >
                            <span className="rounded-full border border-[#FDE68A] bg-[#FEF3C7] px-2.5 py-0.5 text-sm font-bold text-[#B45309]">
                              Restock Required (&lt; 20m)
                            </span>
                            <span className="rounded-full border border-[#E2DFD7] bg-white px-2.5 py-0.5 text-sm font-semibold text-[#374151]">
                              Request Restock
                            </span>
                          </motion.div>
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
                      transition={{
                        type: "spring",
                        stiffness: 160,
                        damping: 24,
                      }}
                    />
                  </div>
                </div>

                {/* Daily Action Status / 1-Tap Approval Slot */}
                <div className="min-h-[144px]">
                  <AnimatePresence mode="wait">
                    {approvalPhase === "idle" && (
                      <motion.div
                        key="approval-idle"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="flex min-h-[144px] items-center gap-3.5 rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5]/65 px-4 py-4"
                      >
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#065F46] ring-1 ring-[#A7F3D0]">
                          <CheckCircle2 className="h-5 w-5" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-base font-bold text-[#111827]">
                            No urgent issues right now
                          </p>
                          <p className="mt-1 text-sm leading-relaxed text-[#374151]">
                            All orders and fabric stock are healthy. Tap
                            &ldquo;Machine jam&rdquo; on the left to test how a
                            delay alert appears here.
                          </p>
                        </div>
                      </motion.div>
                    )}

                    {(approvalPhase === "paused" ||
                      approvalPhase === "approving") && (
                      <motion.div
                        key="approval-paused"
                        initial={{ opacity: 0, y: 12, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -8 }}
                        transition={{
                          type: "spring",
                          stiffness: 320,
                          damping: 26,
                        }}
                        className="rounded-2xl border border-[#FDE68A] bg-[#FEF3C7]/75 p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-bold text-[#B45309]">
                            1-Tap Management Approval
                          </span>
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FDE68A] bg-white px-3 py-0.5 text-sm font-bold text-[#B45309]">
                            <span>
                              {approvalPhase === "approving"
                                ? "Approving…"
                                : "Waiting for Your Approval"}
                            </span>
                          </span>
                        </div>

                        <p className="mt-2 text-base font-bold text-[#111827]">
                          Assign Sajid for 4 hrs OT (PKR 1,680) → Save PKR
                          43,320
                        </p>
                        <p className="mt-1 text-sm leading-relaxed text-[#4B5563]">
                          4 hrs overtime (OT) moves Sajid from a low-priority
                          order to avoid the PKR 45,000 late delivery fine.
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
                                ? "Approving Overtime Plan…"
                                : "Approve Overtime Plan"}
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
                        transition={{
                          type: "spring",
                          stiffness: 320,
                          damping: 24,
                        }}
                        className="flex min-h-[144px] flex-col justify-center gap-2 rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5] p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2 text-base font-bold text-[#065F46]">
                            <CheckCircle2 className="h-5 w-5" />
                            <span>Overtime Approved · PKR 43,320 Saved</span>
                          </span>
                          <span className="rounded-full border border-[#A7F3D0] bg-white px-3 py-0.5 text-sm font-bold text-[#065F46]">
                            Approved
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
      </div>
    </section>
  );
}
