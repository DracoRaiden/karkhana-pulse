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
  onDecide,
}: HitlApprovalDrawerProps) {
  const [activeTab, setActiveTab] = useState<"pending" | "resolved">("pending");
  const [auditCard, setAuditCard] = useState<ApprovalCard | null>(null);
  const [lightbox, setLightbox] = useState<{
    url: string;
    caption?: string;
  } | null>(null);

  // Auto-switch back to Pending whenever new pending cards arrive or focused card is pending
  useEffect(() => {
    if (!open) return;
    if (focusApprovalId) {
      const inResolved = resolvedApprovals.some(
        (c) => c.approvalId === focusApprovalId,
      );
      setActiveTab(inResolved ? "resolved" : "pending");
    } else if (pendingApprovals.length > 0) {
      setActiveTab("pending");
    }
  }, [open, pendingApprovals.length, focusApprovalId, resolvedApprovals]);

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
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/35 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hitl-drawer-title"
      onClick={onClose}
    >
      <aside
        className="animate-drawer-in flex h-full w-full max-w-[460px] flex-col border-l border-slate-200 bg-[#F8FAFC] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div className="shrink-0 border-b border-slate-200 bg-white px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-700">
                <BellRing className="h-3.5 w-3.5" />
                <span>Human-in-the-Loop Gate</span>
              </div>
              <h2
                id="hitl-drawer-title"
                className="mt-0.5 text-base font-bold tracking-tight text-slate-900"
              >
                Owner Approval Queue
              </h2>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              aria-label="Close approval drawer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Pending / Resolved Segmented Tabs */}
          <div className="mt-3.5 grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-1">
            <button
              type="button"
              onClick={() => setActiveTab("pending")}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                activeTab === "pending"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <span>Pending</span>
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                  pendingApprovals.length > 0
                    ? "bg-amber-500 text-white"
                    : "bg-slate-200 text-slate-600"
                }`}
              >
                {pendingApprovals.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("resolved")}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                activeTab === "resolved"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <span>Resolved</span>
              <span className="rounded-full bg-slate-200 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700 tabular-nums">
                {resolvedApprovals.length}
              </span>
            </button>
          </div>
        </div>

        {/* Drawer Scroll Body */}
        <div className="kp-scroll flex-1 overflow-y-auto p-4">
          {cards.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white/70 p-8 text-center">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
                {activeTab === "pending" ? (
                  <ShieldCheck className="h-5 w-5" />
                ) : (
                  <CheckCircle2 className="h-5 w-5" />
                )}
              </span>
              <p className="mt-3 text-sm font-bold text-slate-900">
                {activeTab === "pending"
                  ? "All clear — no pending approvals"
                  : "No resolved approvals yet"}
              </p>
              <p className="mt-1 max-w-[260px] text-xs leading-relaxed text-slate-500">
                {activeTab === "pending"
                  ? "When a machine jam, fabric shortage, or worker absence hits the floor, recovery proposals pause here for owner sign-off."
                  : "Approved and rejected HITL actions will appear here with their Step Functions audit trail."}
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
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
