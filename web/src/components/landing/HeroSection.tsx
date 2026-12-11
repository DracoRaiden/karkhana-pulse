"use client";

import React from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowRight,
  BellRing,
  Layers,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from "lucide-react";
import { useWorkshopSync } from "@/hooks/useWorkshopSync";
import { formatPkr } from "@/lib/format";
import { SafeWorkshopImage } from "@/components/shared/SafeWorkshopImage";

export function HeroSection() {
  const { state, loading } = useWorkshopSync();

  const activeOrders = state?.orders.length ?? 6;
  const pkrProtected = state?.pkrSavedToday ?? 12500;
  const pendingApprovals = state?.pendingApprovals.length ?? 0;
  const pkrAtRisk = state?.pkrAtRisk ?? 0;

  return (
    <section className="relative overflow-hidden border-b border-[#E2DFD7] bg-[#F7F6F2] pt-10 pb-16 sm:pt-14 sm:pb-24 lg:pt-20 lg:pb-28">
      <div className="mx-auto grid max-w-[1280px] grid-cols-1 items-center gap-12 px-4 sm:px-6 lg:grid-cols-12 lg:gap-12 lg:px-8">
        {/* Left Column: Editorial Story & CTAs */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="lg:col-span-6"
        >
          <div className="inline-flex items-center gap-2 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-1.5 text-sm font-semibold text-[#065F46]">
            <Sparkles className="h-4 w-4 shrink-0" />
            <span>
              Built for Pakistani Workshops · AWS Bedrock &amp; Step Functions
            </span>
          </div>

          <h1 className="font-display mt-6 text-[40px] leading-[1.08] font-bold tracking-tight text-[#111827] sm:text-5xl lg:text-[56px]">
            Your factory already runs on WhatsApp.{" "}
            <span className="text-[#065F46]">Now it runs on time.</span>
          </h1>

          <p className="mt-6 max-w-xl text-lg leading-relaxed text-[#374151]">
            Floor supervisors keep sending Urdu voice notes and photos. Karkhana
            Pulse turns floor chaos into a live production board, catches costly
            delays early, and puts one-tap decisions in the owner&apos;s hands.
          </p>

          <div className="mt-8 flex flex-col gap-3.5 sm:flex-row sm:items-center">
            <Link
              href="/owner?tour=start"
              className="inline-flex min-h-13 items-center justify-center gap-2.5 rounded-xl bg-[#065F46] px-6 text-base font-semibold text-white shadow-sm transition-colors hover:bg-[#047857]"
            >
              <span>Try Interactive Workshop Demo</span>
              <ArrowRight className="h-5 w-5" />
            </Link>

            <Link
              href="/floor"
              className="inline-flex min-h-13 items-center justify-center gap-2.5 rounded-xl border border-[#CFCBC0] bg-white px-6 text-base font-semibold text-[#111827] transition-colors hover:border-[#065F46] hover:bg-[#ECFDF5]/40"
            >
              <Smartphone className="h-5 w-5 text-[#065F46]" />
              <span>Open Floor Phone View</span>
            </Link>
          </div>

          <p className="mt-5 flex items-center gap-2 text-sm font-medium text-[#4B5563]">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#065F46]" />
            <span>
              No signup required · Pre-loaded with realistic synthetic data
              (Al-Faisal Stitching Unit)
            </span>
          </p>
        </motion.div>

        {/* Right Column: Authentic Workshop Photo + Live Profit Shield Preview Card */}
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
          className="relative lg:col-span-6"
        >
          <div className="relative overflow-hidden rounded-3xl border border-[#E2DFD7] bg-white p-2.5 shadow-xl shadow-[#111827]/8">
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl">
              <SafeWorkshopImage
                src="/images/hero-workshop.jpg"
                alt="Master karigar stitching heavy garment leather and cloth on an industrial sewing machine"
                className="h-full w-full object-cover"
                fallbackLabel="Al-Faisal Stitching Unit · Live Floor"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#111827]/75 via-[#111827]/15 to-transparent" />

              {/* Photo Top Caption */}
              <div className="absolute top-4 left-4 inline-flex items-center gap-2 rounded-full bg-[#111827]/80 px-3.5 py-1.5 text-sm font-medium text-white backdrop-blur-sm">
                <span className="h-2 w-2 rounded-full bg-[#34D399]" />
                <span>Al-Faisal Stitching Unit · Live Twin</span>
              </div>
            </div>

            {/* Live Floating Profit Shield Preview Card (Real API State) */}
            <div className="relative -mt-12 mx-2 rounded-2xl border border-[#E2DFD7] bg-white p-5 shadow-lg shadow-[#111827]/10 sm:mx-4 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-2.5 w-2.5 rounded-full bg-[#047857]" />
                  <span className="text-sm font-bold text-[#065F46]">
                    Live Profit Shield Snapshot
                  </span>
                </div>
                <span className="rounded-full border border-[#E2DFD7] bg-[#F7F6F2] px-3 py-0.5 font-mono text-sm font-semibold text-[#374151]">
                  GET /api/state
                </span>
              </div>

              <dl className="mt-4 grid grid-cols-3 gap-3 border-t border-[#E2DFD7] pt-4">
                <div>
                  <dt className="flex items-center gap-1.5 text-sm font-medium text-[#4B5563]">
                    <Layers className="h-4 w-4 shrink-0 text-[#065F46]" />
                    <span className="truncate">Active Orders</span>
                  </dt>
                  <dd className="mt-1 font-mono text-xl font-bold text-[#111827] tabular-nums sm:text-2xl">
                    {loading && !state ? "—" : activeOrders}
                  </dd>
                </div>

                <div>
                  <dt className="flex items-center gap-1.5 text-sm font-medium text-[#4B5563]">
                    <ShieldCheck className="h-4 w-4 shrink-0 text-[#047857]" />
                    <span className="truncate">Protected</span>
                  </dt>
                  <dd className="mt-1 font-mono text-lg font-bold text-[#047857] tabular-nums sm:text-2xl">
                    {loading && !state ? "—" : formatPkr(pkrProtected)}
                  </dd>
                </div>

                <div>
                  <dt className="flex items-center gap-1.5 text-sm font-medium text-[#4B5563]">
                    <BellRing className="h-4 w-4 shrink-0 text-[#B45309]" />
                    <span className="truncate">Pending</span>
                  </dt>
                  <dd
                    className={`mt-1 font-mono text-xl font-bold tabular-nums sm:text-2xl ${
                      pendingApprovals > 0 ? "text-[#B45309]" : "text-[#111827]"
                    }`}
                  >
                    {loading && !state ? "—" : pendingApprovals}
                  </dd>
                </div>
              </dl>

              {pkrAtRisk > 0 && (
                <div className="mt-3 flex items-center justify-between rounded-xl border border-[#FECDD3] bg-[#FFF1F2] px-3.5 py-2 text-sm font-semibold text-[#BE123C]">
                  <span>Active cutoff penalty risk</span>
                  <span className="font-mono font-bold tabular-nums">
                    {formatPkr(pkrAtRisk)}
                  </span>
                </div>
              )}
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
