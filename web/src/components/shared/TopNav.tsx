"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import {
  Activity,
  Check,
  ChevronDown,
  Compass,
  Copy,
  ExternalLink,
  Home,
  LayoutDashboard,
  Menu,
  QrCode,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  X,
} from "lucide-react";
import { useWorkshopSync } from "@/hooks/useWorkshopSync";

export function TopNav() {
  const pathname = usePathname();
  const router = useRouter();
  const { connectionStatus, isResetting, resetDemo, state } = useWorkshopSync();

  const [qrOpen, setQrOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [floorUrl, setFloorUrl] = useState("/floor");
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [justReset, setJustReset] = useState(false);

  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setFloorUrl(`${window.location.origin}/floor`);
    const onOpenFloorQr = () => setQrOpen(true);
    window.addEventListener("karkhana:open-floor-qr", onOpenFloorQr);
    return () => {
      window.removeEventListener("karkhana:open-floor-qr", onOpenFloorQr);
    };
  }, []);

  useEffect(() => {
    setMobileMenuOpen(false);
    setMoreOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!moreOpen) return;
    const onClickOutside = (e: MouseEvent) => {
      if (
        moreMenuRef.current &&
        !moreMenuRef.current.contains(e.target as Node)
      ) {
        setMoreOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMoreOpen(false);
    };
    document.addEventListener("mousedown", onClickOutside);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onClickOutside);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [moreOpen]);

  useEffect(() => {
    if (!qrOpen && !mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setQrOpen(false);
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [qrOpen, mobileMenuOpen]);

  const handleReset = async () => {
    setMoreOpen(false);
    setMobileMenuOpen(false);
    const ok = await resetDemo();
    if (ok) {
      setJustReset(true);
      setTimeout(() => setJustReset(false), 2200);
    }
  };

  const handleGuideMe = () => {
    setMoreOpen(false);
    setMobileMenuOpen(false);
    if (pathname?.startsWith("/owner")) {
      window.dispatchEvent(new CustomEvent("karkhana:open-guide"));
    } else {
      router.push("/owner?tour=start");
    }
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(floorUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Clipboard unavailable on non-HTTPS origin
    }
  };

  const pendingCount = state?.pendingApprovals.length ?? 0;
  const isOwner = pathname?.startsWith("/owner");
  const isFloor = pathname?.startsWith("/floor");

  const statusMeta =
    connectionStatus === "connected"
      ? {
          dotClass: "bg-[#047857]",
          ringClass: "bg-[#10B981]/40",
          label: "Live Sync",
          textClass: "text-[#047857]",
          pillClass: "border-[#A7F3D0] bg-[#ECFDF5]",
        }
      : connectionStatus === "polling"
        ? {
            dotClass: "bg-[#B45309]",
            ringClass: "bg-[#F59E0B]/40",
            label: "Auto-Sync",
            textClass: "text-[#B45309]",
            pillClass: "border-[#FDE68A] bg-[#FEF3C7]",
          }
        : {
            dotClass: "bg-[#B45309] animate-pulse",
            ringClass: "bg-[#F59E0B]/30",
            label: "Syncing",
            textClass: "text-[#B45309]",
            pillClass: "border-[#FDE68A] bg-[#FEF3C7]",
          };

  return (
    <>
      {/* Calm Synthetic Data Micro-Strip */}
      <div className="border-b border-[#E2DFD7] bg-[#EFECE4] px-4 py-1.5 text-center text-sm font-medium text-[#374151]">
        <div className="mx-auto flex max-w-[1400px] items-center justify-center gap-2">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[#065F46]" />
          <span className="truncate">
            Synthetic Demo Data · Al-Faisal Stitching Unit
          </span>
        </div>
      </div>

      {/* Main Operational Header */}
      <header className="sticky top-0 z-40 border-b border-[#E2DFD7] bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/90">
        <div className="mx-auto flex h-16 max-w-[1400px] items-center justify-between gap-3 px-4 sm:px-6">
          {/* Left: Brand Mark */}
          <Link
            href="/"
            className="group flex min-h-12 shrink-0 items-center gap-2.5 focus:outline-none"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#065F46] text-white shadow-xs transition-transform group-hover:scale-[1.03]">
              <Activity className="h-5 w-5 text-[#A7F3D0]" strokeWidth={2.4} />
            </span>
            <span className="text-base font-bold tracking-tight text-[#111827] sm:text-lg">
              Karkhana{" "}
              <span className="font-semibold text-[#065F46]">Pulse</span>
            </span>
          </Link>

          {/* Center: Clean 2-Pill Workspace Switcher (Desktop >= md) */}
          <nav
            aria-label="Workspace switcher"
            className="hidden items-center gap-1 rounded-2xl border border-[#E2DFD7] bg-[#F7F6F2] p-1 md:flex"
          >
            <Link
              href="/owner"
              className={`inline-flex min-h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold transition-all ${
                isOwner
                  ? "bg-white text-[#111827] shadow-xs ring-1 ring-[#E2DFD7]"
                  : "text-[#374151] hover:bg-white/70 hover:text-[#111827]"
              }`}
            >
              <LayoutDashboard className="h-4 w-4 text-[#065F46]" />
              <span>Owner Control</span>
              {pendingCount > 0 && (
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#B45309] px-1.5 font-mono text-xs font-bold text-white tabular-nums">
                  {pendingCount}
                </span>
              )}
            </Link>

            <Link
              href="/floor"
              className={`inline-flex min-h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold transition-all ${
                isFloor
                  ? "bg-white text-[#111827] shadow-xs ring-1 ring-[#E2DFD7]"
                  : "text-[#374151] hover:bg-white/70 hover:text-[#111827]"
              }`}
            >
              <Smartphone className="h-4 w-4 text-[#065F46]" />
              <span>Floor App</span>
            </Link>
          </nav>

          {/* Right: Live Sync + Floor QR + More (Desktop >= md) */}
          <div className="hidden shrink-0 items-center gap-2 md:flex">
            <div
              className={`inline-flex min-h-10 items-center gap-2 rounded-full border px-3.5 text-sm font-semibold ${statusMeta.pillClass} ${statusMeta.textClass}`}
              title={`Real-time sync status: ${connectionStatus}`}
            >
              <span className="relative flex h-2.5 w-2.5">
                {connectionStatus === "connected" && (
                  <span
                    className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${statusMeta.ringClass}`}
                  />
                )}
                <span
                  className={`relative inline-flex h-2.5 w-2.5 rounded-full ${statusMeta.dotClass}`}
                />
              </span>
              <span>{statusMeta.label}</span>
            </div>

            <button
              type="button"
              onClick={() => setQrOpen(true)}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#E2DFD7] bg-white px-3.5 text-sm font-semibold text-[#111827] transition-colors hover:border-[#CFCBC0] hover:bg-[#F7F6F2] cursor-pointer"
            >
              <QrCode className="h-4 w-4 text-[#065F46]" />
              <span>Floor QR</span>
            </button>

            {/* More Utility Dropdown (Guide Me + Reset Demo) */}
            <div ref={moreMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setMoreOpen((v) => !v)}
                aria-expanded={moreOpen}
                aria-haspopup="menu"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#E2DFD7] bg-white px-3.5 text-sm font-semibold text-[#111827] transition-colors hover:border-[#CFCBC0] hover:bg-[#F7F6F2] cursor-pointer"
              >
                <span>More</span>
                <ChevronDown
                  className={`h-4 w-4 text-[#4B5563] transition-transform ${
                    moreOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {moreOpen && (
                <div
                  role="menu"
                  className="animate-fade-up absolute right-0 mt-2 w-56 overflow-hidden rounded-2xl border border-[#E2DFD7] bg-white p-1.5 shadow-xl shadow-[#111827]/10"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleGuideMe}
                    className="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-semibold text-[#111827] transition-colors hover:bg-[#ECFDF5] hover:text-[#065F46] cursor-pointer"
                  >
                    <Compass className="h-4 w-4 text-[#065F46]" />
                    <span>Guide Me (3-Step Tour)</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleReset}
                    disabled={isResetting}
                    className="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-semibold text-[#111827] transition-colors hover:bg-[#F7F6F2] disabled:opacity-60 cursor-pointer"
                  >
                    {justReset ? (
                      <Check className="h-4 w-4 text-[#047857]" />
                    ) : (
                      <RotateCcw
                        className={`h-4 w-4 text-[#4B5563] ${
                          isResetting ? "animate-spin" : ""
                        }`}
                      />
                    )}
                    <span>
                      {justReset
                        ? "Demo Restored"
                        : isResetting
                          ? "Resetting…"
                          : "Reset Demo Data"}
                    </span>
                  </button>

                  <div className="my-1 border-t border-[#E2DFD7]" />

                  <Link
                    href="/"
                    role="menuitem"
                    onClick={() => setMoreOpen(false)}
                    className="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-medium text-[#374151] transition-colors hover:bg-[#F7F6F2] hover:text-[#111827]"
                  >
                    <Home className="h-4 w-4 text-[#4B5563]" />
                    <span>Back to Overview</span>
                  </Link>
                </div>
              )}
            </div>
          </div>

          {/* Mobile Controls (< md): Live Dot + Clean Drawer Button (Zero Wrapping) */}
          <div className="flex items-center gap-2 md:hidden">
            <div
              className={`inline-flex h-10 items-center gap-1.5 rounded-full border px-3 text-sm font-semibold ${statusMeta.pillClass} ${statusMeta.textClass}`}
            >
              <span className={`h-2 w-2 rounded-full ${statusMeta.dotClass}`} />
              <span>{connectionStatus === "connected" ? "Live" : "Sync"}</span>
            </div>

            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-[#E2DFD7] bg-white text-[#111827] transition-colors hover:bg-[#F7F6F2] cursor-pointer"
            >
              <Menu className="h-5 w-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Navigation Drawer (< md) */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#111827]/45 backdrop-blur-[2px] md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile menu"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="animate-drawer-in flex h-full w-full max-w-[320px] flex-col border-l border-[#E2DFD7] bg-[#F7F6F2] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E2DFD7] bg-white px-5 py-4">
              <span className="text-base font-bold text-[#111827]">
                Karkhana Pulse
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close menu"
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-[#374151] hover:bg-[#F7F6F2] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-2 p-4">
              <p className="px-2 pb-1 text-sm font-semibold text-[#4B5563]">
                Switch Workspace
              </p>

              <Link
                href="/owner"
                onClick={() => setMobileMenuOpen(false)}
                className={`flex min-h-12 items-center justify-between rounded-xl border px-4 text-base font-semibold transition-colors ${
                  isOwner
                    ? "border-[#065F46] bg-[#065F46] text-white"
                    : "border-[#E2DFD7] bg-white text-[#111827]"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <LayoutDashboard className="h-5 w-5" />
                  <span>Owner Control</span>
                </span>
                {pendingCount > 0 && (
                  <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-[#B45309] px-2 font-mono text-sm font-bold text-white tabular-nums">
                    {pendingCount}
                  </span>
                )}
              </Link>

              <Link
                href="/floor"
                onClick={() => setMobileMenuOpen(false)}
                className={`flex min-h-12 items-center gap-2.5 rounded-xl border px-4 text-base font-semibold transition-colors ${
                  isFloor
                    ? "border-[#065F46] bg-[#065F46] text-white"
                    : "border-[#E2DFD7] bg-white text-[#111827]"
                }`}
              >
                <Smartphone className="h-5 w-5" />
                <span>Floor Master App</span>
              </Link>

              <div className="my-3 border-t border-[#E2DFD7]" />

              <p className="px-2 pb-1 text-sm font-semibold text-[#4B5563]">
                Demo Controls
              </p>

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setQrOpen(true);
                }}
                className="flex min-h-12 w-full items-center gap-2.5 rounded-xl border border-[#E2DFD7] bg-white px-4 text-left text-base font-semibold text-[#111827] cursor-pointer"
              >
                <QrCode className="h-5 w-5 text-[#065F46]" />
                <span>Show Floor Phone QR</span>
              </button>

              <button
                type="button"
                onClick={handleGuideMe}
                className="flex min-h-12 w-full items-center gap-2.5 rounded-xl border border-[#E2DFD7] bg-white px-4 text-left text-base font-semibold text-[#111827] cursor-pointer"
              >
                <Compass className="h-5 w-5 text-[#065F46]" />
                <span>Guide Me (3-Step Demo)</span>
              </button>

              <button
                type="button"
                onClick={handleReset}
                disabled={isResetting}
                className="flex min-h-12 w-full items-center gap-2.5 rounded-xl border border-[#E2DFD7] bg-white px-4 text-left text-base font-semibold text-[#111827] disabled:opacity-60 cursor-pointer"
              >
                <RotateCcw
                  className={`h-5 w-5 text-[#4B5563] ${
                    isResetting ? "animate-spin" : ""
                  }`}
                />
                <span>
                  {isResetting ? "Resetting Demo…" : "Reset Demo Data"}
                </span>
              </button>

              <Link
                href="/"
                onClick={() => setMobileMenuOpen(false)}
                className="flex min-h-12 w-full items-center gap-2.5 rounded-xl px-4 text-base font-medium text-[#374151] hover:bg-white"
              >
                <Home className="h-5 w-5 text-[#4B5563]" />
                <span>Back to Product Overview</span>
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Floor QR Code Modal */}
      {qrOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="floor-qr-title"
          onClick={() => setQrOpen(false)}
        >
          <div
            className="animate-fade-up w-full max-w-md rounded-2xl border border-[#E2DFD7] bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-[#065F46]">
                  Mobile Floor Access
                </p>
                <h2
                  id="floor-qr-title"
                  className="mt-1 text-xl font-bold tracking-tight text-[#111827]"
                >
                  Open Floor Master on Phone
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setQrOpen(false)}
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-[#4B5563] transition-colors hover:bg-[#F7F6F2] hover:text-[#111827] cursor-pointer"
                aria-label="Close QR modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="mt-2 text-base leading-relaxed text-[#374151]">
              Scan with your phone camera to send Urdu voice notes or defect
              photos directly into the live Owner Production Twin.
            </p>

            <div className="mt-5 flex flex-col items-center rounded-2xl border border-[#E2DFD7] bg-[#F7F6F2] p-6">
              <div className="rounded-2xl bg-white p-4 shadow-xs ring-1 ring-[#E2DFD7]">
                <QRCodeSVG
                  value={floorUrl}
                  size={188}
                  level="M"
                  bgColor="#FFFFFF"
                  fgColor="#111827"
                />
              </div>
              <p className="mt-3 max-w-full truncate font-mono text-sm text-[#4B5563]">
                {floorUrl}
              </p>
            </div>

            <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                onClick={handleCopyUrl}
                className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-[#E2DFD7] bg-white px-4 text-base font-semibold text-[#111827] transition-colors hover:bg-[#F7F6F2] cursor-pointer"
              >
                {copiedUrl ? (
                  <>
                    <Check className="h-4 w-4 text-[#047857]" />
                    <span>Copied link</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4 text-[#4B5563]" />
                    <span>Copy URL</span>
                  </>
                )}
              </button>
              <Link
                href="/floor"
                onClick={() => setQrOpen(false)}
                className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#065F46] px-4 text-base font-semibold text-white transition-colors hover:bg-[#047857]"
              >
                <span>Open /floor</span>
                <ExternalLink className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
