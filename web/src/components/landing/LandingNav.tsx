"use client";

import React from "react";
import Link from "next/link";
import { Activity, ArrowRight } from "lucide-react";

const NAV_LINKS = [
  { href: "#try-it", label: "Try It" },
  { href: "#before-after", label: "Before / After" },
  { href: "#features", label: "Features" },
] as const;

export function LandingNav() {
  return (
    <header className="sticky top-0 z-40 border-b border-[#E2DFD7] bg-[#F7F6F2]/92 backdrop-blur-md">
      <div className="mx-auto flex h-18 max-w-[1200px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="group flex min-h-12 shrink-0 items-center gap-2.5 focus:outline-none"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#065F46] text-white shadow-xs transition-transform group-hover:scale-[1.03]">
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
              className="inline-flex min-h-12 items-center text-base font-medium text-[#374151] transition-colors hover:text-[#065F46]"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <Link
          href="/owner?tour=start"
          className="inline-flex min-h-12 shrink-0 items-center gap-1.5 rounded-xl bg-[#065F46] px-4 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#047857] sm:px-5 sm:text-base"
        >
          <span>Open Live App</span>
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </header>
  );
}
