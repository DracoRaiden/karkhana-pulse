"use client";

import React from "react";

type BackdropVariant = "hero" | "sandbox" | "beforeAfter" | "bento" | "cta";

interface LandingBackdropProps {
  variant: BackdropVariant;
}

export function LandingBackdrop({ variant }: LandingBackdropProps) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden select-none"
    >
      {/* Subtle architectural / textile dot or grid texture */}
      {variant === "hero" || variant === "beforeAfter" || variant === "cta" ? (
        <div
          className="animate-grid-pan absolute inset-0 opacity-65"
          style={{
            backgroundImage:
              "radial-gradient(rgba(6, 95, 70, 0.14) 1px, transparent 1px)",
            backgroundSize: "32px 32px",
            maskImage:
              "radial-gradient(ellipse 82% 76% at 50% 45%, black 35%, transparent 100%)",
            WebkitMaskImage:
              "radial-gradient(ellipse 82% 76% at 50% 45%, black 35%, transparent 100%)",
          }}
        />
      ) : (
        <div
          className="animate-grid-pan absolute inset-0 opacity-50"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(17, 24, 39, 0.045) 1px, transparent 1px), linear-gradient(to bottom, rgba(17, 24, 39, 0.045) 1px, transparent 1px)",
            backgroundSize: "32px 32px",
            maskImage:
              "radial-gradient(ellipse 85% 78% at 50% 50%, black 30%, transparent 100%)",
            WebkitMaskImage:
              "radial-gradient(ellipse 85% 78% at 50% 50%, black 30%, transparent 100%)",
          }}
        />
      )}

      {/* Drifting soft ambient radial glows */}
      {variant === "hero" && (
        <>
          <div
            className="animate-orb-a absolute -top-24 left-[12%] h-[420px] w-[420px] rounded-full blur-3xl"
            style={{
              background:
                "radial-gradient(circle, rgba(16, 185, 129, 0.16) 0%, rgba(6, 95, 70, 0.05) 52%, transparent 75%)",
            }}
          />
          <div
            className="animate-orb-b absolute -right-16 bottom-[4%] h-[400px] w-[400px] rounded-full blur-3xl"
            style={{
              background:
                "radial-gradient(circle, rgba(217, 119, 6, 0.11) 0%, rgba(180, 83, 9, 0.04) 55%, transparent 76%)",
            }}
          />
          <div
            className="animate-orb-a absolute top-[35%] left-1/2 h-[320px] w-[520px] -translate-x-1/2 rounded-full blur-3xl"
            style={{
              background:
                "radial-gradient(circle, rgba(6, 95, 70, 0.08) 0%, transparent 72%)",
            }}
          />

          {/* Delicate animated pulse-thread wave lines */}
          <svg
            className="absolute inset-x-0 top-1/2 h-[300px] w-full -translate-y-1/2 opacity-70"
            viewBox="0 0 1440 300"
            fill="none"
            preserveAspectRatio="none"
          >
            <path
              d="M0 175 C 240 120, 420 230, 720 165 C 1020 100, 1200 205, 1440 145"
              stroke="rgba(6, 95, 70, 0.12)"
              strokeWidth="1.5"
            />
            <path
              d="M0 175 C 240 120, 420 230, 720 165 C 1020 100, 1200 205, 1440 145"
              stroke="rgba(6, 95, 70, 0.42)"
              strokeWidth="2"
              strokeDasharray="120 520"
              strokeLinecap="round"
              className="animate-pulse-line"
            />
            <path
              d="M0 125 C 290 190, 520 75, 820 135 C 1100 195, 1270 95, 1440 130"
              stroke="rgba(180, 83, 9, 0.09)"
              strokeWidth="1.25"
            />
            <path
              d="M0 125 C 290 190, 520 75, 820 135 C 1100 195, 1270 95, 1440 130"
              stroke="rgba(180, 83, 9, 0.30)"
              strokeWidth="1.75"
              strokeDasharray="90 550"
              strokeLinecap="round"
              className="animate-pulse-line"
              style={{ animationDelay: "-4.2s", animationDuration: "11s" }}
            />
          </svg>
        </>
      )}

      {variant === "sandbox" && (
        <>
          <div
            className="animate-orb-b absolute -top-20 right-[8%] h-[380px] w-[380px] rounded-full blur-3xl"
            style={{
              background:
                "radial-gradient(circle, rgba(16, 185, 129, 0.13) 0%, rgba(6, 95, 70, 0.03) 58%, transparent 78%)",
            }}
          />
          <div
            className="animate-orb-a absolute -bottom-24 left-[6%] h-[360px] w-[360px] rounded-full blur-3xl"
            style={{
              background:
                "radial-gradient(circle, rgba(6, 95, 70, 0.10) 0%, transparent 74%)",
            }}
          />
        </>
      )}

      {variant === "beforeAfter" && (
        <>
          <div
            className="animate-orb-a absolute top-[8%] -left-16 h-[380px] w-[380px] rounded-full blur-3xl"
            style={{
              background:
                "radial-gradient(circle, rgba(190, 18, 60, 0.08) 0%, transparent 72%)",
            }}
          />
          <div
            className="animate-orb-b absolute right-[4%] bottom-[6%] h-[400px] w-[400px] rounded-full blur-3xl"
            style={{
              background:
                "radial-gradient(circle, rgba(16, 185, 129, 0.13) 0%, transparent 74%)",
            }}
          />
        </>
      )}

      {variant === "bento" && (
        <>
          <div
            className="animate-orb-a absolute top-[12%] right-[10%] h-[360px] w-[360px] rounded-full blur-3xl"
            style={{
              background:
                "radial-gradient(circle, rgba(16, 185, 129, 0.12) 0%, transparent 74%)",
            }}
          />
          <div
            className="animate-orb-b absolute bottom-[10%] left-[8%] h-[360px] w-[360px] rounded-full blur-3xl"
            style={{
              background:
                "radial-gradient(circle, rgba(217, 119, 6, 0.09) 0%, transparent 74%)",
            }}
          />
        </>
      )}

      {variant === "cta" && (
        <>
          <div
            className="animate-orb-a absolute top-[18%] left-1/2 h-[420px] w-[620px] -translate-x-1/2 rounded-full blur-3xl"
            style={{
              background:
                "radial-gradient(circle, rgba(16, 185, 129, 0.15) 0%, rgba(6, 95, 70, 0.04) 55%, transparent 76%)",
            }}
          />
        </>
      )}
    </div>
  );
}
