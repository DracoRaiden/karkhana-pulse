"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  Play,
  Smartphone,
} from "lucide-react";
import type {
  ApprovalActionType,
  ApprovalCard,
  ApprovalDecisionRequest,
} from "@/types/contracts";
import { ApprovalCardItem } from "@/components/owner/ApprovalCardItem";
import { AwsAuditModal } from "@/components/owner/AwsAuditModal";
import { ImageLightboxModal } from "@/components/shared/ImageLightboxModal";
import {
  AnimatedSegmentedControl,
  type SegmentedOption,
} from "@/components/motion/AnimatedSegmentedControl";

type ApprovalTab = "pending" | "history";

const APPROVAL_CATEGORIES: {
  id: ApprovalActionType;
  label: string;
  accentDot: string;
  alertDot: string;
}[] = [
  {
    id: "OVERTIME_REASSIGN",
    label: "Overtime",
    accentDot: "bg-[#065F46]",
    alertDot: "bg-[#B45309]",
  },
  {
    id: "SUPPLIER_PO",
    label: "Restock PO",
    accentDot: "bg-[#B45309]",
    alertDot: "bg-[#B45309]",
  },
  {
    id: "BUYER_DELAY_NOTICE",
    label: "Buyer Notice",
    accentDot: "bg-[#BE123C]",
    alertDot: "bg-[#BE123C]",
  },
  {
    id: "WORKER_WAGE_REVIEW",
    label: "Pay Review",
    accentDot: "bg-[#4B5563]",
    alertDot: "bg-[#B45309]",
  },
];

function firstNonEmptyCategory(
  cards: ApprovalCard[],
  fallback: ApprovalActionType = "OVERTIME_REASSIGN",
): ApprovalActionType {
  for (const cat of APPROVAL_CATEGORIES) {
    if (cards.some((c) => c.actionType === cat.id)) {
      return cat.id;
    }
  }
  return fallback;
}

interface ApprovalsPanelProps {
  pendingApprovals: ApprovalCard[];
  resolvedApprovals: ApprovalCard[];
  focusApprovalId: string | null;
  initialTab?: ApprovalTab;
  isSimulatingCrisis: boolean;
  onDecide: (
    approvalId: string,
    req: ApprovalDecisionRequest,
  ) => Promise<void>;
  onSimulateCrisis: () => void;
}

