"use client";

import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  Check,
  CheckCircle2,
  Cpu,
  Edit3,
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
import { formatPkr, formatTimePkt, resolveMediaUrl } from "@/lib/format";
import {
  AnimatedSegmentedControl,
  type SegmentedOption,
} from "@/components/motion/AnimatedSegmentedControl";
import { MagneticButton } from "@/components/motion/MagneticButton";

const DRAFT_LANG_OPTIONS: readonly SegmentedOption<"en" | "romanUrdu">[] = [
  { value: "en", label: "English" },
  { value: "romanUrdu", label: "Roman Urdu" },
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
    label: "Overtime Rescue",
    badgeClass: "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]",
    icon: Users,
  },
  SUPPLIER_PO: {
    label: "Fabric Restock PO",
    badgeClass: "border-[#FDE68A] bg-[#FEF3C7] text-[#B45309]",
    icon: PackagePlus,
  },
  BUYER_DELAY_NOTICE: {
    label: "Buyer Notice",
    badgeClass: "border-[#FECDD3] bg-[#FFF1F2] text-[#BE123C]",
    icon: Mail,
  },
  WORKER_WAGE_REVIEW: {
    label: "Fair Wage Review",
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
  const [justConfirmed, setJustConfirmed] = useState<boolean>(false);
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
    card.fixCostPkr > 0 || card.pkrProtected > 0 || card.netPkrSaved > 0;
  const previewUrl = resolveMediaUrl(card.imagePreviewUrl);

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

      if (decision !== "REJECT") {
        setJustConfirmed(true);
        await new Promise((r) =>
          setTimeout(r, prefersReducedMotion ? 100 : 320),
        );
      }
      await onDecide(card.approvalId, payload);
    } finally {
      setSubmittingDecision(null);
      setJustConfirmed(false);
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
      className={`rounded-2xl border bg-white p-6 shadow-2xs transition-all ${
        justConfirmed
          ? "border-[#047857] bg-[#ECFDF5]/40 ring-2 ring-[#047857]/20"
          : highlighted
            ? "border-[#B45309] ring-2 ring-[#B45309]/25"
            : "border-[#E2DFD7]"
      }`}
    >
      {/* Top Row: Plain-English Category Badge + Order Code */}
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

      {/* Title (18px semibold) & Concise Context Summary (16px) */}
      <h3 className="mt-4 text-lg font-semibold leading-snug text-[#111827]">
        {card.title}
      </h3>
      <p className="mt-1.5 text-base leading-relaxed text-[#374151]">
        {card.contextSummary}
      </p>

      {/* Clean Financial Row (Only when rupee amounts > 0) */}
      {showRupeeStrip && (
        <div className="mt-5 grid grid-cols-3 divide-x divide-[#E2DFD7] rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] py-3.5 text-center">
          <div className="min-w-0 px-3">
            <p className="text-sm font-medium text-[#4B5563]">Cost</p>
            <p className="mt-0.5 truncate font-mono text-sm font-bold text-[#111827] tabular-nums sm:text-base">
              {formatPkr(card.fixCostPkr)}
            </p>
          </div>
          <div className="min-w-0 px-3">
            <p className="text-sm font-medium text-[#4B5563]">Protects</p>
            <p className="mt-0.5 truncate font-mono text-sm font-bold text-[#111827] tabular-nums sm:text-base">
              {formatPkr(card.pkrProtected)}
            </p>
          </div>
          <div className="min-w-0 px-3">
            <p className="text-sm font-semibold text-[#065F46]">Net Saved</p>
            <p
              className={`mt-0.5 truncate font-mono text-sm font-extrabold tabular-nums sm:text-base ${
                card.netPkrSaved > 0 ? "text-[#065F46]" : "text-[#374151]"
              }`}
            >
              {formatPkr(card.netPkrSaved)}
            </p>
          </div>
        </div>
      )}

      {/* Uploaded Defect Photo Thumbnail */}
      {previewUrl && (
        <button
          type="button"
          onClick={() =>
            onImageClick?.(
              previewUrl,
              `Defect evidence · ${card.orderCode ?? card.approvalId}`,
            )
          }
          className="group mt-5 flex w-full items-center gap-3.5 rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] p-3 text-left transition-colors hover:border-[#065F46]/40 cursor-pointer"
        >
          <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-[#E2DFD7]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewUrl}
              alt={`Defect photo for ${card.orderCode ?? card.approvalId}`}
              className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
            />
            <span className="absolute right-1 bottom-1 rounded bg-[#111827]/80 p-1 text-white">
              <ZoomIn className="h-3.5 w-3.5" />
            </span>
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-[#111827]">
              Karigar defect photo attached
            </p>
            <p className="mt-0.5 text-sm text-[#4B5563]">
              Tap to inspect full size
            </p>
          </div>
        </button>
      )}

      {/* Message Preview (English / Roman Urdu) + Edit Message */}
      <div className="mt-5 rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <AnimatedSegmentedControl
            options={DRAFT_LANG_OPTIONS}
            value={lang}
            onChange={handleSwitchLang}
            layoutId={`approval-lang-pill-${card.approvalId}`}
            ariaLabel="Message language"
            className="rounded-xl border border-[#E2DFD7] bg-white p-1"
            buttonClassName="min-h-9 rounded-lg px-3 py-1 text-sm font-semibold"
          />

          {isPending && (
            <button
              type="button"
              onClick={handleToggleEdit}
              disabled={submittingDecision !== null}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-[#065F46] transition-colors hover:bg-[#ECFDF5] cursor-pointer disabled:opacity-50"
            >
              {isEditing ? (
                <>
                  <X className="h-4 w-4" />
                  <span>Cancel</span>
                </>
              ) : (
                <>
                  <Edit3 className="h-4 w-4" />
                  <span>Edit message</span>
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
            className="mt-3 w-full resize-none rounded-xl border border-[#065F46] bg-white p-3.5 text-base leading-relaxed text-[#111827] focus:outline-none"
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

      {/* Action Row: Approve / Reject + Quiet AI & AWS Proof Link */}
      <div className="mt-5 flex flex-col gap-3 border-t border-[#EFECE4] pt-4 sm:flex-row sm:items-center sm:justify-between">
        {isPending ? (
          <AnimatePresence mode="wait">
            {justConfirmed ? (
              <motion.div
                key="inline-confirmed"
                initial={
                  prefersReducedMotion
                    ? { opacity: 0 }
                    : { opacity: 0, scale: 0.97 }
                }
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-4 text-base font-semibold text-[#047857]"
              >
                <CheckCircle2 className="h-5 w-5" />
                <span>Approved · Resuming workflow…</span>
              </motion.div>
            ) : (
              <motion.div
                key="action-buttons"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="flex flex-1 flex-wrap items-center gap-2.5 sm:flex-nowrap"
              >
                <MagneticButton
                  type="button"
                  disabled={submittingDecision !== null}
                  onClick={() =>
                    handleAction(isEditing ? "EDIT_APPROVE" : "APPROVE")
                  }
                  className="min-h-12 flex-1 justify-center rounded-xl bg-[#065F46] px-5 text-base font-semibold text-white shadow-xs transition-colors hover:bg-[#047857] disabled:opacity-60 sm:flex-none"
                >
                  {submittingDecision === "APPROVE" ||
                  submittingDecision === "EDIT_APPROVE" ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <Check className="h-5 w-5" />
                  )}
                  <span>{isEditing ? "Save & Approve" : "Approve"}</span>
                </MagneticButton>

                <motion.button
                  type="button"
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
                  disabled={submittingDecision !== null}
                  onClick={() => handleAction("REJECT")}
                  className="inline-flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#E2DFD7] bg-white px-5 text-base font-semibold text-[#374151] transition-colors hover:border-[#CFCBC0] hover:bg-[#F7F6F2] hover:text-[#111827] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer sm:flex-none"
                >
                  {submittingDecision === "REJECT" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <X className="h-4 w-4" />
                  )}
                  <span>Reject</span>
                </motion.button>
              </motion.div>
            )}
          </AnimatePresence>
        ) : (
          <span className="font-mono text-sm text-[#4B5563] tabular-nums">
            {card.resolvedAt
              ? `Resolved ${formatTimePkt(card.resolvedAt)}`
              : "Resolved"}
          </span>
        )}

        <button
          type="button"
          onClick={() => onOpenAwsAudit?.(card)}
          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-[#4B5563] transition-colors hover:bg-[#F7F6F2] hover:text-[#065F46] cursor-pointer sm:justify-end"
        >
          <Cpu className="h-4 w-4 text-[#065F46]" />
          <span>AI &amp; AWS Proof</span>
        </button>
      </div>
    </article>
  );
}
