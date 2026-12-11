"use client";

import React, { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  ShieldCheck,
} from "lucide-react";
import { LandingBackdrop } from "@/components/landing/LandingBackdrop";
import {
  AnimatedSegmentedControl,
  type SegmentedOption,
} from "@/components/motion/AnimatedSegmentedControl";
import { RevealSection } from "@/components/motion/RevealSection";
import { SpotlightTiltCard } from "@/components/motion/SpotlightTiltCard";

type MomentId = "jam" | "stain" | "dispatch";

const MOMENT_OPTIONS: readonly SegmentedOption<MomentId>[] = [
  {
    value: "jam",
    label: "10:30 AM · Machine Jam",
  },
  {
    value: "stain",
    label: "1:15 PM · Stain & Cloth",
  },
  {
    value: "dispatch",
    label: "4:45 PM · Dispatch & Pay",
  },
];

interface WorkshopMoment {
  id: MomentId;
  time: string;
  title: string;
  today: string;
  counter: string;
}

const WORKSHOP_MOMENTS: Record<MomentId, WorkshopMoment> = {
  jam: {
    id: "jam",
    time: "10:30 AM",
    title: "Machine Jam",
    today:
      "Master Tariq sends a voice note in a noisy group. You're busy with a buyer and hear it 3 hours too late.",
    counter:
      "Reads the Urdu voice note in seconds, spots the late order, and sends you a 1-tap overtime rescue plan.",
  },
  stain: {
    id: "stain",
    time: "1:15 PM",
    title: "Stain & Cloth",
    today:
      "15 polo shirts get oil stains. Nobody updates the cloth register, and stitching stops dead when navy fabric runs out.",
    counter:
      "Scans the stain photo, subtracts the extra cloth automatically, and drafts a WhatsApp order to your fabric supplier.",
  },
  dispatch: {
    id: "dispatch",
    time: "4:45 PM",
    title: "Dispatch & Pay",
    today:
      "Delivery van arrives before the batch is ready, and Saturday night turns into arguments over how many pieces each karigar stitched.",
    counter:
      "Warns you hours before dispatch and logs every worker's stitched pieces automatically—without cutting pay without your check.",
  },
};

export function ProblemContextSection() {
  const [activeMoment, setActiveMoment] = useState<MomentId>("jam");
  const prefersReducedMotion = useReducedMotion();

  const current = WORKSHOP_MOMENTS[activeMoment];

  return (
    <section
      id="problem"
      className="relative scroll-mt-18 overflow-x-clip border-b border-[#E2DFD7] bg-white/90 py-20 lg:flex lg:min-h-[100svh] lg:items-center lg:py-28"
    >
      <LandingBackdrop variant="beforeAfter" />
      <div className="relative z-10 mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-12">
          {/* Left Column: Short, Relatable Owner Paragraph */}
          <RevealSection className="lg:col-span-5">
            <p className="text-sm font-bold tracking-[0.12em] text-[#065F46] uppercase">
              THE REALITY ON THE FLOOR
            </p>
            <h2 className="mt-3 text-[28px] leading-tight font-extrabold tracking-tight text-[#111827] sm:text-4xl">
              Why workshop owners lose money every week.
            </h2>
            <p className="mt-4 text-base leading-relaxed text-[#374151] sm:text-[17px]">
              In most Pakistani workshops, daily work runs on busy WhatsApp
              groups and paper registers. When a stitching machine stops, fabric
              runs short, or shirts get stained, the owner usually finds out
              hours later—right when the delivery van is about to leave.
              Karkhana Pulse listens to those same Urdu voice notes and photos,
              catches trouble early, and keeps your orders, cloth stock, and
              karigar hisaab clear—while you keep final control.
            </p>
            <p className="mt-5 hidden items-center gap-1.5 text-sm font-medium text-[#065F46] lg:inline-flex">
              <span>Tap a time on the right to see how we fix each moment</span>
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </p>
          </RevealSection>

          {/* Right Column: Interactive "A Day in the Workshop" Switcher (Desktop Only) */}
          <RevealSection delay={0.08} className="hidden lg:col-span-7 lg:block">
            <SpotlightTiltCard
              tiltDisabled
              liftY={0}
              className="rounded-3xl border border-[#E2DFD7] bg-white p-5 shadow-md shadow-[#111827]/[0.04] sm:p-7"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4">
                <span className="inline-flex items-center gap-2 text-sm font-bold tracking-wide text-[#111827]">
                  <Clock className="h-4 w-4 text-[#065F46]" />
                  <span>A Day in the Workshop</span>
                </span>
                <span className="rounded-full border border-[#E2DFD7] bg-[#F7F6F2] px-3 py-1 font-mono text-sm font-semibold text-[#374151]">
                  {current.time} · {current.title}
                </span>
              </div>

              <AnimatedSegmentedControl
                options={MOMENT_OPTIONS}
                value={activeMoment}
                onChange={setActiveMoment}
                layoutId="day-in-workshop-pill"
                ariaLabel="Select a daily workshop moment"
                className="grid w-full grid-cols-1 gap-1.5 rounded-2xl border border-[#E2DFD7] bg-[#F7F6F2] p-1.5 sm:grid-cols-3"
                buttonClassName="min-h-12 w-full px-3 py-2 text-sm leading-snug font-bold"
              />

              <div className="mt-5 min-h-[268px] sm:min-h-[236px]">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={current.id}
                    initial={
                      prefersReducedMotion
                        ? { opacity: 0 }
                        : { opacity: 0, y: 10 }
                    }
                    animate={{ opacity: 1, y: 0 }}
                    exit={
                      prefersReducedMotion
                        ? { opacity: 0 }
                        : { opacity: 0, y: -8 }
                    }
                    transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                    className="space-y-3.5"
                  >
                    {/* Contrast Card 1: What happens today (soft rose tint) */}
                    <div className="rounded-2xl border border-[#FECDD3] bg-[#FFF1F2] p-4 sm:p-5">
                      <div className="flex items-center gap-2 text-sm font-bold text-[#BE123C]">
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                        <span>What happens today</span>
                      </div>
                      <p className="mt-2 text-base leading-relaxed font-medium text-[#111827]">
                        &ldquo;{current.today}&rdquo;
                      </p>
                    </div>

                    {/* Contrast Card 2: How Karkhana Pulse counters it (soft emerald tint) */}
                    <div className="rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5] p-4 sm:p-5">
                      <div className="flex items-center gap-2 text-sm font-bold text-[#065F46]">
                        <ShieldCheck className="h-4 w-4 shrink-0" />
                        <span>How Karkhana Pulse counters it</span>
                      </div>
                      <p className="mt-2 text-base leading-relaxed font-medium text-[#111827]">
                        &ldquo;{current.counter}&rdquo;
                      </p>
                    </div>
                  </motion.div>
                </AnimatePresence>
              </div>
            </SpotlightTiltCard>
          </RevealSection>
        </div>
      </div>
    </section>
  );
}
