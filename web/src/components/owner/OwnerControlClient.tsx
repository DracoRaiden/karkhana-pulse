"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BellRing,
  Compass,
  Kanban,
  RefreshCw,
  UploadCloud,
  Wallet,
} from "lucide-react";
import type {
  ApprovalDecisionRequest,
  BootstrapResponse,
  Order,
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
import { formatPkr, formatTimePkt } from "@/lib/format";
import { ValueKpiStrip } from "@/components/owner/ValueKpiStrip";
import { ProfitShieldBanner } from "@/components/owner/ProfitShieldBanner";
import { KanbanBoard } from "@/components/owner/KanbanBoard";
import { OrderDetailDrawer } from "@/components/owner/OrderDetailDrawer";
import { HitlApprovalDrawer } from "@/components/owner/HitlApprovalDrawer";
import { BootstrapPanel } from "@/components/owner/BootstrapPanel";
import { KarigarWagesStockPanel } from "@/components/owner/KarigarWagesStockPanel";
import { WelcomeOnboardingModal } from "@/components/owner/WelcomeOnboardingModal";
import {
  GuidedMissionBar,
  type MissionStep,
} from "@/components/owner/GuidedMissionBar";

type OwnerTab = "twin" | "wages-stock" | "bootstrap";

const WELCOME_SESSION_KEY = "karkhana_owner_welcome_seen_v1";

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

  const [activeTab, setActiveTab] = useState<OwnerTab>("twin");
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [drawerInitialTab, setDrawerInitialTab] = useState<
    "pending" | "resolved" | undefined
  >(undefined);
  const [focusApprovalId, setFocusApprovalId] = useState<string | null>(null);
  const [selectedOrderCode, setSelectedOrderCode] = useState<string | null>(
    null,
  );

  // Onboarding & Guided 3-Step Mission state
  const [welcomeOpen, setWelcomeOpen] = useState<boolean>(false);
  const [missionBarVisible, setMissionBarVisible] = useState<boolean>(true);
  const [userAdvancedToStep2, setUserAdvancedToStep2] =
    useState<boolean>(false);
  const [isSimulatingCrisis, setIsSimulatingCrisis] = useState<boolean>(false);

  // Detect `/owner?tour=start` or first visit in session, plus `karkhana:open-guide` listener
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const tourRequested = params.get("tour") === "start";
    const alreadySeen = window.sessionStorage.getItem(WELCOME_SESSION_KEY);

    if (tourRequested || !alreadySeen) {
      setWelcomeOpen(true);
      setMissionBarVisible(true);
      window.sessionStorage.setItem(WELCOME_SESSION_KEY, "1");
    }

    const onOpenGuide = () => {
      setMissionBarVisible(true);
      setWelcomeOpen(true);
    };
    window.addEventListener("karkhana:open-guide", onOpenGuide);
    return () => {
      window.removeEventListener("karkhana:open-guide", onOpenGuide);
    };
  }, []);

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

  const selectedOrder: Order | null = useMemo(() => {
    if (!selectedOrderCode || !state?.orders) return null;
    return (
      state.orders.find((o) => o.orderCode === selectedOrderCode) ?? null
    );
  }, [selectedOrderCode, state?.orders]);

  // Dynamically derive the guided mission step from live workshop state
  const missionStep: MissionStep = useMemo(() => {
    if (pendingApprovals.length > 0) return 3;
    if ((state?.pkrSavedToday ?? 0) > 12500) return 4;
    if (userAdvancedToStep2) return 2;
    return 1;
  }, [pendingApprovals.length, state?.pkrSavedToday, userAdvancedToStep2]);

  const openApprovalsDrawer = (
    approvalId?: string,
    tab?: "pending" | "resolved",
  ) => {
    setFocusApprovalId(approvalId ?? null);
    setDrawerInitialTab(tab);
    setDrawerOpen(true);
  };

  const handleCloseDrawer = () => {
    setDrawerOpen(false);
    setFocusApprovalId(null);
    setDrawerInitialTab(undefined);
  };

  const handleOpenFloorQr = () => {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("karkhana:open-floor-qr"));
    }
  };

  // One-click real Scenario 1 pipeline right from Owner Mission Bar
  const handleSimulateFloorCrisis = async () => {
    if (isSimulatingCrisis) return;
    const scenario = DEMO_SCENARIOS[0];
    setIsSimulatingCrisis(true);

    try {
      let uploadedSampleKey: string | null = null;
      if (scenario.samplePhotoPath) {
        try {
          const res = await fetch(scenario.samplePhotoPath);
          if (res.ok) {
            const blob = await res.blob();
            const contentType = blob.type || "image/png";
            const presigned = await requestUploadUrl({
              filename: "oil_stain_polo.png",
              contentType,
              mediaType: "image",
            });
            await uploadFileToPresignedUrl(
              presigned.uploadUrl,
              blob,
              contentType,
            );
            uploadedSampleKey = presigned.s3Key;
          }
        } catch {
          uploadedSampleKey = null;
        }
      }

      const response = await submitFloorEvent({
        ...scenario.request,
        imageS3Key: uploadedSampleKey,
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
      setActiveTab("twin");

      pushToast({
        title: "Floor crisis received from Stitching Line 1",
        description:
          response.rippleImpact?.summary ??
          "ORD-402 delayed — open Approvals Queue to protect PKR 43,320.",
        tone: "warning",
        durationMs: 6000,
      });
    } catch (err) {
      const detail =
        err instanceof ApiError
          ? err.detail
          : "Could not trigger floor crisis simulation.";
      pushToast({
        title: "Simulation failed",
        description: detail,
        tone: "error",
      });
    } finally {
      setIsSimulatingCrisis(false);
    }
  };

  const handleResetAndRewind = async () => {
    const ok = await resetDemo();
    if (ok) {
      setUserAdvancedToStep2(false);
      setActiveTab("twin");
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
    <div className="mx-auto w-full max-w-[1400px] px-4 pt-6 pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-6 lg:pt-8">
      {/* Calm Owner Header */}
      <div className="flex flex-col gap-4 border-b border-[#E2DFD7] pb-5 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#111827] sm:text-3xl">
              Owner Control Room
            </h1>
            {state?.lastUpdated && (
              <span className="rounded-full border border-[#E2DFD7] bg-white px-3 py-0.5 font-mono text-sm font-medium text-[#4B5563] tabular-nums">
                Synced {formatTimePkt(state.lastUpdated)} PKT
              </span>
            )}
          </div>
          <p className="mt-1.5 text-base text-[#374151]">
            Al-Faisal Stitching Unit · Live Production Twin &amp; Human-in-the-Loop
            Decisions
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!missionBarVisible && (
            <button
              type="button"
              onClick={() => setMissionBarVisible(true)}
              className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-[#E2DFD7] bg-white px-4 text-base font-semibold text-[#111827] transition-colors hover:border-[#065F46]/40 hover:bg-[#ECFDF5] cursor-pointer"
            >
              <Compass className="h-5 w-5 text-[#065F46]" />
              <span>Show Guide</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => openApprovalsDrawer()}
            className={`inline-flex min-h-12 items-center gap-2 rounded-xl px-5 text-base font-semibold shadow-xs transition-all cursor-pointer ${
              pendingApprovals.length > 0
                ? "bg-[#B45309] text-white hover:bg-[#92400E]"
                : "bg-[#065F46] text-white hover:bg-[#047857]"
            }`}
          >
            <BellRing className="h-5 w-5" />
            <span>Approvals ({pendingApprovals.length})</span>
          </button>
        </div>
      </div>

      {/* Guided 3-Step Interactive Mission Bar */}
      <GuidedMissionBar
        visible={missionBarVisible}
        step={missionStep}
        ordersCount={state?.orders.length ?? 6}
        pkrSavedToday={state?.pkrSavedToday ?? 12500}
        pkrAtRisk={state?.pkrAtRisk ?? 0}
        pendingCount={pendingApprovals.length}
        isSimulatingCrisis={isSimulatingCrisis}
        isResetting={isResetting}
        onAdvanceToCrisis={() => setUserAdvancedToStep2(true)}
        onSimulateCrisis={handleSimulateFloorCrisis}
        onOpenFloorQr={handleOpenFloorQr}
        onOpenApprovals={(tab) => openApprovalsDrawer(undefined, tab)}
        onOpenBootstrap={() => setActiveTab("bootstrap")}
        onOpenWagesStock={() => setActiveTab("wages-stock")}
        onResetDemo={handleResetAndRewind}
        onDismiss={() => setMissionBarVisible(false)}
      />

      {/* Clean Module Tab Bar */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Owner control modules"
          className="inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-2xl border border-[#E2DFD7] bg-white p-1.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "twin"}
            onClick={() => setActiveTab("twin")}
            className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold transition-all cursor-pointer sm:text-base ${
              activeTab === "twin"
                ? "bg-[#065F46] text-white shadow-xs"
                : "text-[#374151] hover:bg-[#F7F6F2] hover:text-[#111827]"
            }`}
          >
            <Kanban className="h-4 w-4" />
            <span>Production Twin</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "wages-stock"}
            onClick={() => setActiveTab("wages-stock")}
            className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold transition-all cursor-pointer sm:text-base ${
              activeTab === "wages-stock"
                ? "bg-[#065F46] text-white shadow-xs"
                : "text-[#374151] hover:bg-[#F7F6F2] hover:text-[#111827]"
            }`}
          >
            <Wallet className="h-4 w-4" />
            <span>Wages &amp; Stock</span>
            {lowStockCount > 0 && (
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-xs font-bold tabular-nums ${
                  activeTab === "wages-stock"
                    ? "bg-white/20 text-white"
                    : "bg-[#FEF3C7] text-[#B45309]"
                }`}
              >
                {lowStockCount} low
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "bootstrap"}
            onClick={() => setActiveTab("bootstrap")}
            className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold transition-all cursor-pointer sm:text-base ${
              activeTab === "bootstrap"
                ? "bg-[#065F46] text-white shadow-xs"
                : "text-[#374151] hover:bg-[#F7F6F2] hover:text-[#111827]"
            }`}
          >
            <UploadCloud className="h-4 w-4" />
            <span>Day-0 Bootstrap</span>
          </button>
        </div>

        <p className="hidden text-sm font-medium text-[#4B5563] md:block">
          Click any order card to inspect karigars, penalties &amp; floor events
        </p>
      </div>

      {/* API Offline Banner */}
      {error && !state && (
        <div className="mt-6 flex flex-col items-start justify-between gap-4 rounded-2xl border border-[#FECDD3] bg-[#FFF1F2] p-5 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#BE123C]" />
            <div>
              <p className="text-base font-bold text-[#BE123C]">
                FastAPI backend unreachable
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

      {/* TAB 1: Production Twin */}
      {activeTab === "twin" && (
        <div className="mt-6 space-y-6">
          <ValueKpiStrip
            state={state}
            loading={loading}
            onOpenApprovals={() => openApprovalsDrawer()}
          />

          <ProfitShieldBanner
            pkrAtRisk={state?.pkrAtRisk ?? 0}
            threatenedOrders={threatenedOrders}
            pendingApprovalCount={pendingApprovals.length}
            onReviewOptions={() => openApprovalsDrawer()}
          />

          <KanbanBoard
            orders={state?.orders ?? []}
            recentlyUpdatedOrderCodes={recentlyUpdatedOrderCodes}
            onSelectOrder={(order) => setSelectedOrderCode(order.orderCode)}
          />
        </div>
      )}

      {/* TAB 2: Karigar Wages & Stock */}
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

      {/* Progressive Disclosure: Order Details Slide-Over */}
      <OrderDetailDrawer
        order={selectedOrder}
        workers={state?.workers ?? []}
        floorEvents={state?.floorEvents ?? []}
        referenceIso={state?.lastUpdated}
        onClose={() => setSelectedOrderCode(null)}
      />

      {/* Slide-Over HITL Approval Queue Drawer */}
      <HitlApprovalDrawer
        open={drawerOpen}
        onClose={handleCloseDrawer}
        pendingApprovals={pendingApprovals}
        resolvedApprovals={resolvedApprovals}
        focusApprovalId={focusApprovalId}
        initialTab={drawerInitialTab}
        onDecide={handleApprovalDecision}
      />

      {/* First-Visit Welcome Onboarding Modal */}
      <WelcomeOnboardingModal
        open={welcomeOpen}
        onStartGuided={() => {
          setWelcomeOpen(false);
          setMissionBarVisible(true);
        }}
        onSkip={() => setWelcomeOpen(false)}
      />
    </div>
  );
}
