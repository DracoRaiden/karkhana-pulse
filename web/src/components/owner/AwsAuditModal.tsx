"use client";

import React, { useEffect, useState } from "react";
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Cpu,
  Lightbulb,
  Lock,
  ShieldCheck,
  X,
  XCircle,
} from "lucide-react";
import type { ApprovalCard } from "@/types/contracts";
import { formatPkr, formatTimePkt } from "@/lib/format";

interface AwsAuditModalProps {
  card: ApprovalCard | null;
  onClose: () => void;
}

type NodeVisualState = "done" | "paused" | "rejected" | "upcoming";

interface StepperNode {
  step: number;
  title: string;
  subtitle: string;
  state: NodeVisualState;
}

function buildStateMachineNodes(card: ApprovalCard): StepperNode[] {
  const isPending = card.status === "PENDING";
  const isRejected = card.status === "REJECTED";
  const isApproved =
    card.status === "APPROVED" || card.status === "EDITED_APPROVED";

  return [
    {
      step: 1,
      title: "Proposal Created",
      subtitle: "Profit Shield & bilingual draft generated",
      state: "done",
    },
    {
      step: 2,
      title: "Step Functions Paused",
      subtitle: isPending
        ? "waitForTaskToken awaiting human callback"
        : "Callback received via SendTaskSuccess",
      state: isPending ? "paused" : "done",
    },
    {
      step: 3,
      title: "Management Decision",
      subtitle: isPending
        ? "Waiting for management sign-off"
        : isRejected
          ? "Management rejected proposal"
          : card.status === "EDITED_APPROVED"
            ? "Management edited draft & approved"
            : "Management approved proposal",
      state: isPending ? "upcoming" : isRejected ? "rejected" : "done",
    },
    {
      step: 4,
      title: isRejected ? "Action Rejected" : "Action Committed",
      subtitle: isPending
        ? "Workshop state untouched until approved"
        : isRejected
          ? "Workshop state preserved; audit archived"
          : "Digital Production Twin updated & synced",
      state: isPending ? "upcoming" : isApproved ? "done" : "rejected",
    },
  ];
}

function buildAiReasoning(card: ApprovalCard): {
  headline: string;
  explanation: string;
} {
  const payload = card.proposedPayload ?? {};

  switch (card.actionType) {
    case "OVERTIME_REASSIGN": {
      const workerName =
        typeof payload.reassignWorkerName === "string"
          ? payload.reassignWorkerName
          : typeof payload.workerName === "string"
            ? payload.workerName
            : null;
      const fromOrder =
        typeof payload.fromOrderCode === "string"
          ? payload.fromOrderCode
          : null;
      const workerPart = workerName
        ? `Pulling ${workerName}${fromOrder ? ` from slack order ${fromOrder}` : " from a slack line"}`
        : "Reassigning an available karigar from a lower-priority slack order";
      const mathPart =
        card.pkrProtected > 0
          ? ` Spend ${formatPkr(card.fixCostPkr)} overtime to protect ${formatPkr(card.pkrProtected)} (${formatPkr(card.netPkrSaved)} net saved).`
          : " Overtime spend always requires management sign-off first.";
      return {
        headline: "Profit Shield Overtime Recommendation",
        explanation: `${workerPart} restores the breached cutoff without risking other deadlines.${mathPart}`,
      };
    }

    case "SUPPLIER_PO": {
      const sku = typeof payload.sku === "string" ? payload.sku : null;
      const qty =
        typeof payload.orderQty === "number" || typeof payload.qty === "number"
          ? Number(payload.orderQty ?? payload.qty)
          : null;
      return {
        headline: "Automatic Reorder Threshold Trigger",
        explanation: `Replacement fabric for the defective batch pushed ${sku ?? "this material"} below its safe reorder threshold. Approving${qty ? ` ${qty} units` : " this PO"} (${formatPkr(card.fixCostPkr)}) prevents a stitching line halt.`,
      };
    }

    case "BUYER_DELAY_NOTICE":
      return {
        headline: "External Buyer Communication Gate",
        explanation:
          "Karkhana Pulse never contacts external export buyers without management review. You can toggle English or Roman Urdu and edit the draft before dispatch.",
      };

    case "WORKER_WAGE_REVIEW":
      return {
        headline: "Fair Worker Pay Guardrail (Zero Auto-Deduction)",
        explanation:
          "Earned piece-rate wages stay untouched when a machine or defect incident occurs. Any rework hold requires explicit management inspection and sign-off.",
      };
  }
}

