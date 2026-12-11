"use client";

import React, { useEffect, useState } from "react";
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Cpu,
  Lock,
  ShieldCheck,
  X,
  XCircle,
} from "lucide-react";
import type { ApprovalCard } from "@/types/contracts";
import { formatTimePkt } from "@/lib/format";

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
      subtitle: "Deterministic Profit Shield & AI draft generated",
      state: "done",
    },
    {
      step: 2,
      title: "Step Functions Paused (waitForTaskToken)",
      subtitle: isPending
        ? "Execution suspended awaiting human callback"
        : "Callback received via SendTaskSuccess / Failure",
      state: isPending ? "paused" : "done",
    },
    {
      step: 3,
      title: "Owner Human Decision",
      subtitle: isPending
        ? "Waiting for Haji Faisal sign-off"
        : isRejected
          ? "Owner rejected proposal"
          : card.status === "EDITED_APPROVED"
            ? "Owner edited draft & approved"
            : "Owner approved proposal",
      state: isPending ? "upcoming" : isRejected ? "rejected" : "done",
    },
    {
      step: 4,
      title: isRejected ? "Action Rejected" : "Action Committed / Rejected",
      subtitle: isPending
        ? "Operational state untouched until approved"
        : isRejected
          ? "Workshop state preserved; audit archived"
          : "Digital Production Twin updated & synced",
      state: isPending ? "upcoming" : isApproved ? "done" : "rejected",
    },
  ];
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
  const fullArn =
    card.stepFunctionExecutionArn ??
    `arn:aws:states:us-east-1:000000000000:execution:karkhana-hitl-local:${card.approvalId}`;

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
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="aws-audit-modal-title"
      onClick={onClose}
    >
      <div
        className="animate-fade-up flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-indigo-700">
              <Cpu className="h-3.5 w-3.5" />
              <span>AWS Step Functions Execution Proof &amp; Audit Trail</span>
            </div>
            <h2
              id="aws-audit-modal-title"
              className="mt-0.5 truncate text-base font-bold tracking-tight text-slate-900"
            >
              {card.title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
            aria-label="Close AWS audit modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="kp-scroll flex-1 space-y-5 overflow-y-auto p-5">
          {/* 1. Visual 4-Node State Machine Stepper */}
          <section>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Standard Workflow State Machine
              </h3>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                  card.status === "PENDING"
                    ? "border-amber-200 bg-amber-50 text-amber-800"
                    : card.status === "REJECTED"
                      ? "border-rose-200 bg-rose-50 text-rose-700"
                      : "border-emerald-200 bg-emerald-50 text-emerald-700"
                }`}
              >
                {card.status}
              </span>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {nodes.map((node) => {
                const wrapperCls =
                  node.state === "done"
                    ? "border-emerald-200 bg-emerald-50/60"
                    : node.state === "paused"
                      ? "border-amber-300 bg-amber-50/80 ring-2 ring-amber-400/30"
                      : node.state === "rejected"
                        ? "border-rose-200 bg-rose-50/70"
                        : "border-slate-200 bg-slate-50/60 opacity-75";

                return (
                  <div
                    key={node.step}
                    className={`rounded-xl border p-3 transition-all ${wrapperCls}`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-mono text-[10px] font-bold text-slate-500">
                        STEP {node.step}
                      </span>
                      {node.state === "done" && (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      )}
                      {node.state === "paused" && (
                        <span className="relative flex h-3 w-3">
                          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-75" />
                          <span className="relative inline-flex h-3 w-3 rounded-full bg-amber-500" />
                        </span>
                      )}
                      {node.state === "rejected" && (
                        <XCircle className="h-4 w-4 text-rose-600" />
                      )}
                      {node.state === "upcoming" && (
                        <Clock className="h-3.5 w-3.5 text-slate-400" />
                      )}
                    </div>
                    <p className="mt-1.5 text-xs font-bold leading-snug text-slate-900">
                      {node.title}
                    </p>
                    <p className="mt-1 text-[10px] leading-relaxed text-slate-600">
                      {node.subtitle}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 2. Execution Metadata Box */}
          <section className="rounded-xl border border-slate-200 bg-slate-50/80 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Execution ARN
              </span>
              <button
                type="button"
                onClick={handleCopyArn}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition-colors hover:bg-slate-50 cursor-pointer"
              >
                {copiedArn ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-600" />
                    <span className="text-emerald-700">Copied ARN</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    <span>Copy ARN</span>
                  </>
                )}
              </button>
            </div>

            <div className="mt-2 max-w-full overflow-x-auto break-all rounded-lg border border-slate-200 bg-slate-900 px-3 py-2 font-mono text-[11px] text-emerald-300">
              {fullArn}
            </div>

            <dl className="mt-3.5 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
              <div>
                <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Approval ID
                </dt>
                <dd className="mt-0.5 truncate font-mono text-[11px] font-semibold text-slate-800">
                  {card.approvalId}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Action Type
                </dt>
                <dd className="mt-0.5 truncate font-mono text-[11px] font-semibold text-slate-800">
                  {card.actionType}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Created (PKT)
                </dt>
                <dd className="mt-0.5 font-mono text-[11px] font-semibold text-slate-800 tabular-nums">
                  {formatTimePkt(card.createdAt) || card.createdAt}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Resolved (PKT)
                </dt>
                <dd className="mt-0.5 font-mono text-[11px] font-semibold text-slate-800 tabular-nums">
                  {card.resolvedAt
                    ? formatTimePkt(card.resolvedAt) || card.resolvedAt
                    : "Pending"}
                </dd>
              </div>
            </dl>

            {/* Explicit Security Note */}
            <div className="mt-3.5 flex items-start gap-2 rounded-lg border border-emerald-200/80 bg-emerald-50/70 px-3 py-2 text-[11px] text-emerald-900">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
              <p>
                <strong>Zero Token Leakage:</strong>{" "}
                <code className="rounded bg-emerald-100 px-1 py-0.5 font-mono text-[10px] font-semibold text-emerald-900">
                  taskToken
                </code>{" "}
                is isolated server-side in DynamoDB (
                <span className="font-mono text-[10px]">PendingApprovals</span>)
                and never exposed to the browser or WebSocket payloads.
              </p>
            </div>
          </section>

          {/* 3. Immutable Chronological Audit Trail */}
          <section>
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-slate-600" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Immutable Chronological Audit Trail ({card.auditTrail.length})
              </h3>
            </div>

            {card.auditTrail.length === 0 ? (
              <p className="mt-2 rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                No audit entries recorded yet.
              </p>
            ) : (
              <ol className="mt-3 space-y-2.5 border-l-2 border-slate-200 pl-4">
                {card.auditTrail.map((entry, idx) => (
                  <li
                    key={`${entry.timestamp}-${entry.action}-${idx}`}
                    className="relative rounded-xl border border-slate-200 bg-white p-3 shadow-2xs"
                  >
                    <span className="absolute -left-[22px] top-3.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-indigo-600 ring-1 ring-indigo-200" />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                          {entry.action}
                        </span>
                        <span className="text-[11px] font-semibold text-slate-700">
                          {entry.actor}
                        </span>
                      </div>
                      <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                        {formatTimePkt(entry.timestamp) || entry.timestamp} PKT
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                      {entry.details}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>

        {/* Footer */}
        <div className="flex shrink-0 justify-end border-t border-slate-200 bg-slate-50/70 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 items-center rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