export function ApprovalsPanel({
  pendingApprovals,
  resolvedApprovals,
  focusApprovalId,
  initialTab,
  isSimulatingCrisis,
  onDecide,
  onSimulateCrisis,
}: ApprovalsPanelProps) {
  const prefersReducedMotion = useReducedMotion();
  const [tab, setTab] = useState<ApprovalTab>(initialTab ?? "pending");
  const [activeCategory, setActiveCategory] = useState<ApprovalActionType>(() =>
    firstNonEmptyCategory(
      (initialTab ?? "pending") === "pending"
        ? pendingApprovals
        : resolvedApprovals,
    ),
  );
  const [auditCard, setAuditCard] = useState<ApprovalCard | null>(null);
  const [lightbox, setLightbox] = useState<{
    url: string;
    caption?: string;
  } | null>(null);

  const visibleCards = tab === "pending" ? pendingApprovals : resolvedApprovals;

  const cardsByCategory = useMemo(() => {
    const grouped: Record<ApprovalActionType, ApprovalCard[]> = {
      OVERTIME_REASSIGN: [],
      SUPPLIER_PO: [],
      BUYER_DELAY_NOTICE: [],
      WORKER_WAGE_REVIEW: [],
    };
    for (const card of visibleCards) {
      grouped[card.actionType].push(card);
    }
    return grouped;
  }, [visibleCards]);

  const activeCategoryMeta =
    APPROVAL_CATEGORIES.find((cat) => cat.id === activeCategory) ??
    APPROVAL_CATEGORIES[0];
  const activeCategoryCards = cardsByCategory[activeCategory];

  // Focus specific approval card (from Orders drawer, Wages hold review, or toast)
  useEffect(() => {
    if (focusApprovalId) {
      const pendingMatch = pendingApprovals.find(
        (c) => c.approvalId === focusApprovalId,
      );
      if (pendingMatch) {
        setTab("pending");
        setActiveCategory(pendingMatch.actionType);
        return;
      }
      const resolvedMatch = resolvedApprovals.find(
        (c) => c.approvalId === focusApprovalId,
      );
      if (resolvedMatch) {
        setTab("history");
        setActiveCategory(resolvedMatch.actionType);
        return;
      }
    }
    if (initialTab) {
      setTab(initialTab);
      const nextCards =
        initialTab === "pending" ? pendingApprovals : resolvedApprovals;
      setActiveCategory((prev) =>
        nextCards.some((c) => c.actionType === prev)
          ? prev
          : firstNonEmptyCategory(nextCards, prev),
      );
    }
  }, [focusApprovalId, initialTab, pendingApprovals, resolvedApprovals]);

  // Smoothly auto-focus a non-empty category when new approvals arrive from empty
  // OR when the user resolves the last item in the currently selected category.
  const prevTotalRef = useRef<number>(visibleCards.length);
  const prevCategoryCountRef = useRef<number>(activeCategoryCards.length);
  const prevCategoryIdRef = useRef<ApprovalActionType>(activeCategory);

  useEffect(() => {
    const sameCategory = prevCategoryIdRef.current === activeCategory;
    const arrivedFromEmpty =
      prevTotalRef.current === 0 && visibleCards.length > 0;
    const emptiedCurrentCategory =
      sameCategory &&
      prevCategoryCountRef.current > 0 &&
      activeCategoryCards.length === 0 &&
      visibleCards.length > 0;

    if (arrivedFromEmpty || emptiedCurrentCategory) {
      setActiveCategory(firstNonEmptyCategory(visibleCards, activeCategory));
    }

    prevTotalRef.current = visibleCards.length;
    prevCategoryCountRef.current = activeCategoryCards.length;
    prevCategoryIdRef.current = activeCategory;
  }, [activeCategory, activeCategoryCards.length, visibleCards]);

  const handleTabChange = (nextTab: ApprovalTab) => {
    setTab(nextTab);
    const nextCards =
      nextTab === "pending" ? pendingApprovals : resolvedApprovals;
    if (!nextCards.some((c) => c.actionType === activeCategory)) {
      setActiveCategory(firstNonEmptyCategory(nextCards, activeCategory));
    }
  };

  const tabOptions = useMemo<SegmentedOption<ApprovalTab>[]>(
    () => [
      {
        value: "pending",
        label: `Pending (${pendingApprovals.length})`,
      },
      {
        value: "history",
        label: `History (${resolvedApprovals.length})`,
      },
    ],
    [pendingApprovals.length, resolvedApprovals.length],
  );

  const nextAvailableCategory = useMemo(() => {
    return (
      APPROVAL_CATEGORIES.find(
        (cat) => cat.id !== activeCategory && cardsByCategory[cat.id].length > 0,
      ) ?? null
    );
  }, [activeCategory, cardsByCategory]);

  return (
    <div className="space-y-5">
      {/* Panel Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[28px] leading-tight font-semibold tracking-tight text-[#111827]">
            Approvals
          </h1>
          <p className="mt-1.5 text-base text-[#374151]">
            AI never spends money, messages a buyer, or cuts a worker&apos;s pay
            without your tap.
          </p>
        </div>

        <AnimatedSegmentedControl
          options={tabOptions}
          value={tab}
          onChange={handleTabChange}
          layoutId="owner-approvals-tab"
          ariaLabel="Filter pending or history approvals"
          className="self-start sm:self-auto"
          buttonClassName="min-h-11 px-4 text-sm font-semibold sm:text-base"
        />
      </div>

      {/* Unified Top 4-Category Panel Selector (Matches Orders Board) */}
      <div
        role="tablist"
        aria-label="Approval categories"
        className="grid grid-cols-2 gap-3 rounded-2xl border border-[#E2DFD7] bg-[#F1EFE9]/80 p-2 md:grid-cols-4"
      >
        {APPROVAL_CATEGORIES.map((category) => {
          const count = cardsByCategory[category.id].length;
          const active = activeCategory === category.id;
          const needsAttention = tab === "pending" && count > 0;

          return (
            <button
              key={category.id}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`approvals-category-panel-${category.id}`}
              id={`approvals-category-tab-${category.id}`}
              onClick={() => setActiveCategory(category.id)}
              className={`relative flex min-h-12 w-full items-center justify-between gap-2 rounded-xl border px-4 py-3 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#065F46] cursor-pointer ${
                active
                  ? "border-[#065F46] text-white"
                  : "border-[#E2DFD7] bg-white text-[#374151] hover:border-[#CFCBC0] hover:text-[#111827]"
              }`}
            >
              {active && (
                <motion.span
                  layoutId="approvals-category-tab"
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
                    active ? "bg-[#A7F3D0]" : category.accentDot
                  }`}
                />
                <span className="truncate text-[15px] font-semibold whitespace-nowrap sm:text-base">
                  {category.label}
                </span>
              </span>

              <span className="relative z-10 flex shrink-0 items-center gap-2">
                {needsAttention && (
                  <span
                    className="relative flex h-2.5 w-2.5 shrink-0"
                    title={`${count} pending ${category.label.toLowerCase()} approval${count === 1 ? "" : "s"}`}
                    aria-label="Waiting for approval"
                  >
                    {!prefersReducedMotion && (
                      <span
                        className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${
                          category.id === "BUYER_DELAY_NOTICE"
                            ? "bg-[#FB7185]"
                            : "bg-[#F59E0B]"
                        }`}
                      />
                    )}
                    <span
                      className={`relative inline-flex h-2.5 w-2.5 rounded-full ${category.alertDot} ${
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

      {/* Active Category Panel Content */}
      <div
        role="tabpanel"
        id={`approvals-category-panel-${activeCategory}`}
        aria-labelledby={`approvals-category-tab-${activeCategory}`}
        className="w-full"
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={`${tab}-${activeCategory}`}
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
            {visibleCards.length === 0 ? (
              tab === "pending" ? (
                <div className="rounded-2xl border border-[#A7F3D0] bg-white p-8 text-center shadow-2xs">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#065F46]">
                    <CheckCircle2 className="h-6 w-6" />
                  </div>
                  <h2 className="mt-4 text-lg font-semibold text-[#111827]">
                    All caught up — no actions waiting for approval
                  </h2>
                  <p className="mx-auto mt-1.5 max-w-md text-base text-[#4B5563]">
                    Simulate a live karigar disruption or send a report from the
                    Karigar App to see AI rescue proposals appear here.
                  </p>
                  <div className="mt-6 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
                    <button
                      type="button"
                      onClick={onSimulateCrisis}
                      disabled={isSimulatingCrisis}
                      className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#065F46] px-5 text-base font-semibold text-white shadow-xs transition-colors hover:bg-[#047857] disabled:opacity-60 cursor-pointer"
                    >
                      {isSimulatingCrisis ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Play className="h-4 w-4" />
                      )}
                      <span>
                        {isSimulatingCrisis
                          ? "Simulating Crisis…"
                          : "Simulate a Karigar Crisis"}
                      </span>
                    </button>
                    <Link
                      href="/floor"
                      className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#E2DFD7] bg-white px-5 text-base font-semibold text-[#111827] transition-colors hover:bg-[#F7F6F2]"
                    >
                      <Smartphone className="h-4 w-4 text-[#065F46]" />
                      <span>Open Karigar App</span>
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-[#E2DFD7] bg-white p-8 text-center shadow-2xs">
                  <h2 className="text-lg font-semibold text-[#111827]">
                    No approval history yet
                  </h2>
                  <p className="mt-1.5 text-base text-[#4B5563]">
                    Approved and rejected decisions will appear here with their
                    full audit trail.
                  </p>
                </div>
              )
            ) : activeCategoryCards.length === 0 ? (
              <div className="flex min-h-[180px] w-full flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed border-[#CFCBC0] bg-white/80 px-6 py-10 text-center">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] text-[#4B5563]">
                  <ClipboardCheck className="h-5 w-5" />
                </span>
                <p className="text-base font-semibold text-[#111827]">
                  No {tab === "pending" ? "pending" : "resolved"}{" "}
                  {activeCategoryMeta.label} approvals
                </p>
                {nextAvailableCategory && (
                  <button
                    type="button"
                    onClick={() => setActiveCategory(nextAvailableCategory.id)}
                    className="mt-1 inline-flex min-h-11 items-center justify-center rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-4 text-sm font-semibold text-[#065F46] transition-colors hover:bg-[#D1FAE5] cursor-pointer"
                  >
                    View {cardsByCategory[nextAvailableCategory.id].length}{" "}
                    {nextAvailableCategory.label} approval
                    {cardsByCategory[nextAvailableCategory.id].length === 1
                      ? ""
                      : "s"}
                  </button>
                )}
              </div>
            ) : (
              activeCategoryCards.map((card) => (
                <ApprovalCardItem
                  key={card.approvalId}
                  card={card}
                  highlighted={focusApprovalId === card.approvalId}
                  onDecide={tab === "pending" ? onDecide : undefined}
                  onOpenAwsAudit={setAuditCard}
                  onImageClick={(url, caption) => setLightbox({ url, caption })}
                />
              ))
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      <AwsAuditModal card={auditCard} onClose={() => setAuditCard(null)} />
      <ImageLightboxModal
        imageUrl={lightbox?.url ?? null}
        caption={lightbox?.caption}
        onClose={() => setLightbox(null)}
      />
    </div>
  );
}
