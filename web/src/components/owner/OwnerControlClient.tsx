"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BellRing,
  Compass,
  Kanban,
  RefreshCw,
  Smartphone,
  UploadCloud,
  Wallet,
} from "lucide-react";
import type {
  ApprovalDecisionRequest,
  BootstrapResponse,
} from "@/types/contracts";
import { useWorkshopSync } from "@/hooks/useWorkshopSync";
import { ApiError, submitApprovalDecision } from "@/lib/api";
import { formatPkr, formatTimePkt } from "@/lib/format";
import { ValueKpiStrip } from "@/components/owner/ValueKpiStrip";
import { ProfitShieldBanner } from "@/components/owner/ProfitShieldBanner";
import { KanbanBoard } from "@/components/owner/KanbanBoard";
import { HitlApprovalDrawer } from "@/components/owner/HitlApprovalDrawer";
import { BootstrapPanel } from "@/components/owner/BootstrapPanel";
import { KarigarWagesStockPanel } from "@/components/owner/KarigarWagesStockPanel";
import { JudgeTourPopover } from "@/components/owner/JudgeTourPopover";

type OwnerTab = "twin" | "wages-stock" | "bootstrap";

export function OwnerControlClient() {
  const {
    state,
    loading,
    error,
    recentlyUpdatedOrderCodes,
    applySnapshot,
    refreshState,
    pushToast,
  } = useWorkshopSync();

  const [activeTab, setActiveTab] = useState<OwnerTab>("twin");
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [focusApprovalId, setFocusApprovalId] = useState<string | null>(null);
  const [tourOpen, setTourOpen] = useState<boolean>(false);

  const threatenedOrders = useMemo(() => {
    const orders = state?.orders ?? [];
    return orders.filter(
      (o) => o.status === "AT_RISK" || o.status === "DELAYED",
    );
  }, [state?.orders]);

  const pendingApprovals = state?.pendingApprovals ?? [];
  const resolvedApprovals = state?.resolvedApprovals ?? [];
  const workersCount = state?.workers.length ?? 0;
  const stockCount = state?.stock.length ?? 0;
  const lowStockCount = useMemo(
    () =>
      (state?.stock ?? []).filter((s) => s.currentQty < s.reorderThreshold)
        .length,
    [state?.stock],
  );

  const openApprovalsDrawer = (approvalId?: string) => {
    setFocusApprovalId(approvalId ?? null);
    setDrawerOpen(true);
  };

  const handleCloseDrawer = () => {
    setDrawerOpen(false);
    setFocusApprovalId(null);
  };

  const handleOpenFloorQr = () => {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("karkhana:open-floor-qr"));
    }
  };

  const handleBootstrapped = (response: BootstrapResponse) => {
    applySnapshot(
      response.state,
      response.state.orders.map((o) => o.orderCode),
    );
    pushToast({
      title: "Digital Production Twin Seeded",
      description: `${response.ordersSeeded} orders, ${response.workersSeeded} karigars, and ${response.stockSeeded} stock SKUs are now live.`,
      tone: "success",
      durationMs: 5000,
    });
  };

  const handleApprovalDecision = async (
    approvalId: string,
    req: ApprovalDecisionRequest,
  ) => {
    try {
      const response = await submitApprovalDecision(approvalId, req);
      const highlightCodes = response.approval.orderCode
        ? [response.approval.orderCode]
        : undefined;
      applySnapshot(response.updatedState, highlightCodes);

      if (req.decision === "REJECT") {
        pushToast({
          title: "Proposal rejected",
          description: `${response.approval.title} marked rejected.`,
          tone: "info",
        });
      } else {
        const netMsg =
          response.approval.netPkrSaved > 0
            ? `${formatPkr(response.approval.netPkrSaved)} net added to PKR Protected Today.`
            : "Workshop twin updated and dispatch instructions logged.";
        pushToast({
          title:
            req.decision === "EDIT_APPROVE"
              ? "Edited & Approved"
              : "Recovery Approved",
          description: netMsg,
          tone: "success",
          durationMs: 5000,
        });
      }
    } catch (err) {
      const detail =
        err instanceof ApiError
          ? err.detail
          : "Could not submit approval decision.";
      pushToast({
        title: "Approval decision failed",
        description: detail,
        tone: "error",
      });
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 pt-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-6 lg:pt-6">
      {/* Owner Sub-Header & Phase-4-Ready Navigation Tabs */}
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
              Owner Mission Control
            </h1>
            {state?.lastUpdated && (
              <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-500 tabular-nums">
                Synced {formatTimePkt(state.lastUpdated)} PKT
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Al-Faisal Stitching Unit · Real-time Digital Production Twin &amp;
            HITL Control Tower
          </p>
        </div>

        {/* Right Action Slot (Phase 4 plugs Judge Tour + Audit Drawer buttons cleanly here) */}
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/floor"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50"
          >
            <Smartphone className="h-3.5 w-3.5 text-slate-500" />
            <span>Open Floor App</span>
          </Link>

          <button
            type="button"
            onClick={() => openApprovalsDrawer()}
            className={`inline-flex h-9 items-center gap-2 rounded-xl px-3.5 text-xs font-semibold shadow-2xs transition-all cursor-pointer ${
              pendingApprovals.length > 0
                ? "bg-amber-500 text-white hover:bg-amber-600"
                : "bg-slate-900 text-white hover:bg-slate-800"
            }`}
          >
            <BellRing className="h-3.5 w-3.5" />
            <span>Approvals ({pendingApprovals.length})</span>
          </button>
        </div>
      </div>

      {/* Phase-4-Ready Module Tab Bar */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Owner control modules"
          className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "twin"}
            onClick={() => setActiveTab("twin")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
              activeTab === "twin"
                ? "bg-slate-900 text-white shadow-2xs"
                : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
            }`}
          >
            <Kanban className="h-3.5 w-3.5" />
            <span>Production Twin</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "wages-stock"}
            onClick={() => setActiveTab("wages-stock")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
              activeTab === "wages-stock"
                ? "bg-slate-900 text-white shadow-2xs"
                : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
            }`}
          >
            <Wallet className="h-3.5 w-3.5" />
            <span>Karigar Wages &amp; Stock</span>
            <span
              className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                activeTab === "wages-stock"
                  ? "bg-white/20 text-white"
                  : lowStockCount > 0
                    ? "bg-amber-100 text-amber-800"
                    : "bg-slate-100 text-slate-600"
              }`}
            >
              {workersCount}·{stockCount}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "bootstrap"}
            onClick={() => setActiveTab("bootstrap")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
              activeTab === "bootstrap"
                ? "bg-slate-900 text-white shadow-2xs"
                : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
            }`}
          >
            <UploadCloud className="h-3.5 w-3.5" />
            <span>Day-0 Bootstrap</span>
          </button>
        </div>

        {/* Phase-4 Toolbar: Judge Interactive Tour Trigger */}
        <div
          data-slot="phase4-owner-toolbar"
          className="flex items-center gap-2.5"
        >
          <span className="hidden text-[11px] text-slate-400 md:inline">
            4-Stage Live Twin · WebSocket Enabled
          </span>
          <button
            type="button"
            onClick={() => setTourOpen((v) => !v)}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors cursor-pointer ${
              tourOpen
                ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
            }`}
          >
            <Compass className="h-3.5 w-3.5 text-emerald-600" />
            <span>Judge Tour</span>
          </button>
        </div>
      </div>

      {/* API Offline Banner (only if backend unreachable) */}
      {error && !state && (
        <div className="mt-5 flex flex-col items-start justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50/80 p-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <div>
              <p className="text-xs font-bold text-rose-900">
                FastAPI backend unreachable
              </p>
              <p className="mt-0.5 text-xs text-rose-700">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void refreshState()}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 text-xs font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* TAB 1: Production Twin */}
      {activeTab === "twin" && (
        <div className="mt-5 space-y-5">
          {/* 4-Card Executive KPI Strip */}
          <ValueKpiStrip
            state={state}
            loading={loading}
            onOpenApprovals={() => openApprovalsDrawer()}
          />

          {/* Conditional Profit Shield Banner */}
          <ProfitShieldBanner
            pkrAtRisk={state?.pkrAtRisk ?? 0}
            threatenedOrders={threatenedOrders}
            pendingApprovalCount={pendingApprovals.length}
            onReviewOptions={() => openApprovalsDrawer()}
          />

          {/* 4-Column Kanban Production Twin */}
          <KanbanBoard
            orders={state?.orders ?? []}
            workers={state?.workers ?? []}
            referenceIso={state?.lastUpdated}
            recentlyUpdatedOrderCodes={recentlyUpdatedOrderCodes}
          />
        </div>
      )}

      {/* TAB 2: Karigar Wages & Raw Material Stock */}
      {activeTab === "wages-stock" && (
        <KarigarWagesStockPanel
          workers={state?.workers ?? []}
          stock={state?.stock ?? []}
          pendingApprovals={pendingApprovals}
          referenceIso={state?.lastUpdated}
          onReviewApproval={(approvalId) => openApprovalsDrawer(approvalId)}
          onPaySlipCopied={(workerName, lang) =>
            pushToast({
              title: "WhatsApp Pay Slip copied",
              description: `${workerName}'s ${
                lang === "romanUrdu" ? "Roman Urdu" : "English"
              } pay slip is ready to paste into WhatsApp.`,
              tone: "success",
              durationMs: 3500,
            })
          }
        />
      )}

      {/* TAB 3: Day-0 Zero-Training Bootstrap */}
      {activeTab === "bootstrap" && (
        <BootstrapPanel
          currentOrdersCount={state?.orders.length ?? 0}
          currentWorkersCount={workersCount}
          currentStockCount={stockCount}
          onBootstrapped={handleBootstrapped}
          onViewTwin={() => setActiveTab("twin")}
          onError={(title, detail) =>
            pushToast({
              title,
              description: detail,
              tone: "error",
            })
          }
        />
      )}

      {/* Slide-Over HITL Approval Queue Drawer */}
      <HitlApprovalDrawer
        open={drawerOpen}
        onClose={handleCloseDrawer}
        pendingApprovals={pendingApprovals}
        resolvedApprovals={resolvedApprovals}
        focusApprovalId={focusApprovalId}
        onDecide={handleApprovalDecision}
      />

      {/* Lightweight Non-Blocking Judge Interactive Tour */}
      <JudgeTourPopover
        open={tourOpen}
        onClose={() => setTourOpen(false)}
        onSelectTab={setActiveTab}
        onOpenApprovals={() => openApprovalsDrawer()}
        onOpenFloorQr={handleOpenFloorQr}
      />
    </div>
  );
}
