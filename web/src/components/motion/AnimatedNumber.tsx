"use client";

import React, { useEffect } from "react";
import {
  motion,
  useReducedMotion,
  useSpring,
  useTransform,
} from "framer-motion";
import { cn } from "@/lib/cn";

export interface AnimatedNumberProps {
  value: number;
  /** Custom formatter (e.g. formatPkr, `(v) => \`\${v.toFixed(2)}m\``). */
  format?: (val: number) => string;
  className?: string;
  stiffness?: number;
  damping?: number;
}

const defaultIntFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
});

function defaultFormat(v: number): string {
  if (!Number.isFinite(v)) return "0";
  return defaultIntFormatter.format(Math.round(v));
}

export function AnimatedNumber({
  value,
  format = defaultFormat,
  className,
  stiffness = 120,
  damping = 22,
}: AnimatedNumberProps) {
  const prefersReducedMotion = useReducedMotion();
  const safeValue = Number.isFinite(value) ? value : 0;

  const spring = useSpring(safeValue, {
    stiffness,
    damping,
    mass: 0.7,
  });

  const display = useTransform(spring, (latest) => format(latest));

  useEffect(() => {
    if (prefersReducedMotion) {
      spring.jump(safeValue);
    } else {
      spring.set(safeValue);
    }
  }, [safeValue, prefersReducedMotion, spring]);

  return (
    <motion.span className={cn("font-mono tabular-nums", className)}>
      {display}
    </motion.span>
  );
}
