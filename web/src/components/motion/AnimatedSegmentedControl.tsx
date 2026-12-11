"use client";

import React from "react";
import { motion, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/cn";

export interface SegmentedOption<T extends string> {
  value: T;
  label: React.ReactNode;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  /** Override active background pill classes per option (e.g. crimson vs emerald). */
  activePillClassName?: string;
  /** Override active text color per option (default text-white). */
  activeTextClassName?: string;
}

interface AnimatedSegmentedControlProps<T extends string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  layoutId: string;
  ariaLabel: string;
  className?: string;
  buttonClassName?: string;
  defaultActivePillClassName?: string;
  defaultActiveTextClassName?: string;
  inactiveTextClassName?: string;
  /** Render equal-width grid instead of inline-flex. */
  equalWidth?: boolean;
}

export function AnimatedSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  layoutId,
  ariaLabel,
  className,
  buttonClassName,
  defaultActivePillClassName = "bg-[#065F46] shadow-xs",
  defaultActiveTextClassName = "text-white",
  inactiveTextClassName = "text-[#374151] hover:text-[#111827]",
  equalWidth = false,
}: AnimatedSegmentedControlProps<T>) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        equalWidth
          ? "grid rounded-2xl border border-[#E2DFD7] bg-white p-1.5"
          : "inline-flex flex-wrap items-center gap-1 rounded-2xl border border-[#E2DFD7] bg-white p-1",
        className,
      )}
      style={
        equalWidth
          ? { gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }
          : undefined
      }
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={cn(
              "relative inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors cursor-pointer sm:text-base",
              active
                ? (opt.activeTextClassName ?? defaultActiveTextClassName)
                : inactiveTextClassName,
              buttonClassName,
            )}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={
                  prefersReducedMotion
                    ? { duration: 0.08 }
                    : { type: "spring", stiffness: 420, damping: 32 }
                }
                className={cn(
                  "absolute inset-0 rounded-[inherit]",
                  opt.activePillClassName ?? defaultActivePillClassName,
                )}
              />
            )}
            <span className="relative z-10 inline-flex items-center justify-center gap-2">
              {opt.icon}
              <span>{opt.label}</span>
              {opt.badge}
            </span>
          </button>
        );
      })}
    </div>
  );
}
