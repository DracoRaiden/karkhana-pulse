"use client";

import React, { useState } from "react";
import { Factory } from "lucide-react";

interface SafeWorkshopImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

/**
 * Renders local workshop photography with a graceful warm editorial fallback
 * if an image fails to load, ensuring a broken-image icon can never appear.
 */
export function SafeWorkshopImage({
  src,
  alt,
  className = "",
  fallbackLabel = "Al-Faisal Stitching Unit",
}: SafeWorkshopImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#065F46] via-[#047857] to-[#111827] p-6 text-center text-white ${className}`}
      >
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/25">
          <Factory className="h-6 w-6 text-[#A7F3D0]" />
        </span>
        <p className="mt-3 text-base font-semibold tracking-tight">
          {fallbackLabel}
        </p>
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
