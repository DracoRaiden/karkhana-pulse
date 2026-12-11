"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { ArrowRight, Smartphone } from "lucide-react";
import { LandingBackdrop } from "@/components/landing/LandingBackdrop";

export function LaunchCtaSection() {
  const [floorUrl, setFloorUrl] = useState("/floor");

  useEffect(() => {
    if (typeof window !== "undefined") {
      setFloorUrl(`${window.location.origin}/floor`);
    }
  }, []);

  return (
    <section className="relative flex min-h-[100dvh] flex-col justify-between overflow-hidden bg-[#F7F6F2] pt-28 pb-12 sm:pt-36 sm:pb-14 lg:pt-44 lg:pb-16">
      <LandingBackdrop variant="cta" />
      <div className="relative z-10 mx-auto flex w-full max-w-[1200px] flex-1 flex-col justify-between px-4 sm:px-6 lg:px-8">
        <div className="my-auto overflow-hidden rounded-3xl bg-[#065F46] p-7 text-white shadow-xl shadow-[#065F46]/15 sm:p-12 lg:p-14">
          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
            {/* Left Headline & CTAs */}
            <div className="lg:col-span-8">
              <h2 className="text-[32px] leading-tight font-extrabold tracking-tight text-white sm:text-[40px]">
                Ready to run the live factory?
              </h2>
              <p className="mt-3 text-base leading-relaxed text-[#A7F3D0]">
                Pre-loaded with synthetic Al-Faisal workshop data. Zero signup.
              </p>

              <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
                <Link
                  href="/owner?tour=start"
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-6 text-base font-bold text-[#065F46] shadow-sm transition-colors hover:bg-[#ECFDF5]"
                >
                  <span>Open Owner Control Room</span>
                  <ArrowRight className="h-5 w-5" />
                </Link>

                <Link
                  href="/floor"
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/30 bg-white/10 px-6 text-base font-semibold text-white transition-colors hover:bg-white/20"
                >
                  <Smartphone className="h-5 w-5 text-[#A7F3D0]" />
                  <span>Open Floor App</span>
                </Link>
              </div>
            </div>

            {/* Right Scannable Phone QR Card */}
            <div className="flex justify-center lg:col-span-4 lg:justify-end">
              <div className="flex w-full max-w-[236px] flex-col items-center rounded-2xl bg-white p-5 text-center text-[#111827] shadow-lg">
                <div className="rounded-xl border border-[#E2DFD7] bg-white p-2">
                  <QRCodeSVG
                    value={floorUrl}
                    size={156}
                    level="M"
                    bgColor="#FFFFFF"
                    fgColor="#111827"
                  />
                </div>
                <p className="mt-3.5 text-base font-bold text-[#111827]">
                  Scan to test Floor Phone
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Minimal Footer Bar */}
        <footer className="mt-20 flex flex-col items-center justify-between gap-3 border-t border-[#E2DFD7] pt-7 text-sm font-medium text-[#4B5563] sm:mt-28 sm:flex-row">
          <span>
            <strong className="text-[#111827]">Karkhana Pulse</strong> ·
            Synthetic Demo Data · AWSome Build Hackathon 1.0
          </span>
          <div className="flex items-center gap-6">
            <Link
              href="/owner?tour=start"
              className="inline-flex min-h-12 items-center text-[#374151] hover:text-[#065F46]"
            >
              Owner Board
            </Link>
            <Link
              href="/floor"
              className="inline-flex min-h-12 items-center text-[#374151] hover:text-[#065F46]"
            >
              Floor Phone
            </Link>
          </div>
        </footer>
      </div>
    </section>
  );
}
