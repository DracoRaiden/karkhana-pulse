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
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#111827]/80 p-4 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Full-size defect photo preview"
    >
      <div
        className="animate-fade-up relative w-full max-w-2xl overflow-hidden rounded-2xl border border-white/15 bg-[#111827] p-3 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 z-10 inline-flex h-11 w-11 items-center justify-center rounded-full bg-[#111827]/85 text-white ring-1 ring-white/25 transition-colors hover:bg-[#1F2937] cursor-pointer"
          aria-label="Close image preview"
        >
          <X className="h-5 w-5" />
        </button>

        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={imageUrl}
          alt={caption || "Karigar defect inspection preview"}
          className="max-h-[78vh] w-full rounded-xl bg-black/40 object-contain"
        />

        {caption && (
          <p className="px-3 py-2.5 text-center text-sm font-medium text-[#F7F6F2]">
            {caption}
          </p>
        )}
      </div>
    </div>
  );
}
