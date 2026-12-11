"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import { motion, useMotionValue, useReducedMotion, useSpring } from "framer-motion";
import { cn } from "@/lib/cn";
import { useFinePointer } from "@/components/motion/useFinePointer";

interface MagneticBaseProps {
  children: React.ReactNode;
  className?: string;
  /** Light diagonal sheen color class (defaults to crisp white sheen for emerald buttons). */
  sheenClassName?: string;
  /** Maximum magnetic pull in pixels (clamped to ±4px by default). */
  maxPull?: number;
  disabled?: boolean;
}

type MagneticButtonProps = MagneticBaseProps &
  (
    | {
        href: string;
        onClick?: React.MouseEventHandler<HTMLAnchorElement>;
        type?: never;
        ariaLabel?: string;
      }
    | {
        href?: undefined;
        onClick?: React.MouseEventHandler<HTMLButtonElement>;
        type?: "button" | "submit" | "reset";
        ariaLabel?: string;
      }
  );

export function MagneticButton(props: MagneticButtonProps) {
  const {
    children,
    className,
    sheenClassName = "via-white/25",
    maxPull = 4,
    disabled = false,
  } = props;

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const isFinePointer = useFinePointer();
  const prefersReducedMotion = useReducedMotion();
  const [hovered, setHovered] = useState(false);

  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const x = useSpring(rawX, { stiffness: 320, damping: 22, mass: 0.45 });
  const y = useSpring(rawY, { stiffness: 320, damping: 22, mass: 0.45 });

  const magneticActive = isFinePointer && !prefersReducedMotion && !disabled;

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!magneticActive || !wrapperRef.current) return;
    const rect = wrapperRef.current.getBoundingClientRect();
    const relX = (e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
    const relY = (e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
    rawX.set(Math.max(-maxPull, Math.min(maxPull, relX * maxPull)));
    rawY.set(Math.max(-maxPull, Math.min(maxPull, relY * maxPull)));
  };

  const handlePointerEnter = () => {
    if (magneticActive) setHovered(true);
  };

  const handlePointerLeave = () => {
    setHovered(false);
    rawX.set(0);
    rawY.set(0);
  };

  const innerClass = cn(
    "group relative inline-flex overflow-hidden select-none",
    "[&_.kp-mag-arrow]:transition-transform [&_.kp-mag-arrow]:duration-200 [&_.kp-mag-arrow]:ease-out hover:[&_.kp-mag-arrow]:translate-x-1",
    "[&_svg:last-child]:transition-transform [&_svg:last-child]:duration-200 [&_svg:last-child]:ease-out hover:[&_svg:last-child]:translate-x-1",
    className,
  );

  const sheenOverlay = !prefersReducedMotion && !disabled && (
    <motion.span
      aria-hidden="true"
      initial={{ x: "-135%" }}
      animate={hovered ? { x: "145%" } : { x: "-135%" }}
      transition={{ duration: 0.62, ease: [0.22, 1, 0.36, 1] }}
      className={cn(
        "pointer-events-none absolute inset-y-0 left-0 w-1/2 -skew-x-20 bg-gradient-to-r from-transparent to-transparent",
        sheenClassName,
      )}
    />
  );

  return (
    <motion.div
      ref={wrapperRef}
      onPointerMove={handlePointerMove}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      style={magneticActive ? { x, y } : undefined}
      whileTap={prefersReducedMotion || disabled ? undefined : { scale: 0.97 }}
      className="inline-flex max-w-full"
    >
      {typeof props.href === "string" ? (
        <Link
          href={props.href}
          onClick={props.onClick}
          aria-label={props.ariaLabel}
          className={innerClass}
        >
          {sheenOverlay}
          <span className="relative z-10 inline-flex items-center justify-center gap-2">
            {children}
          </span>
        </Link>
      ) : (
        <button
          type={props.type ?? "button"}
          onClick={props.onClick}
          disabled={disabled}
          aria-label={props.ariaLabel}
          className={cn("cursor-pointer disabled:cursor-not-allowed", innerClass)}
        >
          {sheenOverlay}
          <span className="relative z-10 inline-flex items-center justify-center gap-2">
            {children}
          </span>
        </button>
      )}
    </motion.div>
  );
}
