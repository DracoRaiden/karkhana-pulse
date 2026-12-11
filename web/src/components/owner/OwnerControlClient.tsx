"use client";

import React, { useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Kanban,
  Loader2,
  MessageCircle,
  Play,
  QrCode,
  RefreshCw,
  RotateCcw,
  Settings,
  Smartphone,
  Wallet,
} from "lucide-react";
import type {
  ApprovalDecisionRequest,
  BootstrapResponse,
  Order,
  ProductionStage,
} from "@/types/contracts";
import { useWorkshopSync } from "@/hooks/useWorkshopSync";
import {
  ApiError,
  requestUploadUrl,
  submitApprovalDecision,
  submitFloorEvent,
  uploadFileToPresignedUrl,
} from "@/lib/api";
import { DEMO_SCENARIOS } from "@/lib/demoScenarios";
import { formatPkr } from "@/lib/format";
import { ValueKpiStrip } from "@/components/owner/ValueKpiStrip";
import {
  KanbanBoard,
  type StageFocusRequest,
} from "@/components/owner/KanbanBoard";
import { OrderDetailDrawer } from "@/components/owner/OrderDetailDrawer";
import { ApprovalsPanel } from "@/components/owner/ApprovalsPanel";
import { KarigarWagesStockPanel } from "@/components/owner/KarigarWagesStockPanel";
import {
  CashAdvanceAndShiftPanel,
  PriceCreepAlertsBanner,
  SupplierBillScannerCard,
} from "@/components/owner/OwnerOperationsPanels";
import { BootstrapPanel } from "@/components/owner/BootstrapPanel";
import { DailyChatCopilot } from "@/components/owner/DailyChatCopilot";
import { FloorQrModal } from "@/components/shared/FloorQrModal";

type OwnerPanel = "orders" | "approvals" | "daily-chat" | "wages-stock" | "setup";

const PANEL_TITLES: Record<OwnerPanel, string> = {
  orders: "Orders",
  approvals: "Approvals",
  "daily-chat": "Daily Chat",
  "wages-stock": "Wages & Inventory",
  setup: "Setup",
};

