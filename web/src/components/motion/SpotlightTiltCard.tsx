"use client";

import React, { useRef, useState } from "react";
import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useSpring,
} from "framer-motion";
import { cn } from "@/lib/cn";
import { useFinePointer } from "@/components/motion/useFinePointer";

export interface SpotlightTiltCardProps {
  children: React.ReactNode;
  className?: string;
  /** Disable 3D tilt for dense operational cards (keeps subtle cursor spotlight + gentle lift). */
  tiltDisabled?: boolean;
  /** Upward hover lift in px (default -4 for hero/bento cards, -3 when tiltDisabled). */
  liftY?: number;
  /** Optional custom radial spotlight color (default warm emerald). */
  spotlightColor?: string;
  /** Optional custom border spotlight color. */
  borderGlowColor?: string;
  as?: "div" | "article";
}

const SPRING_CONFIG = { stiffness: 280, damping: 26, mass: 0.55 };

export function SpotlightTiltCard({
  children,
  className,
  tiltDisabled = false,
  liftY,
  spotlightColor = "rgba(6, 95, 70, 0.08)",
  borderGlowColor = "rgba(6, 95, 70, 0.22)",
  as = "div",
}: SpotlightTiltCardProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const isFinePointer = useFinePointer();
  const prefersReducedMotion = useReducedMotion();
  const [hovered, setHovered] = useState(false);

  const rawMouseX = useMotionValue(0);
  const rawMouseY = useMotionValue(0);
  const rawRotateX = useMotionValue(0);
  const rawRotateY = useMotionValue(0);

  const mouseX = useSpring(rawMouseX, { stiffness: 360, damping: 32 });
  const mouseY = useSpring(rawMouseY, { stiffness: 360, damping: 32 });
  const rotateX = useSpring(rawRotateX, SPRING_CONFIG);
  const rotateY = useSpring(rawRotateY, SPRING_CONFIG);

  const surfaceSpotlight = useMotionTemplate`radial-gradient(420px circle at ${mouseX}px ${mouseY}px, ${spotlightColor}, transparent 70%)`;
  const borderSpotlight = useMotionTemplate`radial-gradient(300px circle at ${mouseX}px ${mouseY}px, ${borderGlowColor}, transparent 70%)`;

  const interactiveEnabled = isFinePointer && !prefersReducedMotion;
  const tiltEnabled = interactiveEnabled && !tiltDisabled;
  const targetLift = liftY ?? (tiltDisabled ? -3 : -4);

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!interactiveEnabled) return;
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    rawMouseX.set(x);
    rawMouseY.set(y);

    if (tiltEnabled && rect.width > 0 && rect.height > 0) {
      const px = x / rect.width - 0.5; // -0.5 to 0.5
      const py = y / rect.height - 0.5;
      // Clamp strictly to ±2.5deg
      const nextRotX = Math.max(-2.5, Math.min(2.5, -py * 5));
      const nextRotY = Math.max(-2.5, Math.min(2.5, px * 5));
      rawRotateX.set(nextRotX);
      rawRotateY.set(nextRotY);
    }
  };

  const handlePointerEnter = (e: React.PointerEvent<HTMLElement>) => {
    if (!interactiveEnabled) return;
    const el = cardRef.current;
    if (el) {
      const rect = el.getBoundingClientRect();
      rawMouseX.jump(e.clientX - rect.left);
      rawMouseY.jump(e.clientY - rect.top);
    }
    setHovered(true);
  };

  const handlePointerLeave = () => {
    setHovered(false);
    rawRotateX.set(0);
    rawRotateY.set(0);
  };

  const MotionTag = as === "article" ? motion.article : motion.div;

  return (
    <div style={tiltEnabled ? { perspective: 1000 } : undefined} className="h-full">
      <MotionTag
        ref={cardRef as React.RefObject<HTMLDivElement>}
        onPointerMove={handlePointerMove}
        onPointerEnter={handlePointerEnter}
        onPointerLeave={handlePointerLeave}
        style={
          tiltEnabled
            ? {
                rotateX,
                rotateY,
                transformStyle: "preserve-3d",
              }
            : undefined
        }
        animate={
          interactiveEnabled
            ? { y: hovered ? targetLift : 0 }
            : undefined
        }
        transition={{ type: "spring", stiffness: 320, damping: 26 }}
        className={cn(
          "relative overflow-hidden transition-[border-color,box-shadow] duration-200",
          hovered &&
            interactiveEnabled &&
            "border-[#065F46]/35 shadow-[0_14px_34px_-14px_rgba(6,95,70,0.18),0_4px_12px_-4px_rgba(17,24,39,0.06)]",
          className,
        )}
      >
        {/* Subtle cursor-tracked border sheen */}
        {interactiveEnabled && (
          <motion.div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-px rounded-[inherit] transition-opacity duration-300"
            style={{
              background: borderSpotlight,
              opacity: hovered ? 1 : 0,
              mask: "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
              WebkitMask:
                "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
              maskComposite: "exclude",
              WebkitMaskComposite: "xor",
              padding: "1px",
            }}
          />
        )}

        {/* Subtle warm-emerald cursor spotlight wash across surface */}
        {interactiveEnabled && (
          <motion.div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-300"
            style={{
              background: surfaceSpotlight,
              opacity: hovered ? 1 : 0,
            }}
          />
        )}

        <div className="relative z-10 flex h-full flex-col justify-between">
          {children}
        </div>
      </MotionTag>
    </div>
  );
}
