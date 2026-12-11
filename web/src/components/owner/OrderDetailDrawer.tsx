"use client";

import React, { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertCircle,
  CalendarClock,
  FileText,
  MessageSquare,
  ShieldAlert,
  Users,
  X,
} from "lucide-react";
import type {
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
  referenceIso?: string;
  onClose: () => void;
}

export function OrderDetailDrawer({
  order,
  workers,
  floorEvents,
  referenceIso,
  onClose,
}: OrderDetailDrawerProps) {
  const prefersReducedMotion = useReducedMotion();
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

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

  const assignedWorkers = order
    ? order.assignedWorkerIds
        .map((id) => workers.find((w) => w.workerId === id))
        .filter((w): w is Worker => Boolean(w))
    : [];

  const relatedEvents = order
    ? floorEvents
        .filter(
          (evt) =>
            evt.orderCode &&
            evt.orderCode.toUpperCase() === order.orderCode.toUpperCase(),
        )
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    : [];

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
            className="flex h-full w-full max-w-[500px] flex-col border-l border-[#E2DFD7] bg-[#F7F6F2] shadow-2xl"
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
              <p className="mt-1 text-base text-[#4B5563]">{order.clientName}</p>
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
          {/* Production Progress Card */}
          <section className="rounded-2xl border border-[#E2DFD7] bg-white p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-[#4B5563]">
                Stage: <strong className="text-[#111827]">{order.currentStage}</strong>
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
              <div
                className={`h-full rounded-full transition-all duration-500 ${statusMeta.barClass}`}
                style={{ width: `${progressPct}%` }}
              />
            </div>

            {order.defectQty > 0 && (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-[#FECDD3] bg-[#FFF1F2] px-3.5 py-2.5 text-sm font-semibold text-[#BE123C]">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>
                  {order.defectQty} defective piece
                  {order.defectQty > 1 ? "s" : ""} flagged on floor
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

          {/* Assigned Karigars */}
          <section className="rounded-2xl border border-[#E2DFD7] bg-white p-5">
            <div className="flex items-center gap-2 text-base font-bold text-[#111827]">
              <Users className="h-5 w-5 text-[#065F46]" />
              <span>Assigned Karigars ({assignedWorkers.length})</span>
            </div>

            {assignedWorkers.length === 0 ? (
              <p className="mt-3 text-base text-[#4B5563]">
                No karigars currently assigned.
              </p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {assignedWorkers.map((worker) => (
                  <div
                    key={worker.workerId}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] px-4 py-3"
                  >
                    <div>
                      <p className="text-base font-bold text-[#111827]">
                        {worker.name}
                      </p>
                      <p className="text-sm text-[#4B5563]">
                        {worker.role} · {worker.station}
                      </p>
                    </div>
                    <span
                      className={`rounded-full border px-3 py-1 text-sm font-semibold ${
                        worker.isAvailable
                          ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
                          : "border-[#FECDD3] bg-[#FFF1F2] text-[#BE123C]"
                      }`}
                    >
                      {worker.isAvailable ? "Active" : "Absent"}
                    </span>
                  </div>
                ))}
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

          {/* Related Floor Events */}
          <section className="rounded-2xl border border-[#E2DFD7] bg-white p-5">
            <div className="flex items-center gap-2 text-base font-bold text-[#111827]">
              <MessageSquare className="h-5 w-5 text-[#065F46]" />
              <span>Floor Activity ({relatedEvents.length})</span>
            </div>

            {relatedEvents.length === 0 ? (
              <p className="mt-3 text-base text-[#4B5563]">
                No floor reports logged for {order.orderCode} yet.
              </p>
            ) : (
              <div className="mt-3 space-y-3">
                {relatedEvents.map((evt) => {
                  const previewUrl = resolveMediaUrl(
                    evt.defectAssessment?.imagePreviewUrl,
                  );
                  return (
                    <div
                      key={evt.eventId}
                      className="rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] p-4"
                    >
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="font-bold text-[#111827]">
                          {evt.submittedBy} · {evt.station}
                        </span>
                        <span className="font-mono text-[#4B5563] tabular-nums">
                          {formatTimePkt(evt.createdAt)}
                        </span>
                      </div>
                      <p className="mt-1.5 text-base leading-relaxed text-[#374151]">
                        {evt.rawText || evt.transcript || "Media floor report"}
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
                            alt={`Floor evidence for ${order.orderCode}`}
                            className="h-24 w-36 object-cover"
                          />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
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
            caption={`Floor defect photo · ${order.orderCode}`}
            onClose={() => setLightboxUrl(null)}
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
