"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import { QRCodeSVG } from "qrcode.react";
import { ArrowRight, Smartphone } from "lucide-react";
import { LandingBackdrop } from "@/components/landing/LandingBackdrop";
import { MagneticButton } from "@/components/motion/MagneticButton";
import { SpotlightTiltCard } from "@/components/motion/SpotlightTiltCard";

export function LaunchCtaSection() {
  const prefersReducedMotion = useReducedMotion();
  const [floorUrl, setFloorUrl] = useState("/floor");

  useEffect(() => {
    if (typeof window !== "undefined") {
      setFloorUrl(`${window.location.origin}/floor`);
    }
  }, []);

  return (
    <section className="relative flex min-h-[100dvh] flex-col justify-between overflow-x-clip bg-[#F7F6F2]/85 pt-28 pb-12 sm:pt-36 sm:pb-14 lg:pt-44 lg:pb-16">
      <LandingBackdrop variant="cta" />
      <div className="relative z-10 mx-auto flex w-full max-w-[1200px] flex-1 flex-col justify-between px-4 sm:px-6 lg:px-8">
        {/* Scroll-Triggered Scale/Reveal Entrance CTA Container */}
        <motion.div
          initial={
            prefersReducedMotion
              ? { opacity: 1 }
              : { opacity: 0, scale: 0.97, y: 20 }
          }
          whileInView={{ opacity: 1, scale: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          className="relative my-auto overflow-hidden rounded-3xl bg-[#065F46] p-7 text-white shadow-xl shadow-[#065F46]/15 sm:p-12 lg:p-14"
        >
          {/* Subtle ambient emerald sheen drift inside the #065F46 container */}
          <div
            aria-hidden="true"
            className="animate-cta-sheen pointer-events-none absolute -top-24 -left-16 h-[380px] w-[460px] rounded-full blur-3xl"
            style={{
              background:
                "radial-gradient(circle, rgba(167, 243, 208, 0.26) 0%, rgba(16, 185, 129, 0.08) 55%, transparent 75%)",
            }}
          />
          <div
            aria-hidden="true"
            className="animate-cta-sheen pointer-events-none absolute -right-20 -bottom-24 h-[340px] w-[420px] rounded-full blur-3xl"
            style={{
              animationDelay: "-7s",
              background:
                "radial-gradient(circle, rgba(16, 185, 129, 0.22) 0%, transparent 72%)",
            }}
          />

          <div className="relative z-10 grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
            {/* Left Headline & CTAs */}
            <div className="lg:col-span-8">
              <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3.5 py-1 font-mono text-sm font-semibold text-[#A7F3D0]">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full bg-[#A7F3D0]"
                />
                <span>Powered by AWS</span>
              </span>
              <h2 className="mt-4 text-[32px] leading-tight font-extrabold tracking-tight text-white sm:text-[40px]">
                Ready to run the live factory?
              </h2>
              <p className="mt-3 text-base leading-relaxed text-[#A7F3D0]">
                Pre-loaded with synthetic Al-Faisal workshop data. Zero signup.
              </p>

              <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
                <MagneticButton
                  href="/owner"
                  sheenClassName="via-[#065F46]/15"
                  className="min-h-12 w-full items-center justify-center rounded-xl bg-white px-6 text-base font-bold text-[#065F46] shadow-sm transition-colors hover:bg-[#ECFDF5] sm:w-auto"
                >
                  <span>Open Management Panel</span>
                  <ArrowRight className="kp-mag-arrow h-5 w-5" />
                </MagneticButton>

                <motion.div
                  whileHover={prefersReducedMotion ? undefined : { y: -2 }}
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                  className="flex"
                >
                  <Link
                    href="/floor"
                    className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-white/30 bg-white/10 px-6 text-base font-semibold text-white transition-colors hover:bg-white/20 sm:w-auto"
                  >
                    <Smartphone className="h-5 w-5 text-[#A7F3D0]" />
                    <span>Open Karigar App</span>
                  </Link>
                </motion.div>
              </div>
            </div>

            {/* Right Scannable Phone QR Card with 3D Cursor Tilt & Animated Corner Scanner Brackets */}
            <div className="flex justify-center lg:col-span-4 lg:justify-end">
              <SpotlightTiltCard
                spotlightColor="rgba(6, 95, 70, 0.1)"
                borderGlowColor="rgba(167, 243, 208, 0.65)"
                className="w-full max-w-[244px] rounded-2xl border border-white/25 bg-white p-5 text-center text-[#111827] shadow-lg"
              >
                <div className="flex flex-col items-center">
                  <div className="relative rounded-xl border border-[#E2DFD7] bg-white p-2.5">
                    {/* Animated pulsing corner scanner brackets */}
                    <motion.span
                      aria-hidden="true"
                      animate={
                        prefersReducedMotion
                          ? undefined
                          : { opacity: [0.45, 1, 0.45] }
                      }
                      transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
                      className="pointer-events-none absolute -top-1 -left-1 h-4 w-4 rounded-tl-md border-t-2 border-l-2 border-[#065F46]"
                    />
                    <motion.span
                      aria-hidden="true"
                      animate={
                        prefersReducedMotion
                          ? undefined
                          : { opacity: [0.45, 1, 0.45] }
                      }
                      transition={{
                        duration: 2.2,
                        delay: 0.3,
                        repeat: Infinity,
                        ease: "easeInOut",
                      }}
                      className="pointer-events-none absolute -top-1 -right-1 h-4 w-4 rounded-tr-md border-t-2 border-r-2 border-[#065F46]"
                    />
                    <motion.span
                      aria-hidden="true"
                      animate={
                        prefersReducedMotion
                          ? undefined
                          : { opacity: [0.45, 1, 0.45] }
                      }
                      transition={{
                        duration: 2.2,
                        delay: 0.6,
                        repeat: Infinity,
                        ease: "easeInOut",
                      }}
                      className="pointer-events-none absolute -bottom-1 -left-1 h-4 w-4 rounded-bl-md border-b-2 border-l-2 border-[#065F46]"
                    />
                    <motion.span
                      aria-hidden="true"
                      animate={
                        prefersReducedMotion
                          ? undefined
                          : { opacity: [0.45, 1, 0.45] }
                      }
                      transition={{
                        duration: 2.2,
                        delay: 0.9,
                        repeat: Infinity,
                        ease: "easeInOut",
                      }}
                      className="pointer-events-none absolute -right-1 -bottom-1 h-4 w-4 rounded-br-md border-r-2 border-b-2 border-[#065F46]"
                    />

                    <QRCodeSVG
                      value={floorUrl}
                      size={156}
                      level="M"
                      bgColor="#FFFFFF"
                      fgColor="#111827"
                    />
                  </div>
                  <p className="mt-3.5 text-base font-bold text-[#111827]">
                    Scan to test Karigar&apos;s Phone
                  </p>
                </div>
              </SpotlightTiltCard>
            </div>
          </div>
        </motion.div>

        {/* Minimal Footer Bar */}
        <footer className="mt-20 flex flex-col items-center justify-between gap-3 border-t border-[#E2DFD7] pt-7 text-sm font-medium text-[#4B5563] sm:mt-28 sm:flex-row">
          <span>
            <strong className="text-[#111827]">Karkhana Pulse</strong> ·
            Synthetic Demo Data · AWSome Build Hackathon 1.0
          </span>
          <div className="flex items-center gap-6">
            <Link
              href="/owner"
              className="inline-flex min-h-12 items-center text-[#374151] transition-colors hover:text-[#065F46]"
            >
              Management Board
            </Link>
            <Link
              href="/floor"
              className="inline-flex min-h-12 items-center text-[#374151] transition-colors hover:text-[#065F46]"
            >
              Karigar&apos;s Phone
            </Link>
          </div>
        </footer>
      </div>
    </section>
  );
}