export function AwsAuditModal({ card, onClose }: AwsAuditModalProps) {
  const [copiedArn, setCopiedArn] = useState(false);

  useEffect(() => {
    if (!card) return;
    setCopiedArn(false);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [card, onClose]);

  if (!card) return null;

  const nodes = buildStateMachineNodes(card);
  const aiReasoning = buildAiReasoning(card);
  const fullArn =
    card.stepFunctionExecutionArn ??
    `arn:aws:states:ap-southeast-2:000000000000:execution:karkhana-hitl-local:${card.approvalId}`;

  const handleCopyArn = async () => {
    try {
      await navigator.clipboard.writeText(fullArn);
      setCopiedArn(true);
      setTimeout(() => setCopiedArn(false), 2000);
    } catch {
      const area = document.createElement("textarea");
      area.value = fullArn;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand("copy");
        setCopiedArn(true);
        setTimeout(() => setCopiedArn(false), 2000);
      } finally {
        document.body.removeChild(area);
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#111827]/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="aws-audit-modal-title"
      onClick={onClose}
    >
      <div
        className="animate-fade-up flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-[#E2DFD7] bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[#E2DFD7] bg-[#F7F6F2] px-6 py-5">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-bold text-[#065F46]">
              <Cpu className="h-4 w-4" />
              <span>AWS Step Functions Execution Proof</span>
            </div>
            <h2
              id="aws-audit-modal-title"
              className="mt-1 truncate text-xl font-bold tracking-tight text-[#111827]"
            >
              {card.title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-[#4B5563] transition-colors hover:bg-white hover:text-[#111827] cursor-pointer"
            aria-label="Close AWS audit modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="kp-scroll flex-1 space-y-6 overflow-y-auto p-6">
          {/* 0. AI Reasoning Summary */}
          <section className="rounded-2xl border border-[#E2DFD7] bg-[#F7F6F2] p-4">
            <div className="flex items-start gap-3">
              <Lightbulb className="mt-0.5 h-5 w-5 shrink-0 text-[#065F46]" />
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#111827]">
                  {aiReasoning.headline}
                </p>
                <p className="mt-1 text-sm leading-relaxed text-[#374151]">
                  {aiReasoning.explanation}
                </p>
              </div>
            </div>
          </section>

          {/* 1. Visual 4-Node State Machine Stepper */}
          <section>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold uppercase tracking-wider text-[#4B5563]">
                Standard Workflow State Machine
              </h3>
              <span
                className={`inline-flex items-center rounded-full border px-3 py-0.5 font-mono text-sm font-bold ${
                  card.status === "PENDING"
                    ? "border-[#FDE68A] bg-[#FEF3C7] text-[#B45309]"
                    : card.status === "REJECTED"
                      ? "border-[#FECDD3] bg-[#FFF1F2] text-[#BE123C]"
                      : "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
                }`}
              >
                {card.status}
              </span>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {nodes.map((node) => {
                const wrapperCls =
                  node.state === "done"
                    ? "border-[#A7F3D0] bg-[#ECFDF5]"
                    : node.state === "paused"
                      ? "border-[#FDE68A] bg-[#FEF3C7] ring-2 ring-[#B45309]/20"
                      : node.state === "rejected"
                        ? "border-[#FECDD3] bg-[#FFF1F2]"
                        : "border-[#E2DFD7] bg-[#F7F6F2]";

                return (
                  <div
                    key={node.step}
                    className={`rounded-2xl border p-4 transition-all ${wrapperCls}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-sm font-bold text-[#4B5563]">
                        STEP {node.step}
                      </span>
                      {node.state === "done" && (
                        <CheckCircle2 className="h-5 w-5 text-[#047857]" />
                      )}
                      {node.state === "paused" && (
                        <span className="relative flex h-3.5 w-3.5">
                          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#B45309] opacity-75" />
                          <span className="relative inline-flex h-3.5 w-3.5 rounded-full bg-[#B45309]" />
                        </span>
                      )}
                      {node.state === "rejected" && (
                        <XCircle className="h-5 w-5 text-[#BE123C]" />
                      )}
                      {node.state === "upcoming" && (
                        <Clock className="h-4 w-4 text-[#4B5563]" />
                      )}
                    </div>
                    <p className="mt-1.5 text-base font-bold leading-snug text-[#111827]">
                      {node.title}
                    </p>
                    <p className="mt-1 text-sm leading-relaxed text-[#374151]">
                      {node.subtitle}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 2. Execution Metadata Box */}
          <section className="rounded-2xl border border-[#E2DFD7] bg-[#F7F6F2] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-bold uppercase tracking-wider text-[#4B5563]">
                Execution ARN
              </span>
              <button
                type="button"
                onClick={handleCopyArn}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#E2DFD7] bg-white px-3.5 text-sm font-semibold text-[#111827] transition-colors hover:bg-[#ECFDF5] cursor-pointer"
              >
                {copiedArn ? (
                  <>
                    <Check className="h-4 w-4 text-[#047857]" />
                    <span className="text-[#047857]">Copied ARN</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4 text-[#4B5563]" />
                    <span>Copy ARN</span>
                  </>
                )}
              </button>
            </div>

            <div className="mt-2.5 max-w-full overflow-x-auto break-all rounded-xl bg-[#111827] px-3.5 py-2.5 font-mono text-sm text-[#A7F3D0]">
              {fullArn}
            </div>

            <dl className="mt-4 grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
              <div>
                <dt className="font-semibold text-[#4B5563]">Approval ID</dt>
                <dd className="mt-1 truncate font-mono font-bold text-[#111827]">
                  {card.approvalId}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-[#4B5563]">Action Type</dt>
                <dd className="mt-1 truncate font-mono font-bold text-[#111827]">
                  {card.actionType}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-[#4B5563]">Created (PKT)</dt>
                <dd className="mt-1 font-mono font-bold text-[#111827] tabular-nums">
                  {formatTimePkt(card.createdAt) || card.createdAt}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-[#4B5563]">Resolved (PKT)</dt>
                <dd className="mt-1 font-mono font-bold text-[#111827] tabular-nums">
                  {card.resolvedAt
                    ? formatTimePkt(card.resolvedAt) || card.resolvedAt
                    : "Pending"}
                </dd>
              </div>
            </dl>

            {/* Security Note */}
            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-3.5 text-sm text-[#065F46]">
              <Lock className="mt-0.5 h-4 w-4 shrink-0" />
              <p className="leading-relaxed">
                <strong>Zero Token Leakage:</strong>{" "}
                <code className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-sm font-semibold">
                  taskToken
                </code>{" "}
                remains isolated server-side in DynamoDB and is never exposed to
                the browser or WebSockets.
              </p>
            </div>
          </section>

          {/* 3. Immutable Audit Trail */}
          <section>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-[#065F46]" />
              <h3 className="text-sm font-bold uppercase tracking-wider text-[#4B5563]">
                Immutable Audit Trail ({card.auditTrail.length})
              </h3>
            </div>

            {card.auditTrail.length === 0 ? (
              <p className="mt-3 rounded-2xl border border-dashed border-[#CFCBC0] p-5 text-center text-base text-[#4B5563]">
                No audit entries recorded yet.
              </p>
            ) : (
              <ol className="mt-3.5 space-y-3 border-l-2 border-[#E2DFD7] pl-4">
                {card.auditTrail.map((entry, idx) => (
                  <li
                    key={`${entry.timestamp}-${entry.action}-${idx}`}
                    className="relative rounded-2xl border border-[#E2DFD7] bg-white p-4 shadow-2xs"
                  >
                    <span className="absolute -left-[23px] top-4 h-3 w-3 rounded-full border-2 border-white bg-[#065F46]" />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-lg bg-[#111827] px-2.5 py-0.5 font-mono text-sm font-bold text-white">
                          {entry.action}
                        </span>
                        <span className="text-sm font-semibold text-[#111827]">
                          {entry.actor}
                        </span>
                      </div>
                      <span className="font-mono text-sm text-[#4B5563] tabular-nums">
                        {formatTimePkt(entry.timestamp) || entry.timestamp} PKT
                      </span>
                    </div>
                    <p className="mt-2 text-base leading-relaxed text-[#374151]">
                      {entry.details}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>

        {/* Footer */}
        <div className="flex shrink-0 justify-end border-t border-[#E2DFD7] bg-[#F7F6F2] px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-12 items-center rounded-xl bg-[#065F46] px-6 text-base font-semibold text-white hover:bg-[#047857] cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
