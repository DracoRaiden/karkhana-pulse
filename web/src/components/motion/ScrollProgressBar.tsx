"use client";

import React from "react";
import { motion, useReducedMotion, useScroll, useSpring } from "framer-motion";
import { cn } from "@/lib/cn";

interface ScrollProgressBarProps {
  className?: string;
}

export function ScrollProgressBar({ className }: ScrollProgressBarProps) {
  const prefersReducedMotion = useReducedMotion();
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 220,
    damping: 32,
    restDelta: 0.001,
  });

  return (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute top-0 right-0 left-0 z-50 h-[3px] w-full bg-[#065F46]/10",
        className,
      )}
    >
      <motion.div
        style={{ scaleX: prefersReducedMotion ? scrollYProgress : scaleX }}
        className="h-full w-full origin-left bg-[#065F46] shadow-[0_0_10px_rgba(6,95,70,0.5)]"
      />
    </div>
  );
}
