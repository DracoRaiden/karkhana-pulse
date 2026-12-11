"use client";

import React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Info,
  X,
  XCircle,
} from "lucide-react";
import { useWorkshopSync, type ToastTone } from "@/hooks/useWorkshopSync";

const TONE_STYLES: Record<
  ToastTone,
  {
    wrapper: string;
    icon: React.ComponentType<{ className?: string }>;
    iconClass: string;
  }
> = {
  success: {
    wrapper: "border-[#A7F3D0] bg-white text-[#111827]",
    icon: CheckCircle2,
    iconClass: "text-[#047857]",
  },
  warning: {
    wrapper: "border-[#FDE68A] bg-white text-[#111827]",
    icon: AlertTriangle,
    iconClass: "text-[#B45309]",
  },
  error: {
    wrapper: "border-[#FECDD3] bg-white text-[#111827]",
    icon: XCircle,
    iconClass: "text-[#BE123C]",
  },
  info: {
    wrapper: "border-[#E2DFD7] bg-white text-[#111827]",
    icon: Info,
    iconClass: "text-[#065F46]",
  },
};

export function ToastViewport() {
  const { toasts, dismissToast } = useWorkshopSync();

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-4 top-16 z-50 flex flex-col gap-2.5 sm:inset-x-auto sm:top-auto sm:right-5 sm:bottom-5 sm:w-[390px]"
    >
      {toasts.map((toast) => {
        const meta = TONE_STYLES[toast.tone];
        const Icon = meta.icon;
        return (
          <div
            key={toast.id}
            role="status"
            className={`animate-fade-up pointer-events-auto flex items-start gap-3 rounded-2xl border p-4 shadow-xl shadow-[#111827]/10 ${meta.wrapper}`}
          >
            <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${meta.iconClass}`} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-[#111827]">{toast.title}</p>
              {toast.description && (
                <p className="mt-1 text-sm leading-relaxed text-[#374151]">
                  {toast.description}
                </p>
              )}
              {toast.action &&
                (toast.action.href ? (
                  <Link
                    href={toast.action.href}
                    onClick={() => dismissToast(toast.id)}
                    className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-[#065F46] hover:text-[#047857]"
                  >
                    <span>{toast.action.label}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      toast.action?.onClick?.();
                      dismissToast(toast.id);
                    }}
                    className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-[#065F46] hover:text-[#047857] cursor-pointer"
                  >
                    <span>{toast.action.label}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                ))}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              className="rounded-lg p-1.5 text-[#4B5563] transition-colors hover:bg-[#F7F6F2] hover:text-[#111827] cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
