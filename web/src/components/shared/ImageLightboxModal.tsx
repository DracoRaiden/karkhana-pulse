"use client";

import React, { useEffect } from "react";
import { X } from "lucide-react";

interface ImageLightboxModalProps {
  imageUrl: string | null;
  caption?: string;
  onClose: () => void;
}

export function ImageLightboxModal({
  imageUrl,
  caption,
  onClose,
}: ImageLightboxModalProps) {
  useEffect(() => {
    if (!imageUrl) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [imageUrl, onClose]);

  if (!imageUrl) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/80 p-4 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Full-size defect photo preview"
    >
      <div
        className="animate-fade-up relative w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-700/60 bg-slate-950 p-2 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-3.5 right-3.5 z-10 rounded-full bg-slate-900/85 p-2 text-white ring-1 ring-white/20 transition-colors hover:bg-slate-800 cursor-pointer"
          aria-label="Close image preview"
        >
          <X className="h-4 w-4" />
        </button>

        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={imageUrl}
          alt={caption || "Floor defect inspection preview"}
          className="max-h-[78vh] w-full rounded-xl bg-slate-900 object-contain"
        />

        {caption && (
          <p className="px-3 py-2 text-center text-xs font-medium text-slate-200">
            {caption}
          </p>
        )}
      </div>
    </div>
  );
}
