"use client";

import React from "react";
import {
  AlertTriangle,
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
    wrapper: "border-emerald-200 bg-white text-slate-900",
    icon: CheckCircle2,
    iconClass: "text-emerald-600",
  },
  warning: {
    wrapper: "border-amber-200 bg-white text-slate-900",
    icon: AlertTriangle,
    iconClass: "text-amber-600",
  },
  error: {
    wrapper: "border-rose-200 bg-white text-slate-900",
    icon: XCircle,
    iconClass: "text-rose-600",
  },
  info: {
    wrapper: "border-slate-200 bg-white text-slate-900",
    icon: Info,
    iconClass: "text-indigo-600",
  },
};

export function ToastViewport() {
  const { toasts, dismissToast } = useWorkshopSync();

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-3 top-20 z-50 flex flex-col gap-2 sm:inset-x-auto sm:top-auto sm:right-5 sm:bottom-5 sm:w-[360px]"
    >
      {toasts.map((toast) => {
        const meta = TONE_STYLES[toast.tone];
        const Icon = meta.icon;
        return (
          <div
            key={toast.id}
            role="status"
            className={`animate-fade-up pointer-events-auto flex items-start gap-3 rounded-xl border p-3.5 shadow-lg shadow-slate-900/5 ${meta.wrapper}`}
          >
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${meta.iconClass}`} />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-slate-900">
                {toast.title}
              </p>
              {toast.description && (
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                  {toast.description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              className="rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
