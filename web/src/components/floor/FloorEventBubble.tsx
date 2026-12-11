"use client";

import React from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  AlertOctagon,
  ArrowRight,
  BellRing,
  CheckCircle2,
  Mic,
  UserX,
  Wrench,
} from "lucide-react";
import type { FloorEventParsed } from "@/types/contracts";
import { formatTimePkt, resolveMediaUrl } from "@/lib/format";

interface FloorEventBubbleProps {
  event: FloorEventParsed;
  isRecentLocal?: boolean;
  onImageClick?: (url: string) => void;
}

interface ParsedChip {
  key: string;
  label: string;
  className: string;
  icon?: React.ComponentType<{ className?: string }>;
}

export function FloorEventBubble({
  event,
  isRecentLocal = false,
  onImageClick,
}: FloorEventBubbleProps) {
  const prefersReducedMotion = useReducedMotion();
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

  // Build up to 3 concise, high-signal 14px chips (zero badge soup)
  const chips: ParsedChip[] = [];
  if (event.orderCode) {
    chips.push({
      key: "order",
      label: event.orderCode,
      className: "bg-[#111827] text-white font-mono font-bold",
    });
  }
  if (hasDefect && defect) {
    chips.push({
      key: "defect",
      label: `${defect.defectQty} ${defect.severity === "SCRAP" ? "Scrap" : "Rework"}`,
      className:
        defect.severity === "SCRAP"
          ? "border border-[#FECDD3] bg-[#FFF1F2] text-[#BE123C] font-semibold"
          : "border border-[#FDE68A] bg-[#FEF3C7] text-[#B45309] font-semibold",
      icon: AlertOctagon,
    });
  } else if (event.goodQty > 0) {
    chips.push({
      key: "good",
      label: `+${event.goodQty} pcs`,
      className:
        "border border-[#A7F3D0] bg-[#ECFDF5] text-[#047857] font-mono font-semibold",
      icon: CheckCircle2,
    });
  }
  if (event.machineDown) {
    chips.push({
      key: "machine",
      label: "Machine Jam",
      className:
        "border border-[#FECDD3] bg-[#FFF1F2] text-[#BE123C] font-semibold",
      icon: Wrench,
    });
  } else if (event.workerAbsent) {
    chips.push({
      key: "absent",
      label: event.workerName ? `${event.workerName} Absent` : "Worker Absent",
      className:
        "border border-[#FDE68A] bg-[#FEF3C7] text-[#B45309] font-semibold",
      icon: UserX,
    });
  } else if (hasStageTransition) {
    chips.push({
      key: "stage",
      label: `${event.stageFrom} → ${event.stageTo}`,
      className:
        "border border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46] font-mono font-semibold",
      icon: ArrowRight,
    });
  } else if (ownerAlerted) {
    chips.push({
      key: "owner",
      label: "Owner Alerted",
      className:
        "border border-[#FDE68A] bg-[#FEF3C7] text-[#B45309] font-semibold",
      icon: BellRing,
    });
  }

  const visibleChips = chips.slice(0, 3);

  return (
    <motion.div
      layout
      initial={
        prefersReducedMotion
          ? { opacity: 0 }
          : {
              opacity: 0,
              y: 14,
              scale: 0.96,
              x: isRecentLocal ? 10 : -10,
            }
      }
      animate={{ opacity: 1, y: 0, scale: 1, x: 0 }}
      transition={{
        type: "spring",
        stiffness: 380,
        damping: 28,
      }}
      className={`flex flex-col ${
        isRecentLocal ? "items-end" : "items-start"
      }`}
    >
      <div
        className={`w-full max-w-[94%] rounded-2xl border p-4 shadow-xs ${
          isRecentLocal
            ? "rounded-br-md border-[#A7F3D0] bg-[#ECFDF5]"
            : "rounded-bl-md border-[#E2DFD7] bg-white"
        }`}
      >
        {/* Meta row: Sender + Station + Time */}
        <div className="flex items-center justify-between gap-2 text-sm">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate font-bold text-[#111827]">
              {event.submittedBy}
            </span>
            <span className="shrink-0 font-mono text-sm font-medium text-[#4B5563]">
              · {event.station}
            </span>
          </div>
          <span className="shrink-0 font-mono text-sm text-[#4B5563] tabular-nums">
            {formatTimePkt(event.createdAt)}
          </span>
        </div>

        {/* Readable 16px Message Body */}
        <p className="mt-2.5 text-base leading-relaxed text-[#111827]">
          {primaryMessage}
        </p>

        {showSeparateTranscript && (
          <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] px-3 py-2 text-sm text-[#374151]">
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
                alt={`Defect photo for ${event.orderCode ?? "floor report"}`}
                className="h-36 w-full max-w-[260px] object-cover transition-transform duration-200 group-hover:scale-[1.02]"
              />
              {defect?.defectType && (
                <span className="absolute bottom-2 left-2 rounded-lg bg-[#111827]/85 px-2.5 py-1 font-mono text-sm font-medium text-white">
                  {defect.defectType.replace(/_/g, " ")}
                </span>
              )}
            </button>
          </div>
        )}

        {/* Max 3 Legible 14px AI Confirmation Chips */}
        {visibleChips.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#E2DFD7]/80 pt-3">
            {visibleChips.map((chip, idx) => {
              const Icon = chip.icon;
              return (
                <motion.span
                  key={chip.key}
                  initial={
                    prefersReducedMotion
                      ? { opacity: 0 }
                      : { opacity: 0, scale: 0.88, y: 4 }
                  }
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  transition={{
                    type: "spring",
                    stiffness: 420,
                    damping: 26,
                    delay: 0.08 + idx * 0.05,
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-sm ${chip.className}`}
                >
                  {Icon && <Icon className="h-4 w-4 shrink-0" />}
                  <span>{chip.label}</span>
                </motion.span>
              );
            })}
          </div>
        )}
      </div>
    </motion.div>
  );
}
