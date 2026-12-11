"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertCircle,
  BellRing,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  FileText,
  Info,
  MessageSquare,
  ShieldAlert,
  Users,
  X,
} from "lucide-react";
import type {
  ApprovalCard,
  FloorEventParsed,
  Order,
  OrderStatus,
  Worker,
} from "@/types/contracts";
import {
  formatHoursRemaining,
  formatPkr,
  formatRelativeDeadline,
  formatTimePkt,
  resolveMediaUrl,
} from "@/lib/format";
import { ImageLightboxModal } from "@/components/shared/ImageLightboxModal";

const STATUS_META: Record<
  OrderStatus,
  { label: string; badgeClass: string; barClass: string }
> = {
  ON_TRACK: {
    label: "On Track",
    badgeClass: "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]",
    barClass: "bg-[#047857]",
  },
  AT_RISK: {
    label: "At Risk",
    badgeClass: "border-[#FDE68A] bg-[#FEF3C7] text-[#B45309]",
    barClass: "bg-[#B45309]",
  },
  DELAYED: {
    label: "Delayed",
    badgeClass: "border-[#FECDD3] bg-[#FFF1F2] text-[#BE123C]",
    barClass: "bg-[#BE123C]",
  },
  COMPLETED: {
    label: "Done",
    badgeClass: "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]",
    barClass: "bg-[#065F46]",
  },
};

interface OrderDetailDrawerProps {
  order: Order | null;
  workers: Worker[];
  floorEvents: FloorEventParsed[];
  approvals?: ApprovalCard[];
  referenceIso?: string;
  onClose: () => void;
  onOpenApproval?: (approvalId: string) => void;
}

type TimelineItem =
  | { kind: "event"; id: string; timestamp: string; event: FloorEventParsed }
  | { kind: "approval"; id: string; timestamp: string; approval: ApprovalCard };

function buildWhyStatusSummary(
  order: Order,
  referenceIso?: string,
): { title: string; body: string; toneClass: string; iconColor: string } {
  const deadlineLabel = formatRelativeDeadline(order.deadlineIso, referenceIso);
  const etaLabel = formatHoursRemaining(order.estimatedHoursRemaining);

  if (order.status === "DELAYED") {
    const defectPart =
      order.defectQty > 0
        ? ` plus ${order.defectQty} defective piece${order.defectQty > 1 ? "s" : ""} needing rework`
        : "";
    return {
      title: `Why ${order.orderCode} is Delayed`,
      body: `With ${etaLabel}${defectPart}, this order now misses its ${deadlineLabel} cutoff — putting its ${formatPkr(order.latePenaltyPkr)} buyer late-penalty clause at risk until recovery is approved.`,
      toneClass: "border-[#FECDD3] bg-[#FFF1F2] text-[#9F1239]",
      iconColor: "text-[#BE123C]",
    };
  }

  if (order.status === "AT_RISK") {
    return {
      title: `Why ${order.orderCode} is At Risk`,
      body: `Remaining production (${etaLabel}) is running tight against the ${deadlineLabel} deadline${order.defectQty > 0 ? ` with ${order.defectQty} flagged defects` : ""}. Monitoring closely to protect its ${formatPkr(order.latePenaltyPkr)} penalty clause.`,
      toneClass: "border-[#FDE68A] bg-[#FEF3C7]/70 text-[#92400E]",
      iconColor: "text-[#B45309]",
    };
  }

  if (order.status === "COMPLETED") {
    return {
      title: `Why ${order.orderCode} is Completed`,
      body: `All ${order.totalQty} pieces cleared quality check and dispatch cleanly with zero late penalty incurred.`,
      toneClass: "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]",
      iconColor: "text-[#047857]",
    };
  }

  return {
    title: `Why ${order.orderCode} is On Track`,
    body: `Current pace (${etaLabel}) fits safely before the ${deadlineLabel} buyer cutoff with ${order.completedQty} of ${order.totalQty} pieces complete${order.defectQty > 0 ? ` (${order.defectQty} defects already absorbed)` : ""}.`,
    toneClass: "border-[#A7F3D0] bg-[#ECFDF5]/80 text-[#065F46]",
    iconColor: "text-[#047857]",
  };
}

