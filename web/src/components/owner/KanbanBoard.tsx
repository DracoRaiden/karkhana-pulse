"use client";

import React, { useMemo, useState } from "react";
import { motion } from "framer-motion";
import type { Order, ProductionStage } from "@/types/contracts";
import { OrderCard } from "@/components/owner/OrderCard";

const STAGES: {
  id: ProductionStage;
  label: string;
  shortLabel: string;
  accentDot: string;
}[] = [
  {
    id: "CUTTING",
    label: "Cutting",
    shortLabel: "Cutting",
    accentDot: "bg-[#4B5563]",
  },
  {
    id: "STITCHING",
    label: "Stitching",
    shortLabel: "Stitching",
    accentDot: "bg-[#065F46]",
  },
  {
    id: "QC",
    label: "Quality Check",
    shortLabel: "QC",
    accentDot: "bg-[#B45309]",
  },
  {
    id: "DISPATCH",
    label: "Dispatch",
    shortLabel: "Dispatch",
    accentDot: "bg-[#047857]",
  },
];

interface KanbanBoardProps {
  orders: Order[];
  recentlyUpdatedOrderCodes: Set<string>;
  onSelectOrder: (order: Order) => void;
}

export function KanbanBoard({
  orders,
  recentlyUpdatedOrderCodes,
  onSelectOrder,
}: KanbanBoardProps) {
  const [mobileStage, setMobileStage] = useState<ProductionStage>("STITCHING");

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

  const renderColumn = (stageMeta: (typeof STAGES)[number]) => {
    const columnOrders = ordersByStage[stageMeta.id];
    const hasAlert = columnOrders.some(
      (o) => o.status === "DELAYED" || o.status === "AT_RISK",
    );

    return (
      <div
        key={stageMeta.id}
        className="flex min-h-[360px] flex-col rounded-2xl border border-[#E2DFD7] bg-[#EFECE4]/70 p-3.5"
      >
        {/* Column Header */}
        <div className="mb-3.5 flex items-center justify-between px-1">
          <div className="flex items-center gap-2">
            <span className={`h-2.5 w-2.5 rounded-full ${stageMeta.accentDot}`} />
            <h2 className="text-sm font-bold uppercase tracking-wider text-[#111827]">
              {stageMeta.label}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            {hasAlert && (
              <span
                className="h-2.5 w-2.5 rounded-full bg-[#BE123C]"
                title="Order delayed or at risk"
              />
            )}
            <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-full bg-white px-2 font-mono text-sm font-bold text-[#111827] ring-1 ring-[#E2DFD7] tabular-nums">
              {columnOrders.length}
            </span>
          </div>
        </div>

        {/* Cards Stack */}
        {columnOrders.length === 0 ? (
          <div className="flex flex-1 items-center justify-center rounded-2xl border border-dashed border-[#CFCBC0] bg-white/60 p-6 text-center">
            <p className="text-base text-[#4B5563]">
              No orders in {stageMeta.label}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {columnOrders.map((order) => (
              <OrderCard
                key={order.orderId}
                order={order}
                isRecentlyUpdated={recentlyUpdatedOrderCodes.has(
                  order.orderCode,
                )}
                onSelect={onSelectOrder}
              />
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <section aria-label="4-stage production twin kanban">
      {/* Mobile / Tablet Scrollable Stage Tabs (< lg) */}
      <div className="mb-4 flex gap-2 overflow-x-auto pb-1 lg:hidden">
        {STAGES.map((st) => {
          const count = ordersByStage[st.id].length;
          const active = mobileStage === st.id;
          const hasAlert = ordersByStage[st.id].some(
            (o) => o.status === "DELAYED" || o.status === "AT_RISK",
          );
          return (
            <button
              key={st.id}
              type="button"
              onClick={() => setMobileStage(st.id)}
              className={`relative inline-flex min-h-12 shrink-0 items-center gap-2 rounded-xl border px-4 text-[15px] font-semibold transition-colors cursor-pointer ${
                active
                  ? "border-[#065F46] text-white"
                  : "border-[#E2DFD7] bg-white text-[#374151] hover:bg-[#F7F6F2]"
              }`}
            >
              {active && (
                <motion.span
                  layoutId="kanban-mobile-stage-pill"
                  transition={{ type: "spring", stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-[11px] bg-[#065F46] shadow-xs"
                />
              )}
              <span className="relative z-10">{st.shortLabel}</span>
              <span
                className={`relative z-10 rounded-full px-2 py-0.5 font-mono text-sm font-bold tabular-nums ${
                  active
                    ? "bg-white/20 text-white"
                    : "bg-[#F7F6F2] text-[#111827]"
                }`}
              >
                {count}
              </span>
              {hasAlert && (
                <span className="relative z-10 h-2.5 w-2.5 rounded-full bg-[#BE123C] ring-2 ring-white" />
              )}
            </button>
          );
        })}
      </div>

      {/* Mobile Single Active Stage */}
      <div className="lg:hidden">
        {renderColumn(STAGES.find((s) => s.id === mobileStage) ?? STAGES[1])}
      </div>

      {/* Desktop 4-Column Kanban Grid */}
      <div className="hidden gap-5 lg:grid lg:grid-cols-4">
        {STAGES.map((stageMeta) => renderColumn(stageMeta))}
      </div>
    </section>
  );
}
