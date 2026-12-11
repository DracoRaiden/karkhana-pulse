"use client";

import React, { useMemo, useState } from "react";
import type { Order, ProductionStage, Worker } from "@/types/contracts";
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
    accentDot: "bg-slate-400",
  },
  {
    id: "STITCHING",
    label: "Stitching",
    shortLabel: "Stitching",
    accentDot: "bg-indigo-500",
  },
  {
    id: "QC",
    label: "Quality Check",
    shortLabel: "QC",
    accentDot: "bg-amber-500",
  },
  {
    id: "DISPATCH",
    label: "Dispatch",
    shortLabel: "Dispatch",
    accentDot: "bg-emerald-500",
  },
];

interface KanbanBoardProps {
  orders: Order[];
  workers: Worker[];
  referenceIso?: string;
  recentlyUpdatedOrderCodes: Set<string>;
}

export function KanbanBoard({
  orders,
  workers,
  referenceIso,
  recentlyUpdatedOrderCodes,
}: KanbanBoardProps) {
  const [mobileStage, setMobileStage] = useState<ProductionStage>("STITCHING");

  const workersById = useMemo(() => {
    const map = new Map<string, Worker>();
    for (const w of workers) {
      map.set(w.workerId, w);
    }
    return map;
  }, [workers]);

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
    // Sort delayed/at-risk orders first within each column for immediate scanability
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
        className="flex min-h-[340px] flex-col rounded-2xl border border-slate-200/90 bg-slate-100/60 p-3"
      >
        {/* Column Header */}
        <div className="mb-3 flex items-center justify-between px-1">
          <div className="flex items-center gap-2">
            <span className={`h-2 w-2 rounded-full ${stageMeta.accentDot}`} />
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              {stageMeta.label}
            </h2>
          </div>

          <div className="flex items-center gap-1.5">
            {hasAlert && (
              <span className="h-2 w-2 rounded-full bg-rose-500" />
            )}
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-white px-1.5 font-mono text-[11px] font-bold text-slate-700 ring-1 ring-slate-200 tabular-nums">
              {columnOrders.length}
            </span>
          </div>
        </div>

        {/* Cards Stack */}
        {columnOrders.length === 0 ? (
          <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-white/50 p-6 text-center">
            <p className="text-xs text-slate-400">
              No orders in {stageMeta.label}
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {columnOrders.map((order) => (
              <OrderCard
                key={order.orderId}
                order={order}
                workersById={workersById}
                referenceIso={referenceIso}
                isRecentlyUpdated={recentlyUpdatedOrderCodes.has(
                  order.orderCode,
                )}
              />
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <section aria-label="4-stage production twin kanban">
      {/* Mobile / Tablet Stage Tabs (< lg) */}
      <div className="mb-3 grid grid-cols-4 gap-1.5 lg:hidden">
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
              className={`relative flex flex-col items-center justify-center rounded-xl border px-2 py-2 text-center transition-all cursor-pointer ${
                active
                  ? "border-slate-900 bg-slate-900 text-white shadow-xs"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              {hasAlert && (
                <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-rose-500" />
              )}
              <span className="text-[11px] font-semibold">{st.shortLabel}</span>
              <span
                className={`mt-0.5 font-mono text-[10px] font-bold tabular-nums ${
                  active ? "text-emerald-300" : "text-slate-400"
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Mobile Single Active Stage */}
      <div className="lg:hidden">
        {renderColumn(
          STAGES.find((s) => s.id === mobileStage) ?? STAGES[1],
        )}
      </div>

      {/* Desktop 4-Column Kanban Grid */}
      <div className="hidden grid-cols-4 gap-4 lg:grid">
        {STAGES.map((stageMeta) => renderColumn(stageMeta))}
      </div>
    </section>
  );
}