export function OrderDetailDrawer({
  order,
  workers,
  floorEvents,
  approvals = [],
  referenceIso,
  onClose,
  onOpenApproval,
}: OrderDetailDrawerProps) {
  const prefersReducedMotion = useReducedMotion();
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [expandedWorkerId, setExpandedWorkerId] = useState<string | null>(null);

  useEffect(() => {
    setExpandedWorkerId(null);
  }, [order?.orderCode]);

  useEffect(() => {
    if (!order) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !lightboxUrl) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [order, lightboxUrl, onClose]);

  const statusMeta = order ? STATUS_META[order.status] : STATUS_META.ON_TRACK;
  const progressPct =
    order && order.totalQty > 0
      ? Math.min(100, Math.round((order.completedQty / order.totalQty) * 100))
      : 0;

  const assignedWorkers = useMemo(
    () =>
      order
        ? order.assignedWorkerIds
            .map((id) => workers.find((w) => w.workerId === id))
            .filter((w): w is Worker => Boolean(w))
        : [],
    [order, workers],
  );

  const timelineItems = useMemo<TimelineItem[]>(() => {
    if (!order) return [];
    const codeUpper = order.orderCode.toUpperCase();
    const items: TimelineItem[] = [];

    for (const evt of floorEvents) {
      if (evt.orderCode && evt.orderCode.toUpperCase() === codeUpper) {
        items.push({
          kind: "event",
          id: `evt-${evt.eventId}`,
          timestamp: evt.createdAt,
          event: evt,
        });
      }
    }

    for (const appr of approvals) {
      if (appr.orderCode && appr.orderCode.toUpperCase() === codeUpper) {
        items.push({
          kind: "approval",
          id: `appr-${appr.approvalId}`,
          timestamp: appr.resolvedAt ?? appr.createdAt,
          approval: appr,
        });
      }
    }

    return items.sort(
      (a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp),
    );
  }, [order, floorEvents, approvals]);

  const whySummary = order ? buildWhyStatusSummary(order, referenceIso) : null;

  return (
    <AnimatePresence>
      {order && (
        <motion.div
          key="order-detail-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-50 flex justify-end bg-[#111827]/45 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="order-detail-title"
          onClick={onClose}
        >
          <motion.aside
            key={order.orderCode}
            initial={prefersReducedMotion ? { opacity: 0 } : { x: "100%" }}
            animate={{ x: 0, opacity: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { x: "100%" }}
            transition={{ type: "spring", stiffness: 360, damping: 34 }}
            className="flex h-full w-full max-w-[520px] flex-col border-l border-[#E2DFD7] bg-[#F7F6F2] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="shrink-0 border-b border-[#E2DFD7] bg-white px-6 py-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-lg bg-[#111827] px-2.5 py-1 font-mono text-sm font-bold text-white">
                      {order.orderCode}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 text-sm font-semibold ${statusMeta.badgeClass}`}
                    >
                      {statusMeta.label}
                    </span>
                  </div>
                  <h2
                    id="order-detail-title"
                    className="mt-2.5 text-xl font-bold tracking-tight text-[#111827]"
                  >
                    {order.productName}
                  </h2>
                  <p className="mt-1 text-base text-[#4B5563]">
                    {order.clientName}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close order details"
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#4B5563] transition-colors hover:bg-[#F7F6F2] hover:text-[#111827] cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Scrollable Details */}
            <div className="kp-scroll flex-1 space-y-5 overflow-y-auto p-6">
              {/* "Why This Status?" Summary Box */}
              {whySummary && (
                <section
                  className={`rounded-2xl border p-4 shadow-2xs ${whySummary.toneClass}`}
                >
                  <div className="flex items-start gap-2.5">
                    <Info
                      className={`mt-0.5 h-5 w-5 shrink-0 ${whySummary.iconColor}`}
                    />
                    <div>
                      <h3 className="text-sm font-bold uppercase tracking-wide">
                        {whySummary.title}
                      </h3>
                      <p className="mt-1 text-base leading-relaxed text-[#111827]">
                        {whySummary.body}
                      </p>
                    </div>
                  </div>
                </section>
              )}

              {/* Production Progress Card */}
              <section className="rounded-2xl border border-[#E2DFD7] bg-white p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[#4B5563]">
                    Stage:{" "}
                    <strong className="text-[#111827]">
                      {order.currentStage}
                    </strong>
                  </span>
                  <span className="font-mono text-sm font-bold text-[#111827] tabular-nums">
                    {progressPct}% complete
                  </span>
                </div>

                <p className="mt-2 font-mono text-2xl font-bold text-[#111827] tabular-nums">
                  {order.completedQty} / {order.totalQty}{" "}
                  <span className="font-sans text-base font-medium text-[#4B5563]">
                    pieces
                  </span>
                </p>

                <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-[#EFECE4]">
                  <motion.div
                    initial={false}
                    animate={{ width: `${progressPct}%` }}
                    transition={{ type: "spring", stiffness: 160, damping: 24 }}
                    className={`h-full rounded-full ${statusMeta.barClass}`}
                  />
                </div>

                {order.defectQty > 0 && (
                  <div className="mt-4 flex items-center gap-2 rounded-xl border border-[#FECDD3] bg-[#FFF1F2] px-3.5 py-2.5 text-sm font-semibold text-[#BE123C]">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>
                      {order.defectQty} defective piece
                      {order.defectQty > 1 ? "s" : ""} reported by karigar
                    </span>
                  </div>
                )}
              </section>

              {/* Deadline & Financial Breakdown */}
              <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div className="rounded-2xl border border-[#E2DFD7] bg-white p-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#4B5563]">
                    <CalendarClock className="h-4 w-4 text-[#065F46]" />
                    <span>Export Deadline</span>
                  </div>
                  <p className="mt-2 text-base font-bold text-[#111827]">
                    {formatRelativeDeadline(order.deadlineIso, referenceIso)}
                  </p>
                  <p className="mt-0.5 font-mono text-sm text-[#4B5563] tabular-nums">
                    ETA: {formatHoursRemaining(order.estimatedHoursRemaining)}
                  </p>
                </div>

                <div
                  className={`rounded-2xl border p-4 ${
                    order.status === "DELAYED" || order.status === "AT_RISK"
                      ? "border-[#FECDD3] bg-[#FFF1F2]"
                      : "border-[#E2DFD7] bg-white"
                  }`}
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#4B5563]">
                    <ShieldAlert
                      className={`h-4 w-4 ${
                        order.status === "DELAYED" || order.status === "AT_RISK"
                          ? "text-[#BE123C]"
                          : "text-[#065F46]"
                      }`}
                    />
                    <span>Late Penalty Clause</span>
                  </div>
                  <p
                    className={`mt-2 font-mono text-xl font-bold tabular-nums ${
                      order.status === "DELAYED" || order.status === "AT_RISK"
                        ? "text-[#BE123C]"
                        : "text-[#111827]"
                    }`}
                  >
                    {formatPkr(order.latePenaltyPkr)}
                  </p>
                  <p className="mt-0.5 font-mono text-sm text-[#4B5563] tabular-nums">
                    Unit price: {formatPkr(order.unitPricePkr)}
                  </p>
                </div>
              </section>

              {/* Interactive Assigned Karigar Pills */}
              <section className="rounded-2xl border border-[#E2DFD7] bg-white p-5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-base font-bold text-[#111827]">
                    <Users className="h-5 w-5 text-[#065F46]" />
                    <span>Assigned Karigars ({assignedWorkers.length})</span>
                  </div>
                  {assignedWorkers.length > 0 && (
                    <span className="text-xs font-medium text-[#4B5563]">
                      Tap to inspect pay
                    </span>
                  )}
                </div>

                {assignedWorkers.length === 0 ? (
                  <p className="mt-3 text-base text-[#4B5563]">
                    No karigars currently assigned.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2">
                    {assignedWorkers.map((worker) => {
                      const isExpanded = expandedWorkerId === worker.workerId;
                      return (
                        <div
                          key={worker.workerId}
                          className="overflow-hidden rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] transition-colors hover:border-[#065F46]/40"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedWorkerId(
                                isExpanded ? null : worker.workerId,
                              )
                            }
                            aria-expanded={isExpanded}
                            className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left cursor-pointer"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-base font-bold text-[#111827]">
                                {worker.name}
                              </p>
                              <p className="text-sm text-[#4B5563]">
                                {worker.role} · {worker.station}
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              <span
                                className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                                  worker.isAvailable
                                    ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
                                    : "border-[#FECDD3] bg-[#FFF1F2] text-[#BE123C]"
                                }`}
                              >
                                {worker.isAvailable ? "Active" : "Absent"}
                              </span>
                              <ChevronDown
                                className={`h-4 w-4 text-[#4B5563] transition-transform ${
                                  isExpanded ? "rotate-180" : ""
                                }`}
                              />
                            </div>
                          </button>

                          <AnimatePresence initial={false}>
                            {isExpanded && (
                              <motion.div
                                initial={{ height: 0, opacity: 0 }}
                                animate={{ height: "auto", opacity: 1 }}
                                exit={{ height: 0, opacity: 0 }}
                                transition={{ duration: 0.2 }}
                                className="overflow-hidden border-t border-[#E2DFD7] bg-white px-4 py-3"
                              >
                                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                                  <div className="rounded-lg bg-[#F7F6F2] p-2">
                                    <p className="text-[#4B5563]">Today</p>
                                    <p className="mt-0.5 font-mono text-sm font-bold text-[#111827] tabular-nums">
                                      {worker.piecesCompletedToday} pcs
                                    </p>
                                  </div>
                                  <div className="rounded-lg bg-[#F7F6F2] p-2">
                                    <p className="text-[#4B5563]">Rate</p>
                                    <p className="mt-0.5 font-mono text-sm font-bold text-[#111827] tabular-nums">
                                      {formatPkr(worker.pieceRatePkr)}
                                    </p>
                                  </div>
                                  <div className="rounded-lg bg-[#ECFDF5] p-2">
                                    <p className="text-[#065F46]">Accrued</p>
                                    <p className="mt-0.5 font-mono text-sm font-bold text-[#047857] tabular-nums">
                                      {formatPkr(worker.accruedWagePkr)}
                                    </p>
                                  </div>
                                </div>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Workshop Notes */}
              {order.notes && (
                <section className="rounded-2xl border border-[#E2DFD7] bg-white p-5">
                  <div className="flex items-center gap-2 text-base font-bold text-[#111827]">
                    <FileText className="h-5 w-5 text-[#065F46]" />
                    <span>Order Notes</span>
                  </div>
                  <p className="mt-2 text-base leading-relaxed text-[#374151]">
                    {order.notes}
                  </p>
                </section>
              )}

              {/* Chronological Visual Activity & Ripple Timeline */}
              <section className="rounded-2xl border border-[#E2DFD7] bg-white p-5">
                <div className="flex items-center gap-2 text-base font-bold text-[#111827]">
                  <MessageSquare className="h-5 w-5 text-[#065F46]" />
                  <span>Activity &amp; Ripple Timeline ({timelineItems.length})</span>
                </div>

                {timelineItems.length === 0 ? (
                  <p className="mt-3 text-base text-[#4B5563]">
                    No karigar updates or AI approvals logged for{" "}
                    {order.orderCode} yet.
                  </p>
                ) : (
                  <ol className="mt-4 space-y-3 border-l-2 border-[#E2DFD7] pl-4">
                    {timelineItems.map((item) => {
                      if (item.kind === "event") {
                        const evt = item.event;
                        const previewUrl = resolveMediaUrl(
                          evt.defectAssessment?.imagePreviewUrl,
                        );
                        return (
                          <li
                            key={item.id}
                            className="relative rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] p-3.5"
                          >
                            <span className="absolute -left-[23px] top-4 h-3 w-3 rounded-full border-2 border-white bg-[#065F46]" />
                            <div className="flex items-center justify-between gap-2 text-sm">
                              <span className="font-bold text-[#111827]">
                                {evt.submittedBy} · {evt.station}
                              </span>
                              <span className="font-mono text-xs text-[#4B5563] tabular-nums">
                                {formatTimePkt(evt.createdAt)}
                              </span>
                            </div>
                            <p className="mt-1.5 text-base leading-relaxed text-[#374151]">
                              {evt.rawText ||
                                evt.transcript ||
                                "Media karigar report"}
                            </p>
                            {previewUrl && (
                              <button
                                type="button"
                                onClick={() => setLightboxUrl(previewUrl)}
                                className="mt-2.5 block overflow-hidden rounded-xl border border-[#E2DFD7] cursor-pointer"
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={previewUrl}
                                  alt={`Karigar evidence for ${order.orderCode}`}
                                  className="h-24 w-36 object-cover"
                                />
                              </button>
                            )}
                          </li>
                        );
                      }

                      const appr = item.approval;
                      const isPending = appr.status === "PENDING";
                      return (
                        <li
                          key={item.id}
                          className={`relative rounded-xl border p-3.5 ${
                            isPending
                              ? "border-[#FDE68A] bg-[#FEF3C7]/60"
                              : "border-[#A7F3D0] bg-[#ECFDF5]/65"
                          }`}
                        >
                          <span
                            className={`absolute -left-[23px] top-4 h-3 w-3 rounded-full border-2 border-white ${
                              isPending ? "bg-[#B45309]" : "bg-[#047857]"
                            }`}
                          />
                          <div className="flex items-center justify-between gap-2 text-sm">
                            <span className="inline-flex items-center gap-1.5 font-bold text-[#111827]">
                              {isPending ? (
                                <BellRing className="h-4 w-4 text-[#B45309]" />
                              ) : (
                                <CheckCircle2 className="h-4 w-4 text-[#047857]" />
                              )}
                              <span>
                                {isPending
                                  ? "HITL Approval Paused"
                                  : `HITL ${appr.status.replace("_", " ")}`}
                              </span>
                            </span>
                            <span className="font-mono text-xs text-[#4B5563] tabular-nums">
                              {formatTimePkt(item.timestamp)}
                            </span>
                          </div>
                          <p className="mt-1 text-sm font-semibold text-[#111827]">
                            {appr.title}
                          </p>
                          <p className="mt-0.5 text-sm text-[#374151]">
                            {appr.contextSummary}
                          </p>
                          {onOpenApproval && (
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onOpenApproval(appr.approvalId);
                              }}
                              className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-[#065F46] underline underline-offset-4 hover:text-[#047857] cursor-pointer"
                            >
                              <span>
                                {isPending
                                  ? "Review in Approval Queue →"
                                  : "Inspect Approval Proof →"}
                              </span>
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                )}
              </section>
            </div>

            {/* Footer */}
            <div className="shrink-0 border-t border-[#E2DFD7] bg-white px-6 py-4">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-[#065F46] text-base font-semibold text-white transition-colors hover:bg-[#047857] cursor-pointer"
              >
                Done
              </button>
            </div>
          </motion.aside>

          <ImageLightboxModal
            imageUrl={lightboxUrl}
            caption={`Karigar defect photo · ${order.orderCode}`}
            onClose={() => setLightboxUrl(null)}
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
