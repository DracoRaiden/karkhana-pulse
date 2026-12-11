"use client";

import React, { useEffect, useRef, useState } from "react";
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
    badgeClass: "border-indigo-200 bg-indigo-50 text-indigo-700",
    icon: Users,
  },
  SUPPLIER_PO: {
    label: "Supplier PO",
    badgeClass: "border-amber-200 bg-amber-50 text-amber-800",
    icon: PackagePlus,
  },
  BUYER_DELAY_NOTICE: {
    label: "Buyer Notice",
    badgeClass: "border-rose-200 bg-rose-50 text-rose-700",
    icon: Mail,
  },
  WORKER_WAGE_REVIEW: {
    label: "Wage Review",
    badgeClass: "border-slate-200 bg-slate-100 text-slate-700",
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
          cls: "border-emerald-200 bg-emerald-50 text-emerald-700",
          icon: CheckCircle2,
        }
      : card.status === "EDITED_APPROVED"
        ? {
            label: "Edited & Approved",
            cls: "border-emerald-200 bg-emerald-50 text-emerald-700",
            icon: CheckCircle2,
          }
        : {
            label: "Rejected",
            cls: "border-slate-200 bg-slate-100 text-slate-600",
            icon: XCircle,
          };
  const ResolvedIcon = resolvedBadge.icon;

  return (
    <article
      ref={cardRef}
      className={`rounded-2xl border bg-white p-4 shadow-2xs transition-all ${
        highlighted
          ? "border-amber-400 ring-2 ring-amber-400/35"
          : "border-slate-200"
      }`}
    >
      {/* Top Row: Action Type + Order Code + Resolution Status */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold ${actionMeta.badgeClass}`}
          >
            <ActionIcon className="h-3 w-3" />
            {actionMeta.label}
          </span>
          {card.orderCode && (
            <span className="rounded-md bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
              {card.orderCode}
            </span>
          )}
        </div>

        {isPending ? (
          <span className="font-mono text-[10px] text-slate-400 tabular-nums">
            {formatTimePkt(card.createdAt)}
          </span>
        ) : (
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${resolvedBadge.cls}`}
          >
            <ResolvedIcon className="h-3 w-3" />
            {resolvedBadge.label}
          </span>
        )}
      </div>

      {/* Title & Summary */}
      <h3 className="mt-2.5 text-sm font-bold leading-snug text-slate-900">
        {card.title}
      </h3>
      <p className="mt-1 text-xs leading-relaxed text-slate-600">
        {card.contextSummary}
      </p>

      {/* Rupee Impact Strip (3 compact columns) */}
      {showRupeeStrip && (
        <div className="mt-3 grid grid-cols-3 divide-x divide-slate-200/80 rounded-xl border border-slate-200/90 bg-slate-50/80 py-2 text-center">
          <div className="min-w-0 px-1.5 sm:px-2">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              Fix Cost
            </p>
            <p className="mt-0.5 truncate font-mono text-[11px] font-bold text-slate-800 tabular-nums sm:text-xs">
              {formatPkr(card.fixCostPkr)}
            </p>
          </div>
          <div className="min-w-0 px-1.5 sm:px-2">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              Protected
            </p>
            <p className="mt-0.5 truncate font-mono text-[11px] font-bold text-slate-900 tabular-nums sm:text-xs">
              {formatPkr(card.pkrProtected)}
            </p>
          </div>
          <div className="min-w-0 px-1.5 sm:px-2">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
              Net Saved
            </p>
            <p
              className={`mt-0.5 truncate font-mono text-[11px] font-extrabold tabular-nums sm:text-xs ${
                card.netPkrSaved > 0 ? "text-emerald-700" : "text-slate-700"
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
          className="group mt-3 flex w-full items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-2 text-left transition-colors hover:border-slate-300 hover:bg-slate-50 cursor-pointer"
        >
          <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-slate-200">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewUrl}
              alt={`Evidence for ${card.orderCode ?? card.approvalId}`}
              className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
            />
            <span className="absolute right-1 bottom-1 rounded bg-slate-900/75 p-0.5 text-white">
              <ZoomIn className="h-2.5 w-2.5" />
            </span>
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold text-slate-800">
              Floor Defect Evidence Attached
            </p>
            <p className="mt-0.5 text-[10px] text-slate-500">
              Click to inspect full-size photo · Multimodal QC pipeline
            </p>
          </div>
        </button>
      )}

      {/* Bilingual Draft Viewer & Inline Editor */}
      <div className="mt-3 rounded-xl border border-slate-200/90 bg-slate-50/60 p-3">
        <div className="flex items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label="Draft language"
            className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={lang === "romanUrdu"}
              onClick={() => handleSwitchLang("romanUrdu")}
              className={`rounded-md px-2 py-0.5 text-[10px] font-semibold transition-colors cursor-pointer ${
                lang === "romanUrdu"
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Roman Urdu
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={lang === "en"}
              onClick={() => handleSwitchLang("en")}
              className={`rounded-md px-2 py-0.5 text-[10px] font-semibold transition-colors cursor-pointer ${
                lang === "en"
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              English
            </button>
          </div>

          {isPending && (
            <button
              type="button"
              onClick={handleToggleEdit}
              disabled={submittingDecision !== null}
              className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold text-indigo-700 transition-colors hover:bg-indigo-50 cursor-pointer disabled:opacity-50"
            >
              {isEditing ? (
                <>
                  <X className="h-3 w-3" />
                  Cancel edit
                </>
              ) : (
                <>
                  <Edit3 className="h-3 w-3" />
                  Edit draft
                </>
              )}
            </button>
          )}
        </div>

        {isEditing && isPending ? (
          <textarea
            rows={3}
            value={editedText}
            onChange={(e) => setEditedText(e.target.value)}
            className="mt-2 w-full resize-none rounded-lg border border-indigo-300 bg-white p-2.5 text-xs leading-relaxed text-slate-900 focus:border-indigo-500 focus:outline-none"
          />
        ) : (
          <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-slate-700">
            {activeDraft}
          </p>
        )}
      </div>

      {/* Action Footer (Pending Cards Only) */}
      {isPending && (
        <div className="mt-3.5 flex items-center gap-2">
          <button
            type="button"
            disabled={submittingDecision !== null}
            onClick={() => handleAction(isEditing ? "EDIT_APPROVE" : "APPROVE")}
            className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
          >
            {submittingDecision === "APPROVE" ||
            submittingDecision === "EDIT_APPROVE" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Check className="h-3.5 w-3.5" />
            )}
            <span>{isEditing ? "Save & Approve" : "Approve"}</span>
          </button>

          <button
            type="button"
            disabled={submittingDecision !== null}
            onClick={() => handleAction("REJECT")}
            className="inline-flex h-9 items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
          >
            {submittingDecision === "REJECT" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <X className="h-3.5 w-3.5" />
            )}
            <span>Reject</span>
          </button>
        </div>
      )}

      {/* AWS Step Functions Execution ARN & Proof Modal Trigger */}
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[10px] text-slate-400">
        <button
          type="button"
          onClick={() => onOpenAwsAudit?.(card)}
          className="inline-flex max-w-[74%] items-center gap-1 truncate rounded-md bg-slate-50 px-2 py-1 font-mono text-slate-600 ring-1 ring-slate-200/80 transition-colors hover:bg-indigo-50 hover:text-indigo-700 hover:ring-indigo-200 cursor-pointer"
          title={
            card.stepFunctionExecutionArn ??
            "Inspect AWS Step Functions execution proof & audit trail"
          }
        >
          <Cpu className="h-3 w-3 shrink-0 text-indigo-500" />
          <span className="font-sans text-[10px] font-bold text-indigo-700">
            AWS Proof
          </span>
          <span className="text-slate-300">·</span>
          <span className="truncate">
            {arnLabel ?? "sfn:local-hitl-gate"}
          </span>
          <ExternalLink className="h-2.5 w-2.5 shrink-0 text-slate-400" />
        </button>
        {card.resolvedAt ? (
          <span className="shrink-0 font-mono tabular-nums">
            Resolved {formatTimePkt(card.resolvedAt)}
          </span>
        ) : (
          <span className="shrink-0 font-medium text-amber-600">
            Awaiting sign-off
          </span>
        )}
      </div>
    </article>
  );
}
