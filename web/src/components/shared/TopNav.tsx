"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import {
  Activity,
  Check,
  Copy,
  ExternalLink,
  LayoutDashboard,
  QrCode,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  X,
} from "lucide-react";
import { useWorkshopSync } from "@/hooks/useWorkshopSync";

const NAV_ITEMS = [
  { href: "/", label: "Overview", shortLabel: "Overview", icon: Sparkles },
  {
    href: "/owner",
    label: "Owner Control",
    shortLabel: "Owner",
    icon: LayoutDashboard,
  },
  {
    href: "/floor",
    label: "Floor Master",
    shortLabel: "Floor",
    icon: Smartphone,
  },
] as const;

export function TopNav() {
  const pathname = usePathname();
  const { connectionStatus, isResetting, resetDemo, state } = useWorkshopSync();

  const [qrOpen, setQrOpen] = useState(false);
  const [floorUrl, setFloorUrl] = useState("/floor");
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [justReset, setJustReset] = useState(false);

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
    if (!qrOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setQrOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [qrOpen]);

  const handleReset = async () => {
    const ok = await resetDemo();
    if (ok) {
      setJustReset(true);
      setTimeout(() => setJustReset(false), 2200);
    }
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(floorUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Clipboard unavailable on insecure origin
    }
  };

  const pendingCount = state?.pendingApprovals.length ?? 0;

  const statusMeta =
    connectionStatus === "connected"
      ? {
          dotClass: "bg-emerald-500",
          ringClass: "bg-emerald-400/40",
          label: "Live Sync",
          textClass: "text-emerald-700",
          pillClass: "border-emerald-200/80 bg-emerald-50/70",
        }
      : connectionStatus === "polling"
        ? {
            dotClass: "bg-amber-500",
            ringClass: "bg-amber-400/40",
            label: "Auto-Sync",
            textClass: "text-amber-700",
            pillClass: "border-amber-200/80 bg-amber-50/70",
          }
        : {
            dotClass: "bg-amber-500 animate-pulse",
            ringClass: "bg-amber-400/30",
            label: "Reconnecting",
            textClass: "text-amber-700",
            pillClass: "border-amber-200/80 bg-amber-50/70",
          };

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85">
        <div className="mx-auto flex h-15 max-w-[1440px] items-center justify-between gap-2 px-3 sm:px-6">
          {/* Left: Brand + Responsible Design Synthetic Data Pill */}
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3.5">
            <Link
              href="/"
              className="group flex shrink-0 items-center gap-2.5 focus:outline-none"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white shadow-xs transition-transform group-hover:scale-[1.02]">
                <Activity className="h-4 w-4 text-emerald-400" strokeWidth={2.4} />
              </span>
              <span className="text-[15px] font-bold tracking-tight text-slate-900">
                Karkhana <span className="text-slate-500 font-semibold">Pulse</span>
              </span>
            </Link>

            <div
              className="hidden items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 md:inline-flex"
              title="All workshop records, phone numbers, and PKR ledgers are synthetic demo data."
            >
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-slate-500" />
              <span className="truncate">
                Synthetic Data · Al-Faisal Stitching Unit
              </span>
            </div>
          </div>

          {/* Center: Route Switcher (Desktop) */}
          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-1 rounded-xl border border-slate-200/90 bg-slate-50/90 p-1 lg:flex"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active =
                item.href === "/"
                  ? pathname === "/"
                  : pathname?.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                    active
                      ? "bg-white text-slate-900 shadow-xs ring-1 ring-slate-200/80"
                      : "text-slate-600 hover:bg-white/60 hover:text-slate-900"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                  {item.href === "/owner" && pendingCount > 0 && (
                    <span className="ml-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 font-mono text-[10px] font-bold text-white tabular-nums">
                      {pendingCount}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          {/* Right: Live WS Status + Floor QR + Reset Demo */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <div
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${statusMeta.pillClass} ${statusMeta.textClass}`}
              title={`WebSocket status: ${connectionStatus}`}
            >
              <span className="relative flex h-2 w-2">
                {connectionStatus === "connected" && (
                  <span
                    className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${statusMeta.ringClass}`}
                  />
                )}
                <span
                  className={`relative inline-flex h-2 w-2 rounded-full ${statusMeta.dotClass}`}
                />
              </span>
              <span className="hidden sm:inline">{statusMeta.label}</span>
            </div>

            <button
              type="button"
              onClick={() => setQrOpen(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
              title="Show scannable Floor Master QR code"
            >
              <QrCode className="h-3.5 w-3.5 text-slate-600" />
              <span className="hidden sm:inline">Floor QR</span>
            </button>

            <button
              type="button"
              onClick={handleReset}
              disabled={isResetting}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                justReset
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
              }`}
              title="Restore seed demo state"
            >
              {justReset ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <RotateCcw
                  className={`h-3.5 w-3.5 text-slate-600 ${
                    isResetting ? "animate-spin" : ""
                  }`}
                />
              )}
              <span className="hidden sm:inline">
                {justReset ? "Reset" : isResetting ? "Resetting…" : "Reset Demo"}
              </span>
            </button>
          </div>
        </div>

        {/* Mobile Secondary Strip: Synthetic Data Badge + Compact Route Switcher */}
        <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-3 py-1.5 lg:hidden">
          <div className="flex min-w-0 items-center gap-1 text-[10px] font-medium text-slate-600 md:hidden">
            <ShieldCheck className="h-3 w-3 shrink-0 text-slate-500" />
            <span className="truncate">
              Synthetic Data · Al-Faisal Stitching Unit
            </span>
          </div>
          <nav
            aria-label="Mobile navigation"
            className="ml-auto flex shrink-0 items-center gap-1"
          >
            {NAV_ITEMS.map((item) => {
              const active =
                item.href === "/"
                  ? pathname === "/"
                  : pathname?.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                    active
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-slate-200/70 hover:text-slate-900"
                  }`}
                >
                  <span>{item.shortLabel}</span>
                  {item.href === "/owner" && pendingCount > 0 && (
                    <span className="inline-flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-amber-500 px-1 font-mono text-[9px] font-bold text-white tabular-nums">
                      {pendingCount}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Floor QR Code Modal */}
      {qrOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="floor-qr-title"
          onClick={() => setQrOpen(false)}
        >
          <div
            className="animate-fade-up w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
                  Judge & Floor Access
                </p>
                <h2
                  id="floor-qr-title"
                  className="mt-0.5 text-lg font-bold tracking-tight text-slate-900"
                >
                  Open Floor Master PWA
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setQrOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                aria-label="Close QR modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Scan from any phone to send Roman Urdu voice notes or defect
              photos directly into the live Owner Production Twin.
            </p>

            <div className="mt-5 flex flex-col items-center rounded-xl border border-slate-200 bg-slate-50/70 p-5">
              <div className="rounded-xl bg-white p-3.5 shadow-xs ring-1 ring-slate-200/80">
                <QRCodeSVG
                  value={floorUrl}
                  size={184}
                  level="M"
                  bgColor="#FFFFFF"
                  fgColor="#0F172A"
                />
              </div>
              <p className="mt-3 max-w-full truncate font-mono text-[11px] text-slate-500">
                {floorUrl}
              </p>
            </div>

            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyUrl}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 cursor-pointer"
              >
                {copiedUrl ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    Copied link
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy URL
                  </>
                )}
              </button>
              <Link
                href="/floor"
                onClick={() => setQrOpen(false)}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800"
              >
                <span>Open /floor</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
