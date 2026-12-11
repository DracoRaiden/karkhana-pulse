"use client";

import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  Check,
  CheckCircle2,
  Cpu,
  Edit3,
  ExternalLink,
  Loader2,
  Mail,
  PackagePlus,
  Users,
  Wallet,
  X,
  XCircle,
  ZoomIn,
} from "lucide-react";
import type {
  ApprovalActionType,
  ApprovalCard,
  ApprovalDecision,
  ApprovalDecisionRequest,
} from "@/types/contracts";
import {
  formatPkr,
  formatTimePkt,
  resolveMediaUrl,
  truncateExecutionArn,
} from "@/lib/format";
import {
  AnimatedSegmentedControl,
  type SegmentedOption,
} from "@/components/motion/AnimatedSegmentedControl";

const DRAFT_LANG_OPTIONS: readonly SegmentedOption<"romanUrdu" | "en">[] = [
  { value: "romanUrdu", label: "Roman Urdu" },
  { value: "en", label: "English" },
];

const ACTION_TYPE_META: Record<
  ApprovalActionType,
  {
    label: string;
    badgeClass: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  OVERTIME_REASSIGN: {
    label: "Overtime & Reassign",
    badgeClass: "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]",
    icon: Users,
  },
  SUPPLIER_PO: {
    label: "Supplier PO",
    badgeClass: "border-[#FDE68A] bg-[#FEF3C7] text-[#B45309]",
    icon: PackagePlus,
  },
  BUYER_DELAY_NOTICE: {
    label: "Buyer Notice",
    badgeClass: "border-[#FECDD3] bg-[#FFF1F2] text-[#BE123C]",
    icon: Mail,
  },
  WORKER_WAGE_REVIEW: {
    label: "Wage Review",
    badgeClass: "border-[#E2DFD7] bg-[#F7F6F2] text-[#374151]",
    icon: Wallet,
  },
};

interface ApprovalCardItemProps {
  card: ApprovalCard;
  highlighted?: boolean;
  onDecide?: (
    approvalId: string,
    req: ApprovalDecisionRequest,
  ) => Promise<void>;
  onOpenAwsAudit?: (card: ApprovalCard) => void;
  onImageClick?: (url: string, caption?: string) => void;
}

