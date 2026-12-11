"use client";

import React from "react";
import {
  AlertOctagon,
  ArrowRight,
  BellRing,
  CheckCircle2,
  Mic,
  UserX,
  Wrench,
} from "lucide-react";
import type { FloorEventParsed, ProductionStage } from "@/types/contracts";
import { formatTimePkt, resolveMediaUrl } from "@/lib/format";

const STAGE_BADGE_STYLES: Record<ProductionStage, string> = {
  CUTTING: "bg-slate-100 text-slate-700 border-slate-200",
  STITCHING: "bg-indigo-50 text-indigo-700 border-indigo-200/80",
  QC: "bg-amber-50 text-amber-800 border-amber-200/80",
  DISPATCH: "bg-emerald-50 text-emerald-700 border-emerald-200/80",
};

interface FloorEventBubbleProps {
  event: FloorEventParsed;
  isRecentLocal?: boolean;
  onImageClick?: (url: string) => void;
}

export function FloorEventBubble({
  event,
  isRecentLocal = false,
  onImageClick,
}: FloorEventBubbleProps) {
  const previewUrl = resolveMediaUrl(event.defectAssessment?.imagePreviewUrl);
  const defect = event.defectAssessment;
  const hasDefect = Boolean(
    defect && defect.severity !== "NONE" && defect.defectQty > 0,
  );
  const hasStageTransition = Boolean(
    event.stageFrom && event.stageTo && event.stageFrom !== event.stageTo,
  );
  const ownerAlerted = Boolean(
    event.machineDown ||
      event.workerAbsent ||
      defect?.severity === "SCRAP",
  );

  const primaryMessage =
    event.rawText?.trim() ||
    event.transcript?.trim() ||
    "Voice / media floor report logged.";
  const showSeparateTranscript = Boolean(
    event.transcript &&
      event.rawText &&
      event.transcript.trim() !== event.rawText.trim(),
  );

  return (
    <div
      className={`animate-fade-up flex flex-col ${
        isRecentLocal ? "items-end" : "items-start"
      }`}
    >
      <div
        className={`w-full max-w-[92%] rounded-2xl border p-3.5 shadow-2xs ${
          isRecentLocal
            ? "rounded-br-md border-emerald-200/90 bg-emerald-50/75"
            : "rounded-bl-md border-slate-200 bg-white"
        }`}
      >
        {/* Meta row: Sender + Station + Time */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-xs font-bold text-slate-900">
              {event.submittedBy}
            </span>
            <span
              className={`shrink-0 rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${STAGE_BADGE_STYLES[event.station]}`}
            >
              {event.station}
            </span>
          </div>
          <span className="shrink-0 font-mono text-[10px] text-slate-400 tabular-nums">
            {formatTimePkt(event.createdAt)}
          </span>
        </div>

        {/* Message body */}
        <p className="mt-2 text-[13px] leading-relaxed text-slate-800">
          {primaryMessage}
        </p>

        {showSeparateTranscript && (
          <div className="mt-2 flex items-start gap-1.5 rounded-lg bg-slate-100/80 px-2.5 py-1.5 text-[11px] text-slate-600">
            <Mic className="mt-0.5 h-3 w-3 shrink-0 text-slate-500" />
            <span>{event.transcript}</span>
          </div>
        )}

        {/* Defect photo thumbnail */}
        {previewUrl && (
          <div className="mt-2.5">
            <button
              type="button"
              onClick={() => onImageClick?.(previewUrl)}
              className="group relative block overflow-hidden rounded-xl border border-slate-200 bg-slate-100 focus:outline-none cursor-pointer"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewUrl}
                alt={`Defect photo for ${event.orderCode ?? "floor report"}`}
                className="h-32 w-full max-w-[240px] object-cover transition-transform duration-200 group-hover:scale-[1.02]"
              />
              {defect?.defectType && (
                <span className="absolute bottom-1.5 left-1.5 rounded-md bg-slate-900/80 px-2 py-0.5 font-mono text-[10px] font-medium text-white backdrop-blur-xs">
                  {defect.defectType.replace(/_/g, " ")}
                </span>
              )}
            </button>
          </div>
        )}

        {/* Compact AI Parsed Verification Chips */}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-slate-200/70 pt-2">
          {event.orderCode && (
            <span className="rounded-md bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
              {event.orderCode}
            </span>
          )}

          {event.goodQty > 0 && (
            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 tabular-nums">
              <CheckCircle2 className="h-3 w-3" />+{event.goodQty} pcs
            </span>
          )}

          {hasStageTransition && (
            <span className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-700">
              {event.stageFrom}
              <ArrowRight className="h-2.5 w-2.5" />
              {event.stageTo}
            </span>
          )}

          {hasDefect && defect && (
            <span
              className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                defect.severity === "SCRAP"
                  ? "border-rose-200 bg-rose-50 text-rose-700"
                  : "border-amber-200 bg-amber-50 text-amber-800"
              }`}
            >
              <AlertOctagon className="h-3 w-3" />
              {defect.defectQty} {defect.severity}
            </span>
          )}

          {event.machineDown && (
            <span className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
              <Wrench className="h-3 w-3" />
              Machine Down
            </span>
          )}

          {event.workerAbsent && (
            <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
              <UserX className="h-3 w-3" />
              {event.workerName ? `${event.workerName} Absent` : "Worker Absent"}
            </span>
          )}

          {ownerAlerted && (
            <span className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-100/70 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
              <BellRing className="h-3 w-3" />
              Owner Alerted
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
