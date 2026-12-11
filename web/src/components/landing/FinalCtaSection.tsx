"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { ArrowRight, ShieldCheck, Smartphone } from "lucide-react";

export function FinalCtaSection() {
  const [floorUrl, setFloorUrl] = useState("/floor");

  useEffect(() => {
    if (typeof window !== "undefined") {
      setFloorUrl(`${window.location.origin}/floor`);
    }
  }, []);

  return (
    <section id="live-demo" className="bg-[#F7F6F2] py-20 sm:py-24">
      <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
        <div className="overflow-hidden rounded-3xl bg-[#065F46] p-8 text-white shadow-xl shadow-[#065F46]/15 sm:p-12 lg:p-14">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            {/* Left Copy & CTAs */}
            <div className="lg:col-span-8">
              <p className="text-sm font-semibold uppercase tracking-wider text-[#A7F3D0]">
                Try It Live · 60-Second Guided Experience
              </p>
              <h2 className="font-display mt-3 text-3xl leading-tight font-bold tracking-tight text-white sm:text-4xl lg:text-[44px]">
                Experience Al-Faisal Stitching Unit live right now
              </h2>
              <p className="mt-4 max-w-2xl text-lg leading-relaxed text-[#ECFDF5]/90">
                Launch the guided Owner Control Room to trigger a real machine
                jam, inspect the Ripple Engine math, and approve the recovery
                plan—or scan the QR code to send updates from your phone.
              </p>

              <div className="mt-8 flex flex-col gap-3.5 sm:flex-row">
                <Link
                  href="/owner?tour=start"
                  className="inline-flex min-h-13 items-center justify-center gap-2.5 rounded-xl bg-white px-6 text-base font-bold text-[#065F46] shadow-sm transition-colors hover:bg-[#ECFDF5]"
                >
                  <span>Launch Live Workshop Demo</span>
                  <ArrowRight className="h-5 w-5" />
                </Link>

                <Link
                  href="/floor"
                  className="inline-flex min-h-13 items-center justify-center gap-2.5 rounded-xl border border-white/30 bg-[#047857] px-6 text-base font-semibold text-white transition-colors hover:bg-[#047857]/80"
                >
                  <Smartphone className="h-5 w-5 text-[#A7F3D0]" />
                  <span>Open Floor App Directly</span>
                </Link>
              </div>
            </div>

            {/* Right Scannable Phone QR Card */}
            <div className="flex justify-center lg:col-span-4 lg:justify-end">
              <div className="flex w-full max-w-[260px] flex-col items-center rounded-2xl bg-white p-5 text-center text-[#111827] shadow-lg">
                <div className="rounded-xl border border-[#E2DFD7] bg-white p-2.5">
                  <QRCodeSVG
                    value={floorUrl}
                    size={164}
                    level="M"
                    bgColor="#FFFFFF"
                    fgColor="#111827"
                  />
                </div>
                <p className="mt-3.5 text-base font-bold text-[#111827]">
                  Scan for Floor App
                </p>
                <p className="mt-1 text-sm text-[#4B5563]">
                  Send live Urdu voice notes &amp; photos from your phone
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Calm Editorial Footer */}
        <footer className="mt-10 flex flex-col items-center justify-between gap-4 border-t border-[#E2DFD7] pt-8 text-sm text-[#4B5563] sm:flex-row">
          <div className="flex items-center gap-2 font-medium">
            <ShieldCheck className="h-4 w-4 text-[#065F46]" />
            <span>
              Karkhana Pulse · 100% Synthetic Workshop Data (Al-Faisal Stitching
              Unit)
            </span>
          </div>
          <div className="flex items-center gap-6 font-medium">
            <Link
              href="/owner?tour=start"
              className="text-[#374151] hover:text-[#065F46]"
            >
              Owner Control
            </Link>
            <Link
              href="/floor"
              className="text-[#374151] hover:text-[#065F46]"
            >
              Floor Master App
            </Link>
          </div>
        </footer>
      </div>
    </section>
  );
}
