"use client";

import React from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowDown, ArrowRight } from "lucide-react";
import { LandingBackdrop } from "@/components/landing/LandingBackdrop";
import { MagneticButton } from "@/components/motion/MagneticButton";

export function HeroHeader() {
  const prefersReducedMotion = useReducedMotion();

  return (
    <section className="relative flex min-h-[calc(100dvh-4.5rem)] flex-col justify-center overflow-x-clip border-b border-[#E2DFD7] bg-[#F7F6F2]/55 py-20 sm:py-28">
      <LandingBackdrop variant="hero" />
      <div className="relative z-10 mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-4xl text-center">
          {/* 2-Line Editorial Headline */}
          <motion.h1
            initial={
              prefersReducedMotion
                ? false
                : { opacity: 0, y: 18, filter: "blur(4px)" }
            }
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            transition={{
              duration: 0.58,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="text-[38px] leading-[1.08] font-extrabold tracking-tight sm:text-5xl lg:text-[56px]"
          >
            <span className="block text-[#111827]">
              Run your factory from WhatsApp.
            </span>
            <span className="mt-1.5 block text-[#065F46]">
              Catch delays before they cost you.
            </span>
          </motion.h1>

          {/* Balanced Plain-Language Subtext */}
          <motion.p
            initial={
              prefersReducedMotion
                ? false
                : { opacity: 0, y: 14, filter: "blur(3px)" }
            }
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            transition={{
              duration: 0.54,
              delay: 0.08,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-[#374151] text-balance"
          >
            Workers send Urdu voice notes and photos. You get live orders, stock
            alerts, fair wages, and 1-tap approvals.
          </motion.p>

          {/* Single Prominent Primary CTA */}
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: 0.5,
              delay: 0.16,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="mt-9 flex justify-center"
          >
            <MagneticButton
              href="/owner"
              className="min-h-14 w-full items-center justify-center rounded-xl bg-[#065F46] px-8 text-base font-bold text-white shadow-md shadow-[#065F46]/20 transition-colors hover:bg-[#047857] sm:w-auto sm:text-lg"
            >
              <span>Open Management Panel</span>
              <ArrowRight className="kp-mag-arrow h-5 w-5" />
            </MagneticButton>
          </motion.div>

          {/* Gentle Scroll Cue Pill */}
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.5, delay: 0.28 }}
            className="mt-14 flex justify-center"
          >
            <a
              href="#problem"
              className="group inline-flex min-h-12 items-center gap-2 rounded-full border border-[#E2DFD7] bg-white/90 px-5 text-sm font-semibold text-[#374151] shadow-xs backdrop-blur-xs transition-all hover:-translate-y-0.5 hover:border-[#065F46] hover:text-[#065F46] hover:shadow-sm"
            >
              <span>See How It Helps</span>
              <motion.span
                animate={prefersReducedMotion ? undefined : { y: [0, 3, 0] }}
                transition={{
                  duration: 1.8,
                  repeat: Infinity,
                  ease: "easeInOut",
                }}
                className="inline-flex"
              >
                <ArrowDown className="h-4 w-4 text-[#065F46]" />
              </motion.span>
            </a>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