export function OwnerControlClient() {
  const {
    state,
    loading,
    error,
    isResetting,
    recentlyUpdatedOrderCodes,
    applySnapshot,
    refreshState,
    resetDemo,
    pushToast,
  } = useWorkshopSync();

  const [activePanel, setActivePanel] = useState<OwnerPanel>("orders");
  const [focusApprovalId, setFocusApprovalId] = useState<string | null>(null);
  const [approvalsInitialTab, setApprovalsInitialTab] = useState<
    "pending" | "history" | undefined
  >(undefined);
  const [selectedOrderCode, setSelectedOrderCode] = useState<string | null>(
    null,
  );
  const [isSimulatingCrisis, setIsSimulatingCrisis] = useState<boolean>(false);
  const [qrOpen, setQrOpen] = useState<boolean>(false);
  const [stageFocusRequest, setStageFocusRequest] =
    useState<StageFocusRequest | null>(null);
  const ordersBoardRef = useRef<HTMLDivElement | null>(null);

  const focusStageOnBoard = (stage: ProductionStage) => {
    setStageFocusRequest((prev) => ({ stage, seq: (prev?.seq ?? 0) + 1 }));
    ordersBoardRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
    });
  };

  const pendingApprovals = useMemo(
    () => state?.pendingApprovals ?? [],
    [state?.pendingApprovals],
  );
  const resolvedApprovals = useMemo(
    () => state?.resolvedApprovals ?? [],
    [state?.resolvedApprovals],
  );
  const allApprovals = useMemo(
    () => [...pendingApprovals, ...resolvedApprovals],
    [pendingApprovals, resolvedApprovals],
  );

  const threatenedOrders = useMemo(
    () =>
      (state?.orders ?? []).filter(
        (o) => o.status === "DELAYED" || o.status === "AT_RISK",
      ),
    [state?.orders],
  );

  const hasLowStockOrHold = useMemo(() => {
    const lowStock = (state?.stock ?? []).some(
      (s) => s.currentQty < s.reorderThreshold,
    );
    const wageHold = (state?.workers ?? []).some(
      (w) => w.pendingReworkHoldPkr > 0,
    );
    return lowStock || wageHold;
  }, [state?.stock, state?.workers]);

  const selectedOrder: Order | null = useMemo(() => {
    if (!selectedOrderCode || !state?.orders) return null;
    return (
      state.orders.find((o) => o.orderCode === selectedOrderCode) ?? null
    );
  }, [selectedOrderCode, state?.orders]);

  const pkrAtRisk = state?.pkrAtRisk ?? 0;

  const openApprovalsPanel = (
    approvalId?: string,
    tab?: "pending" | "history",
  ) => {
    setFocusApprovalId(approvalId ?? null);
    setApprovalsInitialTab(tab);
    setActivePanel("approvals");
  };

  const handleSimulateFloorCrisis = async () => {
    if (isSimulatingCrisis) return;
    const scenario = DEMO_SCENARIOS[0];
    setIsSimulatingCrisis(true);

    try {
      let uploadedImageKey: string | null = scenario.request.imageS3Key ?? null;

      if (scenario.samplePhotoPath) {
        try {
          const res = await fetch(scenario.samplePhotoPath);
          if (res.ok) {
            const blob = await res.blob();
            const contentType = blob.type || "image/jpeg";
            const filename =
              scenario.samplePhotoPath.split("/").pop() ||
              "stained-polo-shirt.jpg";
            const presigned = await requestUploadUrl({
              filename,
              contentType,
              mediaType: "image",
            });
            await uploadFileToPresignedUrl(
              presigned.uploadUrl,
              blob,
              contentType,
            );
            uploadedImageKey = presigned.s3Key;
          }
        } catch {
          uploadedImageKey = null;
        }
      }

      const response = await submitFloorEvent({
        ...scenario.request,
        imageS3Key: uploadedImageKey,
      });

      const affectedCodes: string[] = [];
      if (response.parsedEvent.orderCode) {
        affectedCodes.push(response.parsedEvent.orderCode);
      }
      if (response.rippleImpact) {
        affectedCodes.push(
          response.rippleImpact.primaryOrderCode,
          ...response.rippleImpact.cascadedOrderCodes,
        );
      }

      applySnapshot(response.updatedState, affectedCodes);

      const createdCount = response.createdApprovals.length;
      pushToast({
        title:
          createdCount > 0
            ? `Karigar crisis received · ${createdCount} approval${createdCount > 1 ? "s" : ""} ready`
            : "Karigar crisis processed",
        description:
          response.rippleImpact?.summary ??
          "ORD-402 updated with rescue options in Approvals.",
        tone: "warning",
        durationMs: 5500,
        action:
          createdCount > 0 && activePanel !== "approvals"
            ? {
                label: "Review Approvals",
                onClick: () => openApprovalsPanel(undefined, "pending"),
              }
            : undefined,
      });
    } catch (err) {
      const detail =
        err instanceof ApiError
          ? err.detail
          : "Could not simulate karigar crisis.";
      pushToast({
        title: "Simulation failed",
        description: detail,
        tone: "error",
      });
    } finally {
      setIsSimulatingCrisis(false);
    }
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
            ? `${formatPkr(response.approval.netPkrSaved)} net added to PKR Protected.`
            : "Workshop orders and instructions updated.";
        pushToast({
          title:
            req.decision === "EDIT_APPROVE"
              ? "Edited & Approved"
              : "Action Approved",
          description: netMsg,
          tone: "success",
          durationMs: 4800,
        });
      }
    } catch (err) {
      const detail =
        err instanceof ApiError
          ? err.detail
          : "Could not submit approval decision.";
      pushToast({
        title: "Approval failed",
        description: detail,
        tone: "error",
      });
    }
  };

  const handleBootstrapped = (response: BootstrapResponse) => {
    applySnapshot(
      response.state,
      response.state.orders.map((o) => o.orderCode),
    );
    pushToast({
      title: "Workshop data imported",
      description: `${response.ordersSeeded} orders, ${response.workersSeeded} karigars, and ${response.stockSeeded} stock SKUs are live.`,
      tone: "success",
      durationMs: 5000,
    });
  };

  const handleResetDemo = async () => {
    const ok = await resetDemo();
    if (ok) {
      setFocusApprovalId(null);
      setApprovalsInitialTab(undefined);
    }
  };

  const navItems: {
    id: OwnerPanel;
    label: string;
    mobileLabel: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: "orders", label: "Orders", mobileLabel: "Orders", icon: Kanban },
    {
      id: "approvals",
      label: "Approvals",
      mobileLabel: "Approvals",
      icon: ClipboardCheck,
    },
    {
      id: "daily-chat",
      label: "Daily Chat",
      mobileLabel: "Chat",
      icon: MessageCircle,
    },
    {
      id: "wages-stock",
      label: "Wages & Inventory",
      mobileLabel: "Wages",
      icon: Wallet,
    },
    { id: "setup", label: "Setup", mobileLabel: "Setup", icon: Settings },
  ];

  // Conditional 1-Line Alert Strip text for Orders panel
  const primaryThreatOrder = threatenedOrders[0] ?? null;
  const primaryThreatCode = primaryThreatOrder?.orderCode ?? "ORD-402";
  const pendingCount = pendingApprovals.length;

  return (
    <div className="flex min-h-[100dvh] w-full bg-transparent text-[#111827]">
      {/* DESKTOP FIXED LEFT SIDEBAR (248px, lg+) */}
      <aside className="hidden w-[248px] shrink-0 flex-col border-r border-[#E2DFD7] bg-white lg:sticky lg:top-0 lg:flex lg:h-[100dvh]">
        {/* Brand */}
        <div className="flex h-16 items-center border-b border-[#EFECE4] px-5">
          <Link
            href="/"
            className="group flex min-h-11 items-center gap-2.5 focus:outline-none"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#065F46] text-white shadow-xs transition-transform group-hover:scale-[1.03]">
              <Activity className="h-4 w-4 text-[#A7F3D0]" strokeWidth={2.4} />
            </span>
            <span className="text-base font-bold tracking-tight text-[#111827]">
              Karkhana <span className="text-[#065F46]">Pulse</span>
            </span>
          </Link>
        </div>

        {/* 4 Focused Panel Nav Items */}
        <nav aria-label="Management workspace" className="flex-1 space-y-1 p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activePanel === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setFocusApprovalId(null);
                  setApprovalsInitialTab(undefined);
                  setActivePanel(item.id);
                }}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-xl px-3.5 text-left text-[15px] font-medium transition-colors cursor-pointer ${
                  active
                    ? "bg-[#ECFDF5] font-semibold text-[#065F46]"
                    : "text-[#374151] hover:bg-[#F7F6F2] hover:text-[#111827]"
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon
                    className={`h-[18px] w-[18px] shrink-0 ${
                      active ? "text-[#065F46]" : "text-[#4B5563]"
                    }`}
                  />
                  <span>{item.label}</span>
                </span>

                {item.id === "approvals" && pendingCount > 0 && (
                  <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#B45309] px-1.5 font-mono text-xs font-bold text-white tabular-nums">
                    {pendingCount}
                  </span>
                )}

                {item.id === "wages-stock" && hasLowStockOrHold && (
                  <span
                    className="h-2 w-2 rounded-full bg-[#B45309]"
                    aria-label="Needs attention"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Sidebar Footer */}
        <div className="space-y-2.5 border-t border-[#EFECE4] p-4">
          <Link
            href="/floor"
            className="inline-flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] px-3.5 text-sm font-semibold text-[#111827] transition-colors hover:border-[#065F46]/40 hover:bg-[#ECFDF5] hover:text-[#065F46]"
          >
            <span className="flex items-center gap-2">
              <Smartphone className="h-4 w-4 text-[#065F46]" />
              <span>Switch to Karigar App</span>
            </span>
            <ArrowRight className="h-4 w-4" />
          </Link>

          <button
            type="button"
            onClick={handleResetDemo}
            disabled={isResetting}
            className="inline-flex min-h-10 w-full items-center gap-2 rounded-xl px-2.5 text-sm font-medium text-[#4B5563] transition-colors hover:bg-[#F7F6F2] hover:text-[#111827] disabled:opacity-60 cursor-pointer"
          >
            <RotateCcw
              className={`h-4 w-4 ${isResetting ? "animate-spin" : ""}`}
            />
            <span>{isResetting ? "Resetting Demo…" : "Reset Demo Data"}</span>
          </button>

          <p className="px-2.5 pt-1 text-[13px] text-[#4B5563]">
            Synthetic Data · Al-Faisal Unit
          </p>
        </div>
      </aside>

      {/* RIGHT COLUMN: Mobile Top Bar + Active Panel Content + Mobile Bottom Nav */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* MOBILE SLIM TOP BAR (56px, < lg) */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-[#E2DFD7] bg-white/95 px-4 backdrop-blur-xs lg:hidden">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href="/"
              aria-label="Karkhana Pulse Home"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#065F46] text-white"
            >
              <Activity className="h-4 w-4 text-[#A7F3D0]" strokeWidth={2.4} />
            </Link>
            <div className="min-w-0">
              <p className="truncate text-base leading-tight font-semibold text-[#111827]">
                {PANEL_TITLES[activePanel]}
              </p>
              <p className="truncate text-xs text-[#4B5563]">
                Synthetic Demo · Al-Faisal Unit
              </p>
            </div>
          </div>

          <Link
            href="/demo"
            aria-label="Switch Role"
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] px-3 text-sm font-semibold text-[#111827] transition-colors hover:bg-[#EFECE4]"
          >
            <Smartphone className="h-4 w-4 text-[#065F46]" />
            <span>Switch Role</span>
          </Link>
        </header>

        {/* MAIN PANEL CANVAS */}
        <div className="mx-auto w-full max-w-6xl flex-1 p-4 pb-24 sm:p-6 sm:pb-24 lg:p-8 lg:pb-10">
          {/* API Offline Fallback (Only if backend completely unreachable on load) */}
          {error && !state && (
            <div className="mb-6 flex flex-col items-start justify-between gap-4 rounded-2xl border border-[#FECDD3] bg-[#FFF1F2] p-5 sm:flex-row sm:items-center">
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#BE123C]" />
                <div>
                  <p className="text-base font-semibold text-[#BE123C]">
                    Workshop API unreachable
                  </p>
                  <p className="mt-1 text-base text-[#374151]">{error}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void refreshState()}
                className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-[#FECDD3] bg-white px-4 text-base font-semibold text-[#BE123C] hover:bg-[#FFF1F2] cursor-pointer"
              >
                <RefreshCw className="h-4 w-4" />
                <span>Retry</span>
              </button>
            </div>
          )}

          {/* PANEL 1: ORDERS */}
          {activePanel === "orders" && (
            <div className="space-y-5">
              {/* 1 Clean Header Row + ONLY ONE Context-Aware Primary Button */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="text-[28px] leading-tight font-semibold tracking-tight text-[#111827]">
                  Orders
                </h1>

                {pendingCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => openApprovalsPanel(undefined, "pending")}
                    className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#B45309] px-5 text-base font-semibold text-white shadow-xs transition-colors hover:bg-[#92400E] cursor-pointer"
                  >
                    <span>Review Approvals ({pendingCount})</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleSimulateFloorCrisis}
                    disabled={isSimulatingCrisis}
                    className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#065F46] px-5 text-base font-semibold text-white shadow-xs transition-colors hover:bg-[#047857] disabled:opacity-65 cursor-pointer"
                  >
                    {isSimulatingCrisis ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Play className="h-4 w-4" />
                    )}
                    <span>
                      {isSimulatingCrisis
                        ? "Simulating Crisis…"
                        : "Simulate Karigar Crisis"}
                    </span>
                  </button>
                )}
              </div>

              {/* Sleek Compact Loading Bar While Simulating */}
              {isSimulatingCrisis && (
                <div className="flex items-center gap-2.5 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-2.5 text-sm font-medium text-[#065F46]">
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                  <span>
                    Uploading stained polo photo &amp; running live workshop
                    impact analysis…
                  </span>
                </div>
              )}

              {/* Accurate, Conditional 1-Line Alert Strip (ONLY When Needed) */}
              {pkrAtRisk > 0 ? (
                <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-[#FECDD3] bg-[#FFF1F2] px-4 py-3 text-sm sm:flex-row sm:items-center sm:text-base">
                  <button
                    type="button"
                    onClick={() => {
                      if (primaryThreatOrder) {
                        focusStageOnBoard(primaryThreatOrder.currentStage);
                      }
                    }}
                    className="flex min-h-10 flex-1 items-start gap-2.5 text-left text-[#9F1239] transition-opacity hover:opacity-85 focus:outline-none focus-visible:underline cursor-pointer sm:items-center"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#BE123C] sm:mt-0" />
                    <span className="font-medium">
                      <strong className="font-semibold text-[#BE123C] underline decoration-[#BE123C]/40 underline-offset-2">
                        {primaryThreatCode}
                      </strong>{" "}
                      is delayed past cutoff ({formatPkr(pkrAtRisk)} penalty at
                      risk). Review the rescue plan in Approvals.
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openApprovalsPanel(undefined, "pending")}
                    className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-lg bg-[#BE123C] px-3.5 text-sm font-semibold text-white transition-colors hover:bg-[#9F1239] cursor-pointer"
                  >
                    <span>Review</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : pendingCount > 0 ? (
                <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-sm sm:flex-row sm:items-center sm:text-base">
                  <div className="flex items-start gap-2.5 text-[#92400E] sm:items-center">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309] sm:mt-0" />
                    <p className="font-medium">
                      All orders are on track. {pendingCount} follow-up{" "}
                      {pendingCount === 1 ? "action is" : "actions are"} waiting
                      for your sign-off.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openApprovalsPanel(undefined, "pending")}
                    className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-lg bg-[#B45309] px-3.5 text-sm font-semibold text-white transition-colors hover:bg-[#92400E] cursor-pointer"
                  >
                    <span>Review</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : null}

              {/* Clean 3-Metric Summary Row */}
              <ValueKpiStrip state={state} loading={loading} />

              {/* Unified 4-Stage Orders Board */}
              <div ref={ordersBoardRef}>
                <KanbanBoard
                  orders={state?.orders ?? []}
                  recentlyUpdatedOrderCodes={recentlyUpdatedOrderCodes}
                  onSelectOrder={(order) =>
                    setSelectedOrderCode(order.orderCode)
                  }
                  stageFocusRequest={stageFocusRequest}
                />
              </div>
            </div>
          )}

          {/* PANEL 2: APPROVALS */}
          {activePanel === "approvals" && (
            <ApprovalsPanel
              pendingApprovals={pendingApprovals}
              resolvedApprovals={resolvedApprovals}
              focusApprovalId={focusApprovalId}
              initialTab={approvalsInitialTab}
              isSimulatingCrisis={isSimulatingCrisis}
              onDecide={handleApprovalDecision}
              onSimulateCrisis={handleSimulateFloorCrisis}
            />
          )}

          {/* Price-Creep Alert Banner (shown across Owner workspace when active) */}
          {(state?.priceCreepAlerts?.length ?? 0) > 0 && (
            <PriceCreepAlertsBanner alerts={state?.priceCreepAlerts ?? []} />
          )}

          {/* PANEL 3: WAGES & STOCK */}
          {activePanel === "wages-stock" && (
            <div className="space-y-6">
              <SupplierBillScannerCard
                alerts={state?.priceCreepAlerts ?? []}
                onStateUpdated={(snap, summary) => {
                  applySnapshot(snap);
                  pushToast({
                    title: "Supplier bill processed",
                    description: summary,
                    tone: (snap.priceCreepAlerts?.length ?? 0) > 0 ? "warning" : "success",
                    durationMs: 5000,
                  });
                }}
                onError={(title, detail) =>
                  pushToast({ title, description: detail, tone: "error" })
                }
              />

              <CashAdvanceAndShiftPanel
                advances={state?.cashAdvances ?? []}
                attendanceLogs={state?.attendanceLogs ?? []}
                onStateUpdated={(snap, summary) => {
                  applySnapshot(snap);
                  pushToast({
                    title: "Payroll updated",
                    description: summary,
                    tone: "success",
                    durationMs: 4500,
                  });
                }}
                onError={(title, detail) =>
                  pushToast({ title, description: detail, tone: "error" })
                }
              />

              <KarigarWagesStockPanel
                workers={state?.workers ?? []}
                stock={state?.stock ?? []}
                pendingApprovals={pendingApprovals}
                referenceIso={state?.lastUpdated}
                onReviewApproval={(approvalId) =>
                  openApprovalsPanel(approvalId, "pending")
                }
                onPaySlipCopied={(workerName, lang) =>
                  pushToast({
                    title: "WhatsApp Pay Slip copied",
                    description: `${workerName}'s ${
                      lang === "romanUrdu" ? "Roman Urdu" : "English"
                    } pay slip is ready to paste.`,
                    tone: "success",
                    durationMs: 3500,
                  })
                }
              />
            </div>
          )}

          {/* PANEL 2B: DAILY CHAT CO-PILOT & WHATSAPP ACTIONS */}
          {!loading && activePanel === "daily-chat" && state && (
            <DailyChatCopilot
              state={state}
              onStateUpdated={applySnapshot}
              onToast={(title, description, tone) =>
                pushToast({ title, description, tone })
              }
            />
          )}

          {/* PANEL 4: SETUP */}
          {activePanel === "setup" && (
            <div className="max-w-3xl space-y-6">
              <div>
                <h1 className="text-[28px] leading-tight font-semibold tracking-tight text-[#111827]">
                  Setup
                </h1>
                <p className="mt-1.5 text-base text-[#374151]">
                  Import orders from WhatsApp or a handwritten register, or
                  reset the demo workshop.
                </p>
              </div>

              <BootstrapPanel
                currentOrdersCount={state?.orders.length ?? 0}
                currentWorkersCount={state?.workers.length ?? 0}
                currentStockCount={state?.stock.length ?? 0}
                onBootstrapped={handleBootstrapped}
                onViewTwin={() => setActivePanel("orders")}
                onError={(title, detail) =>
                  pushToast({
                    title,
                    description: detail,
                    tone: "error",
                  })
                }
              />

              {/* Demo Maintenance Card */}
              <section className="rounded-2xl border border-[#E2DFD7] bg-white p-6 shadow-2xs sm:p-7">
                <h2 className="text-lg font-semibold text-[#111827]">
                  Demo Maintenance
                </h2>
                <p className="mt-1 text-base text-[#374151]">
                  Restore the starting synthetic workshop state or open the
                  Karigar App on a second phone.
                </p>

                <div className="mt-5 flex flex-col gap-3 sm:flex-row">
                  <button
                    type="button"
                    onClick={handleResetDemo}
                    disabled={isResetting}
                    className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#E2DFD7] bg-white px-5 text-base font-semibold text-[#111827] transition-colors hover:bg-[#F7F6F2] disabled:opacity-60 cursor-pointer"
                  >
                    <RotateCcw
                      className={`h-4 w-4 text-[#4B5563] ${
                        isResetting ? "animate-spin" : ""
                      }`}
                    />
                    <span>
                      {isResetting
                        ? "Resetting Workshop…"
                        : "Reset Workshop to Starting State"}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setQrOpen(true)}
                    className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-5 text-base font-semibold text-[#065F46] transition-colors hover:bg-[#D1FAE5] cursor-pointer"
                  >
                    <QrCode className="h-4 w-4" />
                    <span>Show Karigar Phone QR Code</span>
                  </button>
                </div>
              </section>
            </div>
          )}
        </div>

        {/* MOBILE STICKY BOTTOM NAVIGATION BAR (64px + safe-area, < lg) */}
        <nav
          aria-label="Management panels"
          className="fixed right-0 bottom-0 left-0 z-30 border-t border-[#E2DFD7] bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xs lg:hidden"
        >
          <div className="grid h-16 grid-cols-5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activePanel === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setFocusApprovalId(null);
                    setApprovalsInitialTab(undefined);
                    setActivePanel(item.id);
                  }}
                  aria-current={active ? "page" : undefined}
                  className={`relative flex flex-col items-center justify-center gap-1 text-sm font-semibold transition-colors cursor-pointer ${
                    active ? "text-[#065F46]" : "text-[#4B5563]"
                  }`}
                >
                  <span className="relative">
                    <Icon className="h-5 w-5" />
                    {item.id === "approvals" && pendingCount > 0 && (
                      <span className="absolute -top-1.5 -right-2.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#B45309] px-1 font-mono text-[10px] font-bold text-white tabular-nums">
                        {pendingCount}
                      </span>
                    )}
                    {item.id === "wages-stock" && hasLowStockOrHold && (
                      <span className="absolute -top-0.5 -right-1.5 h-2 w-2 rounded-full bg-[#B45309]" />
                    )}
                  </span>
                  <span>{item.mobileLabel}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      {/* Order Detail Slide-Over Drawer */}
      <OrderDetailDrawer
        order={selectedOrder}
        workers={state?.workers ?? []}
        floorEvents={state?.floorEvents ?? []}
        approvals={allApprovals}
        referenceIso={state?.lastUpdated}
        onClose={() => setSelectedOrderCode(null)}
        onOpenApproval={(approvalId) => openApprovalsPanel(approvalId)}
      />

      {/* On-Demand Floor QR Modal */}
      <FloorQrModal open={qrOpen} onClose={() => setQrOpen(false)} />
    </div>
  );
}
