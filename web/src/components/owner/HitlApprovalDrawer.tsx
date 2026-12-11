"use client";

import React, { useEffect, useState } from "react";
import { BellRing, CheckCircle2, ShieldCheck, X } from "lucide-react";
import type { ApprovalCard, ApprovalDecisionRequest } from "@/types/contracts";
import { ApprovalCardItem } from "@/components/owner/ApprovalCardItem";
import { AwsAuditModal } from "@/components/owner/AwsAuditModal";
import { ImageLightboxModal } from "@/components/shared/ImageLightboxModal";

interface HitlApprovalDrawerProps {
  open: boolean;
  onClose: () => void;
  pendingApprovals: ApprovalCard[];
  resolvedApprovals: ApprovalCard[];
  focusApprovalId?: string | null;
  initialTab?: "pending" | "resolved";
  onDecide: (
    approvalId: string,
    req: ApprovalDecisionRequest,
  ) => Promise<void>;
}

export function HitlApprovalDrawer({
  open,
  onClose,
  pendingApprovals,
  resolvedApprovals,
  focusApprovalId = null,
  initialTab,
  onDecide,
}: HitlApprovalDrawerProps) {
  const [activeTab, setActiveTab] = useState<"pending" | "resolved">("pending");
  const [auditCard, setAuditCard] = useState<ApprovalCard | null>(null);
  const [lightbox, setLightbox] = useState<{
    url: string;
    caption?: string;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    if (initialTab) {
      setActiveTab(initialTab);
      return;
    }
    if (focusApprovalId) {
      const inResolved = resolvedApprovals.some(
        (c) => c.approvalId === focusApprovalId,
      );
      setActiveTab(inResolved ? "resolved" : "pending");
    } else if (pendingApprovals.length > 0) {
      setActiveTab("pending");
    }
  }, [open, initialTab, pendingApprovals.length, focusApprovalId, resolvedApprovals]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !auditCard && !lightbox) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose, auditCard, lightbox]);

  if (!open) return null;

  const cards =
    activeTab === "pending" ? pendingApprovals : resolvedApprovals;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#111827]/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hitl-drawer-title"
      onClick={onClose}
    >
      <aside
        className="animate-drawer-in flex h-full w-full max-w-[500px] flex-col border-l border-[#E2DFD7] bg-[#F7F6F2] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div className="shrink-0 border-b border-[#E2DFD7] bg-white px-6 py-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-sm font-bold text-[#B45309]">
                <BellRing className="h-4 w-4" />
                <span>Human-in-the-Loop Gate</span>
              </div>
              <h2
                id="hitl-drawer-title"
                className="mt-1 text-xl font-bold tracking-tight text-[#111827]"
              >
                Owner Approval Queue
              </h2>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-[#4B5563] transition-colors hover:bg-[#F7F6F2] hover:text-[#111827] cursor-pointer"
              aria-label="Close approval drawer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Pending / Resolved Segmented Tabs */}
          <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] p-1">
            <button
              type="button"
              onClick={() => setActiveTab("pending")}
              className={`flex min-h-11 items-center justify-center gap-2 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
                activeTab === "pending"
                  ? "bg-white text-[#111827] shadow-xs ring-1 ring-[#E2DFD7]"
                  : "text-[#4B5563] hover:text-[#111827]"
              }`}
            >
              <span>Pending</span>
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-sm font-bold tabular-nums ${
                  pendingApprovals.length > 0
                    ? "bg-[#B45309] text-white"
                    : "bg-[#EFECE4] text-[#374151]"
                }`}
              >
                {pendingApprovals.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("resolved")}
              className={`flex min-h-11 items-center justify-center gap-2 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
                activeTab === "resolved"
                  ? "bg-white text-[#111827] shadow-xs ring-1 ring-[#E2DFD7]"
                  : "text-[#4B5563] hover:text-[#111827]"
              }`}
            >
              <span>Resolved</span>
              <span className="rounded-full bg-[#EFECE4] px-2 py-0.5 font-mono text-sm font-bold text-[#374151] tabular-nums">
                {resolvedApprovals.length}
              </span>
            </button>
          </div>
        </div>

        {/* Drawer Scroll Body */}
        <div className="kp-scroll flex-1 overflow-y-auto p-5">
          {cards.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center rounded-2xl border border-dashed border-[#CFCBC0] bg-white p-8 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#047857]">
                {activeTab === "pending" ? (
                  <ShieldCheck className="h-6 w-6" />
                ) : (
                  <CheckCircle2 className="h-6 w-6" />
                )}
              </span>
              <p className="mt-4 text-lg font-bold text-[#111827]">
                {activeTab === "pending"
                  ? "All clear — no pending approvals"
                  : "No resolved approvals yet"}
              </p>
              <p className="mt-2 max-w-[300px] text-base leading-relaxed text-[#4B5563]">
                {activeTab === "pending"
                  ? "When a machine jam, fabric shortage, or worker absence hits the floor, recovery proposals pause here for owner sign-off."
                  : "Approved and rejected HITL actions appear here with their AWS Step Functions audit trail."}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {cards.map((card) => (
                <ApprovalCardItem
                  key={card.approvalId}
                  card={card}
                  highlighted={Boolean(
                    focusApprovalId && card.approvalId === focusApprovalId,
                  )}
                  onDecide={activeTab === "pending" ? onDecide : undefined}
                  onOpenAwsAudit={setAuditCard}
                  onImageClick={(url, caption) =>
                    setLightbox({ url, caption })
                  }
                />
              ))}
            </div>
          )}
        </div>
      </aside>

      {/* AWS Step Functions Proof & Audit Modal */}
      <AwsAuditModal card={auditCard} onClose={() => setAuditCard(null)} />

      {/* Full-Size Defect Photo Lightbox */}
      <ImageLightboxModal
        imageUrl={lightbox?.url ?? null}
        caption={lightbox?.caption}
        onClose={() => setLightbox(null)}
      />
    </div>
  );
}
