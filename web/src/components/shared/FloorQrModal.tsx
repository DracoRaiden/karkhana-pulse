"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { Check, Copy, ExternalLink, X } from "lucide-react";

interface FloorQrModalProps {
  open: boolean;
  onClose: () => void;
}

export function FloorQrModal({ open, onClose }: FloorQrModalProps) {
  const [floorUrl, setFloorUrl] = useState("/floor");
  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setFloorUrl(`${window.location.origin}/floor`);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setCopiedUrl(false);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(floorUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Clipboard unavailable on non-HTTPS origin
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="floor-qr-modal-title"
      onClick={onClose}
    >
      <div
        className="animate-fade-up w-full max-w-md rounded-2xl border border-[#E2DFD7] bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-[#065F46]">
              Two-Device Demo
            </p>
            <h2
              id="floor-qr-modal-title"
              className="mt-1 text-xl font-bold tracking-tight text-[#111827]"
            >
              Open Karigar App on your phone
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-[#4B5563] transition-colors hover:bg-[#F7F6F2] hover:text-[#111827] cursor-pointer"
            aria-label="Close QR modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-2 text-base leading-relaxed text-[#374151]">
          Scan with your phone camera to send Urdu voice notes or defect photos
          into this live workshop.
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
            onClick={onClose}
            className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#065F46] px-4 text-base font-semibold text-white transition-colors hover:bg-[#047857]"
          >
            <span>Open Karigar App</span>
            <ExternalLink className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </div>
  );
}
