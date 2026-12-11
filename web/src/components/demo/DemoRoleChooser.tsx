"use client";

import React, { useState } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Check,
  LayoutDashboard,
  QrCode,
  Smartphone,
} from "lucide-react";
import { SpotlightTiltCard } from "@/components/motion/SpotlightTiltCard";
import { FloorQrModal } from "@/components/shared/FloorQrModal";

const OWNER_BULLETS = [
  "Orders Board",
  "1-Tap Approvals",
  "Wages & Inventory",
] as const;

const FLOOR_BULLETS = [
  "Urdu Voice & Text",
  "Defect Photo Scan",
  "3 Quick Test Scenarios",
] as const;

export function DemoRoleChooser() {
  const prefersReducedMotion = useReducedMotion();
  const [qrOpen, setQrOpen] = useState(false);

  return (
    <div className="flex min-h-[100dvh] flex-col bg-transparent text-[#111827]">
      {/* Minimal Top Bar */}
      <header className="border-b border-[#E2DFD7]/80 bg-[#F7F6F2]/90 backdrop-blur-xs">
        <div className="mx-auto flex h-16 w-full max-w-[960px] items-center justify-between gap-4 px-4 sm:px-6">
          <Link
            href="/"
            className="inline-flex min-h-12 items-center gap-2 rounded-xl px-2 text-base font-medium text-[#374151] transition-colors hover:text-[#111827]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Home</span>
          </Link>

          <Link
            href="/"
            className="flex min-h-12 items-center gap-2.5 focus:outline-none"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#065F46] text-white shadow-xs">
              <Activity className="h-4 w-4 text-[#A7F3D0]" strokeWidth={2.4} />
            </span>
            <span className="text-base font-bold tracking-tight text-[#111827] sm:text-lg">
              Karkhana <span className="text-[#065F46]">Pulse</span>
            </span>
          </Link>

          <div className="hidden w-28 sm:block" aria-hidden="true" />
        </div>
      </header>

      {/* Main Single-Viewport Centered Content */}
      <div className="mx-auto flex w-full max-w-[960px] flex-1 flex-col justify-center px-4 py-10 sm:px-6 sm:py-14">
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
          className="mx-auto max-w-2xl text-center"
        >
          <h1 className="text-[32px] leading-[1.14] font-bold tracking-tight text-[#111827] sm:text-[42px]">
            Choose how you want to try the demo.
          </h1>
          <p className="mt-3 text-base leading-relaxed text-[#374151]">
            Both views share the same live factory. Switch anytime.
          </p>
        </motion.div>

        {/* 2 Large, Airy Role Cards */}
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
          className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2"
        >
          {/* Card 1: Management */}
          <SpotlightTiltCard
            tiltDisabled
            liftY={-5}
            className="flex h-full flex-col rounded-3xl border border-[#E2DFD7] bg-white p-7 shadow-xs sm:p-8"
          >
            <div>
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]">
                <LayoutDashboard className="h-6 w-6" />
              </div>

              <h2 className="mt-5 text-2xl font-bold tracking-tight text-[#111827]">
                Management Panel
              </h2>
              <p className="mt-2.5 text-base leading-relaxed text-[#374151]">
                Track orders, approve rescue plans in 1 tap, and manage karigar
                pay (hisaab) and fabric inventory.
              </p>

              <ul className="mt-6 flex flex-wrap gap-2">
                {OWNER_BULLETS.map((item) => (
                  <li
                    key={item}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#E2DFD7] bg-[#F7F6F2] px-3 py-1.5 text-sm font-medium text-[#374151]"
                  >
                    <Check className="h-3.5 w-3.5 text-[#065F46]" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-8 pt-2">
              <Link
                href="/owner"
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#065F46] px-5 text-base font-semibold text-white shadow-xs transition-colors hover:bg-[#047857]"
              >
                <span>Open Management Panel</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </SpotlightTiltCard>

          {/* Card 2: Karigar */}
          <SpotlightTiltCard
            tiltDisabled
            liftY={-5}
            className="flex h-full flex-col rounded-3xl border border-[#E2DFD7] bg-white p-7 shadow-xs sm:p-8"
          >
            <div>
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#E2DFD7] bg-[#F7F6F2] text-[#111827]">
                <Smartphone className="h-6 w-6" />
              </div>

              <h2 className="mt-5 text-2xl font-bold tracking-tight text-[#111827]">
                Karigar App
              </h2>
              <p className="mt-2.5 text-base leading-relaxed text-[#374151]">
                Report machine jams, send stained fabric photos, or tap a quick
                test scenario like WhatsApp.
              </p>

              <ul className="mt-6 flex flex-wrap gap-2">
                {FLOOR_BULLETS.map((item) => (
                  <li
                    key={item}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#E2DFD7] bg-[#F7F6F2] px-3 py-1.5 text-sm font-medium text-[#374151]"
                  >
                    <Check className="h-3.5 w-3.5 text-[#065F46]" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-8 pt-2">
              <Link
                href="/floor"
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#111827] px-5 text-base font-semibold text-white shadow-xs transition-colors hover:bg-[#1F2937]"
              >
                <span>Open Karigar App</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </SpotlightTiltCard>
        </motion.div>

        {/* Quiet Footer Link */}
        <div className="mt-10 text-center">
          <button
            type="button"
            onClick={() => setQrOpen(true)}
            className="inline-flex min-h-12 items-center gap-2 rounded-xl px-4 text-sm font-medium text-[#4B5563] transition-colors hover:bg-white/70 hover:text-[#111827] cursor-pointer sm:text-base"
          >
            <QrCode className="h-4 w-4 text-[#065F46]" />
            <span>
              Testing on two devices?{" "}
              <strong className="font-semibold text-[#065F46] underline decoration-[#065F46]/35 underline-offset-4">
                Show QR Code for your phone
              </strong>
            </span>
          </button>
        </div>
      </div>

      <FloorQrModal open={qrOpen} onClose={() => setQrOpen(false)} />
    </div>
  );
}
