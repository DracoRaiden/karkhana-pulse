"use client";

import React from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, CheckCircle2, Mic, Sparkles } from "lucide-react";
import type { FloorEventParsed, FloorEventResponse } from "@/types/contracts";
import { formatTimePkt, resolveMediaUrl } from "@/lib/format";

interface FloorEventBubbleProps {
  event: FloorEventParsed;
  isRecentLocal?: boolean;
  receipt?: FloorEventResponse | null;
  onImageClick?: (url: string) => void;
}

function buildCompactConfirmation(
  event: FloorEventParsed,
  receipt?: FloorEventResponse | null,
): string {
  const defect = event.defectAssessment;
  const hasDefect = Boolean(
    defect && defect.severity !== "NONE" && defect.defectQty > 0,
  );
  const approvalCount = receipt?.createdApprovals.length ?? 0;
  const sentToApprovals =
    approvalCount > 0 ||
    event.machineDown ||
    event.workerAbsent ||
    defect?.severity === "SCRAP";

  let lead = event.orderCode
    ? `Updated ${event.orderCode}`
    : `Logged at ${event.station}`;

  if (event.goodQty > 0 && event.orderCode) {
    lead = `Updated ${event.orderCode} (+${event.goodQty} pcs)`;
  } else if (event.workerAbsent) {
    lead = `Marked ${event.workerName ?? "karigar"} absent`;
  } else if (hasDefect && event.orderCode) {
    lead = `Updated ${event.orderCode} (${defect?.defectQty} defects)`;
  }

  const tail = sentToApprovals
    ? "Sent to Management Approvals"
    : event.goodQty > 0 && (event.workerName || event.submittedBy)
      ? `Credited ${event.workerName ?? event.submittedBy}'s wage`
      : "Synced to Management Board";

  return `${lead} · ${tail}`;
}

export function FloorEventBubble({
  event,
  isRecentLocal = false,
  receipt = null,
  onImageClick,
}: FloorEventBubbleProps) {
  const prefersReducedMotion = useReducedMotion();
  const previewUrl = resolveMediaUrl(event.defectAssessment?.imagePreviewUrl);
  const defect = event.defectAssessment;
  const ownerAlerted = Boolean(
    event.machineDown ||
      event.workerAbsent ||
      defect?.severity === "SCRAP" ||
      (receipt && receipt.createdApprovals.length > 0),
  );

  const primaryMessage =
    event.rawText?.trim() ||
    event.transcript?.trim() ||
    "Voice / media karigar report logged.";
  const showSeparateTranscript = Boolean(
    event.transcript &&
      event.rawText &&
      event.transcript.trim() !== event.rawText.trim(),
  );

  const confirmationText = buildCompactConfirmation(event, receipt);

  return (
    <motion.div
      layout
      initial={
        prefersReducedMotion
          ? { opacity: 0 }
          : {
              opacity: 0,
              y: 10,
              scale: 0.98,
            }
      }
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      className={`flex flex-col ${
        isRecentLocal ? "items-end" : "items-start"
      }`}
    >
      <div
        className={`w-full max-w-[92%] rounded-2xl border p-4 shadow-2xs ${
          isRecentLocal
            ? "rounded-br-md border-[#A7F3D0] bg-[#ECFDF5]"
            : "rounded-bl-md border-[#E2DFD7] bg-white"
        }`}
      >
        {/* Meta row: Sender + Station + Time */}
        <div className="flex items-center justify-between gap-2 text-sm">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate font-semibold text-[#111827]">
              {event.submittedBy}
            </span>
            <span className="shrink-0 font-mono text-sm text-[#4B5563]">
              · {event.station}
            </span>
          </div>
          <span className="shrink-0 font-mono text-sm text-[#4B5563] tabular-nums">
            {formatTimePkt(event.createdAt)}
          </span>
        </div>

        {/* Readable 16px Message Body */}
        <p className="mt-2 text-base leading-relaxed text-[#111827]">
          {primaryMessage}
        </p>

        {showSeparateTranscript && (
          <div className="mt-2 flex items-start gap-2 rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] px-3 py-2 text-sm text-[#374151]">
            <Mic className="mt-0.5 h-4 w-4 shrink-0 text-[#065F46]" />
            <span>{event.transcript}</span>
          </div>
        )}

        {/* Defect photo thumbnail */}
        {previewUrl && (
          <div className="mt-3">
            <button
              type="button"
              onClick={() => onImageClick?.(previewUrl)}
              className="group relative block overflow-hidden rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] focus:outline-none cursor-pointer"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewUrl}
                alt={`Defect photo for ${event.orderCode ?? "karigar report"}`}
                className="h-36 w-full max-w-[260px] object-cover transition-transform duration-200 group-hover:scale-[1.02]"
              />
              {defect?.defectType && (
                <span className="absolute bottom-2 left-2 rounded-lg bg-[#111827]/85 px-2.5 py-0.5 font-mono text-sm font-medium text-white">
                  {defect.defectType.replace(/_/g, " ")}
                </span>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Clean 1-Line Confirmation Card */}
      <div
        className={`mt-1.5 flex w-full max-w-[92%] items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-sm ${
          ownerAlerted
            ? "border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]"
            : "border-[#E2DFD7] bg-white text-[#374151]"
        }`}
      >
        <span className="flex min-w-0 items-center gap-2 truncate font-medium">
          {ownerAlerted ? (
            <Sparkles className="h-4 w-4 shrink-0 text-[#B45309]" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#065F46]" />
          )}
          <span className="truncate">{confirmationText}</span>
        </span>
        <Link
          href="/owner"
          className="inline-flex shrink-0 items-center gap-1 font-semibold text-[#065F46] hover:text-[#047857]"
        >
          <span>Management</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </motion.div>
  );
}
