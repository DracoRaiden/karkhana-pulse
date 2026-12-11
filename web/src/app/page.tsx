"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  Cpu,
  Layers,
  LayoutDashboard,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from "lucide-react";
import { useWorkshopSync } from "@/hooks/useWorkshopSync";
import { formatPkr } from "@/lib/format";

export default function LandingPage() {
  const { state, loading } = useWorkshopSync();
  const [floorUrl, setFloorUrl] = useState("/floor");

  useEffect(() => {
    if (typeof window !== "undefined") {
      setFloorUrl(`${window.location.origin}/floor`);
    }
  }, []);

  const activeOrdersCount = state?.orders.length ?? 6;
  const pkrProtected = state?.pkrSavedToday ?? 12500;
  const pkrAtRisk = state?.pkrAtRisk ?? 0;
  const pendingApprovals = state?.pendingApprovals.length ?? 0;

  return (
    <div className="mx-auto flex w-full max-w-[1360px] flex-col justify-center px-4 py-7 sm:px-6 lg:px-8 lg:py-10">
      {/* Hero Orientation Card */}
      <section className="rounded-2xl border border-slate-200 bg-white px-6 py-8 shadow-xs sm:px-10 sm:py-10">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-semibold text-slate-700">
              <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
              <span>
                AWSome Build Hackathon · Bedrock Nova + Step Functions HITL
              </span>
            </div>

            <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl lg:text-[42px] lg:leading-[1.12]">
              Turn floor voice notes into a{" "}
              <span className="text-emerald-700">live production twin.</span>
            </h1>

            <p className="mt-3.5 max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base">
              WhatsApp-native Digital Production Twin for Pakistani
              micro-factories. Floor staff speak in Urdu; owners get live
              bottlenecks, rupee impact, and one-tap HITL control.
            </p>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row lg:shrink-0">
            <Link
              href="/owner"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 text-sm font-semibold text-white shadow-xs transition-all hover:bg-slate-800"
            >
              <LayoutDashboard className="h-4 w-4 text-emerald-400" />
              <span>Open Owner Control Room</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/floor"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 transition-colors hover:border-slate-400 hover:bg-slate-50"
            >
              <Smartphone className="h-4 w-4 text-slate-600" />
              <span>Open Floor Master App</span>
            </Link>
          </div>
        </div>
      </section>

      {/* Live Proof Strip — 3 Spacious Value Cards */}
      <section
        aria-label="Workshop overview and live proof"
        className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-3"
      >
        {/* Card 1: The Problem */}
        <article className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div>
            <div className="flex items-center justify-between">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-600">
                <AlertTriangle className="h-4 w-4" />
              </span>
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                01 · Context
              </span>
            </div>
            <h2 className="mt-4 text-base font-bold tracking-tight text-slate-900">
              The Problem
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Workshops run on voice notes &amp; clipboards—discovering machine
              jams or fabric stains too late costs buyer penalties.
            </p>
          </div>

          <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
            <span className="rounded-lg bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 ring-1 ring-slate-200/80">
              Zero ERP adoption on floor
            </span>
            <span className="rounded-lg bg-rose-50/80 px-2.5 py-1 text-xs font-medium text-rose-700 ring-1 ring-rose-200/70">
              Export cutoff penalties
            </span>
          </div>
        </article>

        {/* Card 2: The Agentic Solution */}
        <article className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div>
            <div className="flex items-center justify-between">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-600">
                <Cpu className="h-4 w-4" />
              </span>
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                02 · Architecture
              </span>
            </div>
            <h2 className="mt-4 text-base font-bold tracking-tight text-slate-900">
              The Agentic Solution
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Multimodal voice &amp; defect-photo intake + deterministic Ripple
              Engine + AWS Step Functions human-in-the-loop gates.
            </p>
          </div>

          <div className="mt-5 grid grid-cols-3 gap-1.5 border-t border-slate-100 pt-4 text-center">
            <div className="rounded-lg bg-slate-50 px-2 py-1.5 ring-1 ring-slate-200/70">
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                Intake
              </p>
              <p className="mt-0.5 text-[11px] font-semibold text-slate-800">
                Urdu + Photo
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 px-2 py-1.5 ring-1 ring-slate-200/70">
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                Math Truth
              </p>
              <p className="mt-0.5 text-[11px] font-semibold text-slate-800">
                Ripple Engine
              </p>
            </div>
            <div className="rounded-lg bg-emerald-50/70 px-2 py-1.5 ring-1 ring-emerald-200/70">
              <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-700">
                Control
              </p>
              <p className="mt-0.5 text-[11px] font-semibold text-emerald-900">
                Owner HITL
              </p>
            </div>
          </div>
        </article>

        {/* Card 3: Live Workshop Snapshot + Judge QR */}
        <article className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
                  Live Workshop Snapshot
                </span>
              </div>
              <h2 className="mt-2 text-base font-bold tracking-tight text-slate-900">
                Al-Faisal Stitching Unit
              </h2>

              <dl className="mt-3.5 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <dt className="flex items-center gap-1.5 text-slate-500">
                    <Layers className="h-3.5 w-3.5 text-slate-400" />
                    Active Orders
                  </dt>
                  <dd className="font-mono font-bold text-slate-900 tabular-nums">
                    {loading && !state ? "—" : activeOrdersCount}
                  </dd>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <dt className="flex items-center gap-1.5 text-slate-500">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                    PKR Protected Today
                  </dt>
                  <dd className="font-mono font-bold text-emerald-700 tabular-nums">
                    {loading && !state ? "—" : formatPkr(pkrProtected)}
                  </dd>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <dt className="flex items-center gap-1.5 text-slate-500">
                    <BellRing className="h-3.5 w-3.5 text-amber-500" />
                    Pending Approvals
                  </dt>
                  <dd
                    className={`font-mono font-bold tabular-nums ${
                      pendingApprovals > 0
                        ? "text-amber-700"
                        : "text-slate-700"
                    }`}
                  >
                    {loading && !state ? "—" : pendingApprovals}
                    {pkrAtRisk > 0 && (
                      <span className="ml-1.5 text-[10px] font-semibold text-rose-600">
                        ({formatPkr(pkrAtRisk)} at risk)
                      </span>
                    )}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Inline Scannable QR Code for Judges */}
            <div className="flex shrink-0 flex-col items-center rounded-xl border border-slate-200 bg-slate-50/80 p-2.5">
              <div className="rounded-lg bg-white p-1.5 ring-1 ring-slate-200/70">
                <QRCodeSVG
                  value={floorUrl}
                  size={86}
                  level="M"
                  bgColor="#FFFFFF"
                  fgColor="#0F172A"
                />
              </div>
              <span className="mt-1.5 text-[10px] font-semibold text-slate-600">
                Scan for /floor
              </span>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3.5 text-xs">
            <span className="text-slate-500">
              Try sending a floor update live on your phone
            </span>
            <Link
              href="/floor"
              className="inline-flex items-center gap-1 font-semibold text-slate-900 hover:text-emerald-700"
            >
              Launch
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </article>
      </section>
    </div>
  );
}
