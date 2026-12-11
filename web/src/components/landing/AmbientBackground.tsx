"use client";

import React from "react";
import { motion, useReducedMotion, useScroll, useTransform } from "framer-motion";

/**
 * Living Editorial Canvas Background for the Landing Page (`/`).
 * Renders a fine architectural dot-weave texture + two warm radial washes
 * whose vertical positions drift subtly with scroll for quiet spatial depth.
 */
export function AmbientBackground() {
  const prefersReducedMotion = useReducedMotion();
  const { scrollYProgress } = useScroll();

  const emeraldWashY = useTransform(scrollYProgress, [0, 1], ["-6%", "28%"]);
  const sandWashY = useTransform(scrollYProgress, [0, 1], ["12%", "-22%"]);
  const gridShiftY = useTransform(scrollYProgress, [0, 1], ["0px", "-48px"]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
    >
      {/* Fine fabric-weave / architectural dot grid with subtle scroll drift */}
      <motion.div
        style={prefersReducedMotion ? undefined : { y: gridShiftY }}
        className="absolute -inset-y-16 inset-x-0 opacity-[0.42]"
      >
        <div
          className="h-full w-full"
          style={{
            backgroundImage:
              "radial-gradient(rgba(6, 95, 70, 0.14) 1px, transparent 1px), linear-gradient(to right, rgba(17, 24, 39, 0.024) 1px, transparent 1px)",
            backgroundSize: "28px 28px, 56px 56px",
          }}
        />
      </motion.div>

      {/* Soft warm-emerald scroll-linked radial wash */}
      <motion.div
        style={prefersReducedMotion ? undefined : { y: emeraldWashY }}
        className="animate-orb-a absolute -top-24 left-[8%] h-[460px] w-[460px] rounded-full blur-3xl"
      >
        <div
          className="h-full w-full rounded-full"
          style={{
            background:
              "radial-gradient(circle, rgba(6, 95, 70, 0.10) 0%, rgba(16, 185, 129, 0.04) 50%, transparent 74%)",
          }}
        />
      </motion.div>

      {/* Soft warm-sand / amber scroll-linked radial wash */}
      <motion.div
        style={prefersReducedMotion ? undefined : { y: sandWashY }}
        className="animate-orb-b absolute right-[4%] bottom-[8%] h-[480px] w-[480px] rounded-full blur-3xl"
      >
        <div
          className="h-full w-full rounded-full"
          style={{
            background:
              "radial-gradient(circle, rgba(180, 83, 9, 0.085) 0%, rgba(217, 119, 6, 0.03) 54%, transparent 76%)",
          }}
        />
      </motion.div>
    </div>
  );
}