export function ApprovalCardItem({
  card,
  highlighted = false,
  onDecide,
  onOpenAwsAudit,
  onImageClick,
}: ApprovalCardItemProps) {
  const prefersReducedMotion = useReducedMotion();
  const [lang, setLang] = useState<"en" | "romanUrdu">("romanUrdu");
  const [isEditing, setIsEditing] = useState(false);
  const [editedText, setEditedText] = useState(card.draftMessageRomanUrdu);
  const [submittingDecision, setSubmittingDecision] =
    useState<ApprovalDecision | null>(null);
  const cardRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (highlighted && cardRef.current) {
      cardRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [highlighted]);

  const actionMeta = ACTION_TYPE_META[card.actionType];
  const ActionIcon = actionMeta.icon;
  const isPending = card.status === "PENDING";
  const showRupeeStrip =
    card.fixCostPkr > 0 || card.pkrProtected > 0 || card.netPkrSaved !== 0;
  const previewUrl = resolveMediaUrl(card.imagePreviewUrl);
  const arnLabel = truncateExecutionArn(card.stepFunctionExecutionArn);

  const activeDraft =
    lang === "en" ? card.draftMessageEn : card.draftMessageRomanUrdu;

  const handleSwitchLang = (nextLang: "en" | "romanUrdu") => {
    setLang(nextLang);
    if (!isEditing) {
      setEditedText(
        nextLang === "en" ? card.draftMessageEn : card.draftMessageRomanUrdu,
      );
    }
  };

  const handleToggleEdit = () => {
    if (!isEditing) {
      setEditedText(activeDraft);
      setIsEditing(true);
    } else {
      setIsEditing(false);
    }
  };

  const handleAction = async (decision: ApprovalDecision) => {
    if (!onDecide || submittingDecision !== null || !isPending) return;
    setSubmittingDecision(decision);
    try {
      const payload: ApprovalDecisionRequest =
        decision === "EDIT_APPROVE"
          ? {
              decision: "EDIT_APPROVE",
              editedMessage: editedText.trim() || activeDraft,
            }
          : { decision };
      await onDecide(card.approvalId, payload);
    } finally {
      setSubmittingDecision(null);
    }
  };

  const resolvedBadge =
    card.status === "APPROVED"
      ? {
          label: "Approved",
          cls: "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]",
          icon: CheckCircle2,
        }
      : card.status === "EDITED_APPROVED"
        ? {
            label: "Edited & Approved",
            cls: "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]",
            icon: CheckCircle2,
          }
        : {
            label: "Rejected",
            cls: "border-[#E2DFD7] bg-[#F7F6F2] text-[#4B5563]",
            icon: XCircle,
          };
  const ResolvedIcon = resolvedBadge.icon;

  return (
    <article
      ref={cardRef}
      className={`rounded-2xl border bg-white p-5 shadow-xs transition-all ${
        highlighted
          ? "border-[#B45309] ring-2 ring-[#B45309]/25"
          : "border-[#E2DFD7]"
      }`}
    >
      {/* Top Row: Action Type + Order Code */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-sm font-semibold ${actionMeta.badgeClass}`}
          >
            <ActionIcon className="h-4 w-4" />
            <span>{actionMeta.label}</span>
          </span>
          {card.orderCode && (
            <span className="rounded-lg bg-[#111827] px-2.5 py-1 font-mono text-sm font-bold text-white">
              {card.orderCode}
            </span>
          )}
        </div>

        {isPending ? (
          <span className="font-mono text-sm text-[#4B5563] tabular-nums">
            {formatTimePkt(card.createdAt)}
          </span>
        ) : (
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 text-sm font-semibold ${resolvedBadge.cls}`}
          >
            <ResolvedIcon className="h-4 w-4" />
            <span>{resolvedBadge.label}</span>
          </span>
        )}
      </div>

      {/* Title & Summary */}
      <h3 className="mt-3 text-lg font-bold leading-snug text-[#111827]">
        {card.title}
      </h3>
      <p className="mt-1.5 text-base leading-relaxed text-[#374151]">
        {card.contextSummary}
      </p>

      {/* Rupee Impact Strip */}
      {showRupeeStrip && (
        <div className="mt-4 grid grid-cols-3 divide-x divide-[#E2DFD7] rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] py-3 text-center">
          <div className="min-w-0 px-2">
            <p className="text-sm font-medium text-[#4B5563]">Fix Cost</p>
            <p className="mt-0.5 truncate font-mono text-sm font-bold text-[#111827] tabular-nums sm:text-base">
              {formatPkr(card.fixCostPkr)}
            </p>
          </div>
          <div className="min-w-0 px-2">
            <p className="text-sm font-medium text-[#4B5563]">Protected</p>
            <p className="mt-0.5 truncate font-mono text-sm font-bold text-[#111827] tabular-nums sm:text-base">
              {formatPkr(card.pkrProtected)}
            </p>
          </div>
          <div className="min-w-0 px-2">
            <p className="text-sm font-semibold text-[#047857]">Net Saved</p>
            <p
              className={`mt-0.5 truncate font-mono text-sm font-extrabold tabular-nums sm:text-base ${
                card.netPkrSaved > 0 ? "text-[#047857]" : "text-[#374151]"
              }`}
            >
              {formatPkr(card.netPkrSaved)}
            </p>
          </div>
        </div>
      )}

      {/* Uploaded Defect Photo Preview */}
      {previewUrl && (
        <button
          type="button"
          onClick={() =>
            onImageClick?.(
              previewUrl,
              `Defect evidence · ${card.orderCode ?? card.approvalId}`,
            )
          }
          className="group mt-4 flex w-full items-center gap-3.5 rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] p-2.5 text-left transition-colors hover:border-[#065F46]/40 cursor-pointer"
        >
          <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-[#E2DFD7]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewUrl}
              alt={`Evidence for ${card.orderCode ?? card.approvalId}`}
              className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
            />
            <span className="absolute right-1 bottom-1 rounded bg-[#111827]/80 p-1 text-white">
              <ZoomIn className="h-3.5 w-3.5" />
            </span>
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-[#111827]">
              Floor Defect Evidence Attached
            </p>
            <p className="mt-0.5 text-sm text-[#4B5563]">
              Tap to inspect full-size photo
            </p>
          </div>
        </button>
      )}

      {/* Bilingual Draft Viewer & Inline Editor */}
      <div className="mt-4 rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <AnimatedSegmentedControl
            options={DRAFT_LANG_OPTIONS}
            value={lang}
            onChange={handleSwitchLang}
            layoutId={`approval-lang-pill-${card.approvalId}`}
            ariaLabel="Draft language"
            className="rounded-xl border border-[#E2DFD7] bg-white p-1"
            buttonClassName="min-h-9 rounded-lg px-3 py-1 text-sm font-semibold"
          />

          {isPending && (
            <button
              type="button"
              onClick={handleToggleEdit}
              disabled={submittingDecision !== null}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-[#065F46] transition-colors hover:bg-[#ECFDF5] cursor-pointer disabled:opacity-50"
            >
              {isEditing ? (
                <>
                  <X className="h-4 w-4" />
                  <span>Cancel</span>
                </>
              ) : (
                <>
                  <Edit3 className="h-4 w-4" />
                  <span>Edit draft</span>
                </>
              )}
            </button>
          )}
        </div>

        {isEditing && isPending ? (
          <textarea
            rows={4}
            value={editedText}
            onChange={(e) => setEditedText(e.target.value)}
            className="mt-3 w-full resize-none rounded-xl border border-[#065F46] bg-white p-3 text-base leading-relaxed text-[#111827] focus:outline-none"
          />
        ) : (
          <AnimatePresence mode="wait">
            <motion.p
              key={lang}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
              className="mt-3 whitespace-pre-wrap text-base leading-relaxed text-[#111827]"
            >
              {activeDraft}
            </motion.p>
          </AnimatePresence>
        )}
      </div>

      {/* Action Footer (Pending Cards Only) */}
      {isPending && (
        <div className="mt-4 flex items-center gap-2.5">
          <motion.button
            type="button"
            whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
            disabled={submittingDecision !== null}
            onClick={() => handleAction(isEditing ? "EDIT_APPROVE" : "APPROVE")}
            className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#065F46] px-4 text-base font-semibold text-white shadow-xs transition-colors hover:bg-[#047857] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
          >
            {submittingDecision === "APPROVE" ||
            submittingDecision === "EDIT_APPROVE" ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Check className="h-5 w-5" />
            )}
            <span>{isEditing ? "Save & Approve" : "Approve"}</span>
          </motion.button>

          <motion.button
            type="button"
            whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
            disabled={submittingDecision !== null}
            onClick={() => handleAction("REJECT")}
            className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl border border-[#E2DFD7] bg-white px-4 text-base font-semibold text-[#374151] transition-colors hover:border-[#CFCBC0] hover:bg-[#F7F6F2] hover:text-[#111827] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
          >
            {submittingDecision === "REJECT" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <X className="h-4 w-4" />
            )}
            <span>Reject</span>
          </motion.button>
        </div>
      )}

      {/* AWS Step Functions Execution ARN & Proof Modal Trigger */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#EFECE4] pt-3.5 text-sm">
        <button
          type="button"
          onClick={() => onOpenAwsAudit?.(card)}
          className="inline-flex min-h-10 max-w-full items-center gap-1.5 truncate rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] px-3 font-mono text-sm text-[#374151] transition-colors hover:border-[#065F46]/40 hover:bg-[#ECFDF5] hover:text-[#065F46] cursor-pointer"
          title={
            card.stepFunctionExecutionArn ??
            "Inspect AWS Step Functions execution proof & audit trail"
          }
        >
          <Cpu className="h-4 w-4 shrink-0 text-[#065F46]" />
          <span className="font-sans font-bold text-[#065F46]">AWS Proof</span>
          <span className="text-[#CFCBC0]">·</span>
          <span className="truncate">
            {arnLabel ?? "sfn:local-hitl-gate"}
          </span>
          <ExternalLink className="h-3.5 w-3.5 shrink-0" />
        </button>

        {card.resolvedAt ? (
          <span className="shrink-0 font-mono text-sm text-[#4B5563] tabular-nums">
            Resolved {formatTimePkt(card.resolvedAt)}
          </span>
        ) : (
          <span className="shrink-0 font-semibold text-[#B45309]">
            Awaiting sign-off
          </span>
        )}
      </div>
    </article>
  );
}
