"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { PackageOpen } from "lucide-react";
import type { Order, ProductionStage } from "@/types/contracts";
import { OrderCard } from "@/components/owner/OrderCard";

const STAGES: {
  id: ProductionStage;
  label: string;
  accentDot: string;
}[] = [
  {
    id: "CUTTING",
    label: "Cutting",
    accentDot: "bg-[#4B5563]",
  },
  {
    id: "STITCHING",
    label: "Stitching",
    accentDot: "bg-[#065F46]",
  },
  {
    id: "QC",
    label: "Quality Check",
    accentDot: "bg-[#B45309]",
  },
  {
    id: "DISPATCH",
    label: "Dispatch",
    accentDot: "bg-[#047857]",
  },
];

export interface StageFocusRequest {
  stage: ProductionStage;
  seq: number;
}

interface KanbanBoardProps {
  orders: Order[];
  recentlyUpdatedOrderCodes: Set<string>;
  onSelectOrder: (order: Order) => void;
  stageFocusRequest?: StageFocusRequest | null;
}

export function KanbanBoard({
  orders,
  recentlyUpdatedOrderCodes,
  onSelectOrder,
  stageFocusRequest,
}: KanbanBoardProps) {
  const prefersReducedMotion = useReducedMotion();
  const [activeStage, setActiveStage] = useState<ProductionStage>("STITCHING");
  const lastDisruptionSigRef = useRef<string>("");

  // Explicit focus request (e.g., clicking the top crimson alert strip)
  useEffect(() => {
    if (stageFocusRequest) {
      setActiveStage(stageFocusRequest.stage);
    }
  }, [stageFocusRequest]);

  // Smart auto-focus when a live disruption flips an order to DELAYED
  useEffect(() => {
    if (recentlyUpdatedOrderCodes.size === 0) {
      lastDisruptionSigRef.current = "";
      return;
    }

    const newlyDelayed = orders.filter(
      (order) =>
        order.status === "DELAYED" &&
        recentlyUpdatedOrderCodes.has(order.orderCode),
    );

    if (newlyDelayed.length === 0) {
      return;
    }

    const sig = newlyDelayed
      .map((o) => `${o.orderCode}:${o.currentStage}`)
      .sort()
      .join("|");

    if (sig !== lastDisruptionSigRef.current) {
      lastDisruptionSigRef.current = sig;
      setActiveStage(newlyDelayed[0].currentStage);
    }
  }, [orders, recentlyUpdatedOrderCodes]);

  const ordersByStage = useMemo(() => {
    const grouped: Record<ProductionStage, Order[]> = {
      CUTTING: [],
      STITCHING: [],
      QC: [],
      DISPATCH: [],
    };
    for (const order of orders) {
      grouped[order.currentStage].push(order);
    }
    const priority: Record<Order["status"], number> = {
      DELAYED: 0,
      AT_RISK: 1,
      ON_TRACK: 2,
      COMPLETED: 3,
    };
    for (const stage of Object.keys(grouped) as ProductionStage[]) {
      grouped[stage].sort((a, b) => {
        const diff = priority[a.status] - priority[b.status];
        if (diff !== 0) return diff;
        return a.orderCode.localeCompare(b.orderCode);
      });
    }
    return grouped;
  }, [orders]);

  const activeStageMeta =
    STAGES.find((stage) => stage.id === activeStage) ?? STAGES[1];
  const activeOrders = ordersByStage[activeStage];

  return (
    <section aria-label="4-stage production orders board" className="w-full">
      {/* Unified Top 4-Stage Panel Selector (Desktop & Mobile) */}
      <div
        role="tablist"
        aria-label="Production stages"
        className="grid grid-cols-2 gap-3 rounded-2xl border border-[#E2DFD7] bg-[#F1EFE9]/80 p-2 md:grid-cols-4"
      >
        {STAGES.map((stageMeta) => {
          const stageOrders = ordersByStage[stageMeta.id];
          const count = stageOrders.length;
          const active = activeStage === stageMeta.id;
          const hasAlert = stageOrders.some(
            (o) => o.status === "DELAYED" || o.status === "AT_RISK",
          );

          return (
            <button
              key={stageMeta.id}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`orders-stage-panel-${stageMeta.id}`}
              id={`orders-stage-tab-${stageMeta.id}`}
              onClick={() => setActiveStage(stageMeta.id)}
              className={`relative flex min-h-12 w-full items-center justify-between gap-2 rounded-xl border px-4 py-3 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#065F46] cursor-pointer ${
                active
                  ? "border-[#065F46] text-white"
                  : "border-[#E2DFD7] bg-white text-[#374151] hover:border-[#CFCBC0] hover:text-[#111827]"
              }`}
            >
              {active && (
                <motion.span
                  layoutId="orders-stage-tab"
                  transition={
                    prefersReducedMotion
                      ? { duration: 0.08 }
                      : { type: "spring", stiffness: 420, damping: 32 }
                  }
                  className="absolute inset-0 rounded-[11px] bg-[#065F46] shadow-xs"
                />
              )}

              <span className="relative z-10 flex min-w-0 items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                    active ? "bg-[#A7F3D0]" : stageMeta.accentDot
                  }`}
                />
                <span className="truncate text-[15px] font-semibold whitespace-nowrap sm:text-base">
                  {stageMeta.label}
                </span>
              </span>

              <span className="relative z-10 flex shrink-0 items-center gap-2">
                {hasAlert && (
                  <span
                    className="relative flex h-2.5 w-2.5 shrink-0"
                    title="Order delayed or at risk in this stage"
                    aria-label="Urgent attention needed"
                  >
                    {!prefersReducedMotion && (
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#FB7185] opacity-80" />
                    )}
                    <span
                      className={`relative inline-flex h-2.5 w-2.5 rounded-full bg-[#BE123C] ${
                        active ? "ring-2 ring-white" : ""
                      }`}
                    />
                  </span>
                )}
                <span
                  className={`inline-flex h-7 min-w-7 items-center justify-center rounded-full px-2 font-mono text-sm font-bold tabular-nums ${
                    active
                      ? "bg-white/20 text-white"
                      : "bg-[#F7F6F2] text-[#111827] ring-1 ring-[#E2DFD7]"
                  }`}
                >
                  {count}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {/* Full-Width Spacious Order Cards for Active Stage */}
      <div
        role="tabpanel"
        id={`orders-stage-panel-${activeStage}`}
        aria-labelledby={`orders-stage-tab-${activeStage}`}
        className="mt-5 w-full"
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={activeStage}
            initial={
              prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 8 }
            }
            animate={{ opacity: 1, y: 0 }}
            exit={
              prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }
            }
            transition={
              prefersReducedMotion
                ? { duration: 0.01 }
                : { duration: 0.2, ease: [0.22, 1, 0.36, 1] }
            }
            className="flex w-full flex-col gap-4"
          >
            {activeOrders.length === 0 ? (
              <div className="flex min-h-[168px] w-full flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed border-[#CFCBC0] bg-white/80 px-6 py-10 text-center">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] text-[#4B5563]">
                  <PackageOpen className="h-5 w-5" />
                </span>
                <p className="text-base font-semibold text-[#111827]">
                  No orders currently in {activeStageMeta.label}
                </p>
                <p className="text-sm text-[#4B5563]">
                  Select another stage above to inspect active workshop batches.
                </p>
              </div>
            ) : (
              activeOrders.map((order) => (
                <OrderCard
                  key={order.orderId}
                  order={order}
                  isRecentlyUpdated={recentlyUpdatedOrderCodes.has(
                    order.orderCode,
                  )}
                  onSelect={onSelectOrder}
                />
              ))
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
}
