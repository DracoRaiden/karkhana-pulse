"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Loader2, Play, Smartphone } from "lucide-react";
import type { ApprovalCard, ApprovalDecisionRequest } from "@/types/contracts";
import { ApprovalCardItem } from "@/components/owner/ApprovalCardItem";
import { AwsAuditModal } from "@/components/owner/AwsAuditModal";
import { ImageLightboxModal } from "@/components/shared/ImageLightboxModal";
import {
  AnimatedSegmentedControl,
  type SegmentedOption,
} from "@/components/motion/AnimatedSegmentedControl";

type ApprovalTab = "pending" | "history";

interface ApprovalsPanelProps {
  pendingApprovals: ApprovalCard[];
  resolvedApprovals: ApprovalCard[];
  focusApprovalId: string | null;
  initialTab?: ApprovalTab;
  isSimulatingCrisis: boolean;
  onDecide: (
    approvalId: string,
    req: ApprovalDecisionRequest,
  ) => Promise<void>;
  onSimulateCrisis: () => void;
}

export function ApprovalsPanel({
  pendingApprovals,
  resolvedApprovals,
  focusApprovalId,
  initialTab,
  isSimulatingCrisis,
  onDecide,
  onSimulateCrisis,
}: ApprovalsPanelProps) {
  const [tab, setTab] = useState<ApprovalTab>(initialTab ?? "pending");
  const [auditCard, setAuditCard] = useState<ApprovalCard | null>(null);
  const [lightbox, setLightbox] = useState<{
    url: string;
    caption?: string;
  } | null>(null);

  useEffect(() => {
    if (initialTab) {
      setTab(initialTab);
      return;
    }
    if (focusApprovalId) {
      const inResolved = resolvedApprovals.some(
        (c) => c.approvalId === focusApprovalId,
      );
      setTab(inResolved ? "history" : "pending");
    }
  }, [focusApprovalId, initialTab, resolvedApprovals]);

  const tabOptions = useMemo<SegmentedOption<ApprovalTab>[]>(
    () => [
      {
        value: "pending",
        label: `Pending (${pendingApprovals.length})`,
      },
      {
        value: "history",
        label: `History (${resolvedApprovals.length})`,
      },
    ],
    [pendingApprovals.length, resolvedApprovals.length],
  );

  const visibleCards = tab === "pending" ? pendingApprovals : resolvedApprovals;

  return (
    <div className="space-y-6">
      {/* Panel Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[28px] leading-tight font-semibold tracking-tight text-[#111827]">
            Approvals
          </h1>
          <p className="mt-1.5 text-base text-[#374151]">
            AI never spends money, messages a buyer, or cuts a worker&apos;s pay
            without your tap.
          </p>
        </div>

        <AnimatedSegmentedControl
          options={tabOptions}
          value={tab}
          onChange={setTab}
          layoutId="owner-approvals-tab"
          ariaLabel="Filter approvals"
          className="self-start sm:self-auto"
          buttonClassName="min-h-11 px-4 text-sm font-semibold sm:text-base"
        />
      </div>

      {/* Spacious Cards Column (max-w-3xl) */}
      <div className="max-w-3xl space-y-5">
        {visibleCards.length === 0 ? (
          tab === "pending" ? (
            <div className="rounded-2xl border border-[#A7F3D0] bg-white p-8 text-center shadow-2xs">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#065F46]">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <h2 className="mt-4 text-lg font-semibold text-[#111827]">
                All caught up — no actions waiting for approval
              </h2>
              <p className="mx-auto mt-1.5 max-w-md text-base text-[#4B5563]">
                Simulate a live karigar disruption or send a report from the
                Karigar App to see AI rescue proposals appear here.
              </p>
              <div className="mt-6 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
                <button
                  type="button"
                  onClick={onSimulateCrisis}
                  disabled={isSimulatingCrisis}
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#065F46] px-5 text-base font-semibold text-white shadow-xs transition-colors hover:bg-[#047857] disabled:opacity-60 cursor-pointer"
                >
                  {isSimulatingCrisis ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Play className="h-4 w-4" />
                  )}
                  <span>
                    {isSimulatingCrisis
                      ? "Simulating Crisis…"
                      : "Simulate a Karigar Crisis"}
                  </span>
                </button>
                <Link
                  href="/floor"
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#E2DFD7] bg-white px-5 text-base font-semibold text-[#111827] transition-colors hover:bg-[#F7F6F2]"
                >
                  <Smartphone className="h-4 w-4 text-[#065F46]" />
                  <span>Open Karigar App</span>
                </Link>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-[#E2DFD7] bg-white p-8 text-center shadow-2xs">
              <h2 className="text-lg font-semibold text-[#111827]">
                No approval history yet
              </h2>
              <p className="mt-1.5 text-base text-[#4B5563]">
                Approved and rejected decisions will appear here with their full
                audit trail.
              </p>
            </div>
          )
        ) : (
          visibleCards.map((card) => (
            <ApprovalCardItem
              key={card.approvalId}
              card={card}
              highlighted={focusApprovalId === card.approvalId}
              onDecide={tab === "pending" ? onDecide : undefined}
              onOpenAwsAudit={setAuditCard}
              onImageClick={(url, caption) => setLightbox({ url, caption })}
            />
          ))
        )}
      </div>

      <AwsAuditModal card={auditCard} onClose={() => setAuditCard(null)} />
      <ImageLightboxModal
        imageUrl={lightbox?.url ?? null}
        caption={lightbox?.caption}
        onClose={() => setLightbox(null)}
      />
    </div>
  );
}
