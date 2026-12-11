"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
} from "framer-motion";
import {
  AlertTriangle,
  ArrowDown,
  Calculator,
  Clock,
  Layers,
  MessageSquareWarning,
  Mic,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { formatPkr } from "@/lib/format";
import { LandingBackdrop } from "@/components/landing/LandingBackdrop";
import { AnimatedNumber } from "@/components/motion/AnimatedNumber";
import {
  AnimatedSegmentedControl,
  type SegmentedOption,
} from "@/components/motion/AnimatedSegmentedControl";
import { RevealSection } from "@/components/motion/RevealSection";
import { useFinePointer } from "@/components/motion/useFinePointer";

type Mode = "before" | "after";

const MODE_OPTIONS: readonly SegmentedOption<Mode>[] = [
  {
    value: "before",
    label: "Without Us (Problem)",
    activePillClassName: "bg-[#BE123C] shadow-xs",
    activeTextClassName: "text-white",
  },
  {
    value: "after",
    label: "With Karkhana Pulse (Solution)",
    activePillClassName: "bg-[#065F46] shadow-xs",
    activeTextClassName: "text-white",
  },
];

const CHAOS_CARDS = [
  {
    text: "Master Tariq: machine ruk gayi",
    tag: "3 ghante late dekha",
    baseRotate: -2,
    offset: "sm:ml-0",
    tone: "border-[#FDE68A] bg-[#FEF3C7]/60 text-[#B45309]",
  },
  {
    text: "15 shirts pe stain lag gaya",
    tag: "Aur fabric kab aaye ga?",
    baseRotate: 1.35,
    offset: "sm:ml-6",
    tone: "border-[#FECDD3] bg-[#FFF1F2] text-[#BE123C]",
  },
  {
    text: "Delivery gari 5 baje aani hai!",
    tag: "Time nikal gaya",
    baseRotate: -1.1,
    offset: "sm:ml-2",
    tone: "border-[#FECDD3] bg-[#FFF1F2] text-[#BE123C]",
  },
] as const;

const PROBLEM_METERS = [
  {
    metric: "-PKR 45,000",
    numericAmount: -45000,
    label: "Late delivery ka jurmana",
    fill: "88%",
    icon: AlertTriangle,
  },
  {
    metric: "Kapra Khatam",
    numericAmount: null,
    label: "Bohat late pata chala",
    fill: "14%",
    icon: Layers,
  },
  {
    metric: "Hisaab ka masla",
    numericAmount: null,
    label: "Pieces ka pakka record nahi",
    fill: "76%",
    icon: Wallet,
  },
] as const;

const CALM_STEPS = [
  {
    num: "01",
    title: "Karigars talk in Urdu",
    caption: "Voice notes or photos",
    chip: "WhatsApp Ready",
    icon: Mic,
  },
  {
    num: "02",
    title: "AI tracks everything",
    caption: "Orders, kapra & hisaab",
    chip: "Live Auto-Check",
    icon: Calculator,
  },
  {
    num: "03",
    title: "Management approves in 1 tap",
    caption: "Nothing moves without you",
    chip: "Management Final Say",
    icon: ShieldCheck,
  },
] as const;

const SOLUTION_METERS = [
  {
    metric: "+PKR 43,320",
    numericAmount: 43320,
    label: "Jurmana waqt pe bach gaya",
    fill: "94%",
    icon: ShieldCheck,
  },
  {
    metric: "Restock Ready",
    numericAmount: null,
    label: "Kapra khatam hone se pehle order",
    fill: "86%",
    icon: Layers,
  },
  {
    metric: "Saaf Hisaab",
    numericAmount: null,
    label: "Har piece ka pakka record",
    fill: "100%",
    icon: Wallet,
  },
] as const;

const formatPlusPkr = (v: number) => `+${formatPkr(v)}`;

function RollingAfterAmount({ target }: { target: number }) {
  const [val, setVal] = useState(0);
  useEffect(() => {
    const id = requestAnimationFrame(() => setVal(target));
    return () => cancelAnimationFrame(id);
  }, [target]);
  return <AnimatedNumber value={val} format={formatPlusPkr} />;
}

function RollingBeforeAmount({ target }: { target: number }) {
  const [val, setVal] = useState(0);
  useEffect(() => {
    const id = requestAnimationFrame(() => setVal(target));
    return () => cancelAnimationFrame(id);
  }, [target]);
  return <AnimatedNumber value={val} format={formatPkr} />;
}

export function BeforeAfterSection() {
  const [mode, setMode] = useState<Mode>("before");
  const prefersReducedMotion = useReducedMotion();
  const isFinePointer = useFinePointer();

  const sectionRef = useRef<HTMLElement | null>(null);
  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ["start end", "end start"],
  });

  // Distinct scroll-linked parallax drift speeds for the 3 overlapping chaos cards
  const parallaxY0 = useTransform(scrollYProgress, [0, 1], [-12, 12]);
  const parallaxY1 = useTransform(scrollYProgress, [0, 1], [10, -14]);
  const parallaxY2 = useTransform(scrollYProgress, [0, 1], [-6, 16]);
  const parallaxLayers = [parallaxY0, parallaxY1, parallaxY2];

  return (
    <section
      id="before-after"
      ref={sectionRef}
      className="relative scroll-mt-18 flex min-h-[100dvh] flex-col justify-center overflow-x-clip border-b border-[#E2DFD7] bg-[#F7F6F2]/85 py-28 sm:py-36 lg:py-44"
    >
      <LandingBackdrop variant="beforeAfter" />
      <div className="relative z-10 mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8">
        {/* Header + Tactile Spring-Gliding Segmented Toggle */}
        <RevealSection className="flex flex-col items-center text-center">
          <h2 className="text-[30px] leading-tight font-extrabold tracking-tight text-[#111827] sm:text-4xl">
            From WhatsApp chaos to calm control.
          </h2>

          <AnimatedSegmentedControl
            options={MODE_OPTIONS}
            value={mode}
            onChange={setMode}
            layoutId="before-after-pill"
            ariaLabel="Compare before and after Karkhana Pulse"
            equalWidth
            className="mt-7 w-full max-w-xl"
            buttonClassName="min-h-12 px-3 py-2 text-sm leading-tight font-bold sm:px-5 sm:text-base"
          />
        </RevealSection>

        {/* Single Morphing Visual Canvas */}
        <RevealSection delay={0.08}>
          <div className="mt-8 overflow-hidden rounded-3xl border border-[#E2DFD7] bg-white p-4 shadow-sm shadow-[#111827]/[0.04] sm:p-8">
            <AnimatePresence mode="wait">
              {mode === "before" ? (
                <motion.div
                  key="scene-before"
                  initial={
                    prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }
                  }
                  animate={{ opacity: 1, y: 0 }}
                  exit={
                    prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -10 }
                  }
                  transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                  className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12 lg:gap-8"
                >
                  {/* Left: 3 Messy Overlapping Chaos Cards with Scroll Parallax & Hover-to-Straighten */}
                  <div className="space-y-3.5 px-1 py-2 lg:col-span-7">
                    {CHAOS_CARDS.map((card, index) => (
                      <motion.div
                        key={card.text}
                        style={
                          prefersReducedMotion
                            ? undefined
                            : { y: parallaxLayers[index] }
                        }
                        className={card.offset}
                      >
                        <motion.div
                          initial={
                            prefersReducedMotion
                              ? { opacity: 0 }
                              : {
                                  opacity: 0,
                                  x: -16,
                                  rotate: card.baseRotate,
                                }
                          }
                          animate={{
                            opacity: 1,
                            x: 0,
                            rotate: prefersReducedMotion ? 0 : card.baseRotate,
                          }}
                          whileHover={
                            isFinePointer && !prefersReducedMotion
                              ? {
                                  rotate: 0,
                                  scale: 1.03,
                                  y: -2,
                                  transition: {
                                    type: "spring",
                                    stiffness: 360,
                                    damping: 22,
                                  },
                                }
                              : undefined
                          }
                          transition={{
                            duration: 0.34,
                            delay: index * 0.07,
                            ease: [0.22, 1, 0.36, 1],
                          }}
                          className="rounded-2xl border border-[#E2DFD7] bg-white p-4 shadow-sm transition-shadow hover:border-[#FECDD3] hover:shadow-md"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FFF1F2] text-[#BE123C]">
                                <MessageSquareWarning className="h-5 w-5" />
                              </span>
                              <p className="text-base font-bold text-[#111827]">
                                &ldquo;{card.text}&rdquo;
                              </p>
                            </div>

                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-sm font-bold ${card.tone}`}
                            >
                              <Clock className="h-3.5 w-3.5" />
                              <span>{card.tag}</span>
                            </span>
                          </div>
                        </motion.div>
                      </motion.div>
                    ))}
                  </div>

                  {/* Right: 3 Crimson Impact Meters */}
                  <div className="space-y-3 lg:col-span-5">
                    {PROBLEM_METERS.map((item, idx) => {
                      const Icon = item.icon;
                      return (
                        <motion.div
                          key={item.metric}
                          initial={
                            prefersReducedMotion
                              ? { opacity: 0 }
                              : { opacity: 0, x: 12 }
                          }
                          animate={{ opacity: 1, x: 0 }}
                          transition={{
                            duration: 0.3,
                            delay: idx * 0.07,
                            ease: [0.22, 1, 0.36, 1],
                          }}
                          className="rounded-2xl border border-[#FECDD3] bg-[#FFF1F2] p-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                            <div className="flex shrink-0 items-center gap-2.5">
                              <Icon className="h-5 w-5 shrink-0 text-[#BE123C]" />
                              <span className="font-mono text-lg font-extrabold text-[#BE123C] tabular-nums">
                                {item.numericAmount !== null ? (
                                  <RollingBeforeAmount
                                    target={item.numericAmount}
                                  />
                                ) : (
                                  item.metric
                                )}
                              </span>
                            </div>
                            <span className="text-sm font-semibold text-[#374151]">
                              {item.label}
                            </span>
                          </div>
                          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white">
                            <motion.div
                              initial={{ width: "0%" }}
                              animate={{ width: item.fill }}
                              transition={{
                                duration: 0.55,
                                delay: idx * 0.08,
                                ease: [0.22, 1, 0.36, 1],
                              }}
                              className="h-full rounded-full bg-[#BE123C]/85"
                            />
                          </div>
                        </motion.div>
                      );
                    })}
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key="scene-after"
                  initial={
                    prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }
                  }
                  animate={{ opacity: 1, y: 0 }}
                  exit={
                    prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -10 }
                  }
                  transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                  className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12 lg:gap-8"
                >
                  {/* Left: Clean 3-Step Flow with Animated SVG Connecting Line (pathLength 0 -> 1) */}
                  <div className="relative lg:col-span-7">
                    {/* Desktop SVG connecting path behind Step 1 -> Step 2 -> Step 3 */}
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 600 40"
                      fill="none"
                      className="pointer-events-none absolute top-11 right-12 left-12 z-0 hidden h-10 w-[calc(100%-6rem)] sm:block"
                      preserveAspectRatio="none"
                    >
                      <path
                        d="M 0 20 L 600 20"
                        stroke="#E2DFD7"
                        strokeWidth="2"
                        strokeDasharray="6 6"
                      />
                      <motion.path
                        d="M 0 20 L 600 20"
                        stroke="#065F46"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        initial={{ pathLength: prefersReducedMotion ? 1 : 0 }}
                        animate={{ pathLength: 1 }}
                        transition={{
                          duration: 0.85,
                          delay: 0.12,
                          ease: [0.22, 1, 0.36, 1],
                        }}
                      />
                    </svg>

                    <div className="relative z-10 flex flex-col items-stretch gap-3 sm:grid sm:grid-cols-3 sm:gap-4">
                      {CALM_STEPS.map((step, index) => {
                        const Icon = step.icon;
                        return (
                          <React.Fragment key={step.num}>
                            <motion.div
                              initial={
                                prefersReducedMotion
                                  ? { opacity: 0 }
                                  : { opacity: 0, y: 14, scale: 0.96 }
                              }
                              animate={{ opacity: 1, y: 0, scale: 1 }}
                              whileHover={
                                isFinePointer && !prefersReducedMotion
                                  ? { y: -3 }
                                  : undefined
                              }
                              transition={{
                                type: "spring",
                                stiffness: 320,
                                damping: 24,
                                delay: index * 0.1,
                              }}
                              className="flex flex-1 flex-col justify-between rounded-2xl border border-[#A7F3D0] bg-white p-4 shadow-xs transition-shadow hover:shadow-md"
                            >
                              <div>
                                <div className="flex items-center justify-between gap-2">
                                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#065F46] ring-1 ring-[#A7F3D0]/70">
                                    <Icon className="h-5 w-5" />
                                  </span>
                                  <span className="font-mono text-sm font-bold text-[#065F46]">
                                    {step.num}
                                  </span>
                                </div>

                                <h3 className="mt-4 text-base font-bold text-[#111827]">
                                  {step.title}
                                </h3>
                                <p className="mt-1 text-sm text-[#374151]">
                                  {step.caption}
                                </p>
                              </div>

                              <span className="mt-4 inline-flex w-fit rounded-full border border-[#E2DFD7] bg-[#F7F6F2] px-2.5 py-0.5 font-mono text-sm font-semibold text-[#374151]">
                                {step.chip}
                              </span>
                            </motion.div>

                            {index < CALM_STEPS.length - 1 && (
                              <div className="flex items-center justify-center text-[#065F46] sm:hidden">
                                <ArrowDown className="h-5 w-5" />
                              </div>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </div>
                  </div>

                  {/* Right: 3 Matching Emerald Outcome Meters with Rolling +PKR 43,320 */}
                  <div className="space-y-3 lg:col-span-5">
                    {SOLUTION_METERS.map((item, idx) => {
                      const Icon = item.icon;
                      return (
                        <motion.div
                          key={item.metric}
                          initial={
                            prefersReducedMotion
                              ? { opacity: 0 }
                              : { opacity: 0, x: 12 }
                          }
                          animate={{ opacity: 1, x: 0 }}
                          transition={{
                            duration: 0.3,
                            delay: idx * 0.08,
                            ease: [0.22, 1, 0.36, 1],
                          }}
                          className="rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5] p-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                            <div className="flex shrink-0 items-center gap-2.5">
                              <Icon className="h-5 w-5 shrink-0 text-[#065F46]" />
                              <span className="font-mono text-lg font-extrabold text-[#065F46] tabular-nums">
                                {item.numericAmount !== null ? (
                                  <RollingAfterAmount
                                    target={item.numericAmount}
                                  />
                                ) : (
                                  item.metric
                                )}
                              </span>
                            </div>
                            <span className="text-sm font-semibold text-[#374151]">
                              {item.label}
                            </span>
                          </div>
                          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white">
                            <motion.div
                              initial={{ width: "0%" }}
                              animate={{ width: item.fill }}
                              transition={{
                                duration: 0.6,
                                delay: idx * 0.08,
                                ease: [0.22, 1, 0.36, 1],
                              }}
                              className="h-full rounded-full bg-[#065F46]"
                            />
                          </div>
                        </motion.div>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </RevealSection>
      </div>
    </section>
  );
}
