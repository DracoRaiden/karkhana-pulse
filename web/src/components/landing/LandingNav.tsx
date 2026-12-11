"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useMotionValueEvent, useScroll } from "framer-motion";
import { Activity, ArrowRight } from "lucide-react";
import { cn } from "@/lib/cn";
import { ScrollProgressBar } from "@/components/motion/ScrollProgressBar";
import { MagneticButton } from "@/components/motion/MagneticButton";

const NAV_LINKS = [
  { href: "#problem", label: "The Problem" },
  { href: "#try-it", label: "Try It" },
  { href: "#before-after", label: "Before / After" },
  { href: "#features", label: "Features" },
  { href: "#faq", label: "FAQ" },
] as const;

export function LandingNav() {
  const { scrollY } = useScroll();
  const [elevated, setElevated] = useState(false);

  useMotionValueEvent(scrollY, "change", (latest) => {
    const next = latest > 24;
    setElevated((prev) => (prev === next ? prev : next));
  });

  return (
    <header
      className={cn(
        "sticky top-0 z-40 transition-all duration-300",
        elevated
          ? "border-b border-[#E2DFD7] bg-[#F7F6F2]/85 shadow-[0_6px_24px_-12px_rgba(17,24,39,0.12)] backdrop-blur-md"
          : "border-b border-transparent bg-[#F7F6F2]/75 backdrop-blur-xs",
      )}
    >
      <ScrollProgressBar />

      <div className="mx-auto flex h-18 max-w-[1200px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="group flex min-h-12 shrink-0 items-center gap-2.5 focus:outline-none"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#065F46] text-white shadow-xs transition-transform duration-200 group-hover:scale-105 group-active:scale-95">
            <Activity className="h-5 w-5 text-[#A7F3D0]" strokeWidth={2.4} />
          </span>
          <span className="text-lg font-bold tracking-tight text-[#111827]">
            Karkhana <span className="text-[#065F46]">Pulse</span>
          </span>
        </Link>

        <nav
          aria-label="Landing sections"
          className="hidden items-center gap-8 md:flex"
        >
          {NAV_LINKS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="group relative inline-flex min-h-12 items-center text-base font-medium text-[#374151] transition-colors hover:text-[#065F46]"
            >
              <span>{item.label}</span>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute right-0 bottom-2.5 left-0 h-[2px] origin-left scale-x-0 rounded-full bg-[#065F46] transition-transform duration-250 ease-out group-hover:scale-x-100"
              />
            </a>
          ))}
        </nav>

        <MagneticButton
          href="/demo"
          className="min-h-12 shrink-0 items-center rounded-xl bg-[#065F46] px-4 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#047857] sm:px-5 sm:text-base"
        >
          <span>Open Live App</span>
          <ArrowRight className="kp-mag-arrow h-4 w-4" />
        </MagneticButton>
      </div>
    </header>
  );
}
