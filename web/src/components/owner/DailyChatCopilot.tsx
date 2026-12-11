"use client";

import React, { useState } from "react";
import {
  Check,
  CheckCircle2,
  Edit3,
  ExternalLink,
  Loader2,
  MessageCircle,
  Send,
  Sparkles,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import type {
  ClientReceivable,
  DailyChatProposal,
  LedgerEntry,
  WhatsAppActionPayload,
  WorkshopStateSnapshot,
} from "@/types/contracts";
import { ApiError, commitDailyChat, parseDailyChat } from "@/lib/api";
import { formatPkr } from "@/lib/format";
import { buildWhatsAppUrl } from "@/lib/whatsapp";

interface DailyChatCopilotProps {
  state: WorkshopStateSnapshot;
  onStateUpdated: (snapshot: WorkshopStateSnapshot) => void;
  onToast: (title: string, description: string, tone: "success" | "error") => void;
}

interface ChatTurn {
  id: string;
  role: "owner" | "copilot";
  text: string;
  proposal?: DailyChatProposal | null;
  proposalStatus?: "PENDING" | "CONFIRMED" | "CANCELLED";
  whatsappActions?: WhatsAppActionPayload[];
  timestamp: string;
}

const QUICK_PROMPTS = [
  "What is my true net profit today?",
  "Who owes me the most?",
  "Sold 40 polo shirts to Al-Rehman Exports on credit for 48,000",
  "Paid 3,500 for generator diesel",
  "Gave Bilal 1,500 advance",
  "Show worker payroll & pay slips",
];

const ENTRY_TYPE_LABELS: Record<string, string> = {
  CREDIT_SALE: "Credit Sale (Udhaar)",
  CASH_SALE: "Cash Sale",
  EXPENSE: "Workshop Expense",
  PAYMENT_RECEIVED: "Payment Received",
  WORKER_ADVANCE: "Worker Cash Advance",
};

export function DailyChatCopilot({
  state,
  onStateUpdated,
  onToast,
}: DailyChatCopilotProps) {
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [committingId, setCommittingId] = useState<string | null>(null);

  // Inline Edit state for a pending proposal
  const [editingTurnId, setEditingTurnId] = useState<string | null>(null);
  const [editParty, setEditParty] = useState("");
  const [editAmount, setEditAmount] = useState("");
  const [editNote, setEditNote] = useState("");

  const [turns, setTurns] = useState<ChatTurn[]>([
    {
      id: "welcome-1",
      role: "copilot",
      text:
        "Assalam-o-Alaikum! I'm your Daily Chat Co-Pilot.\n" +
        "Type credit sales, expenses, or worker advances in English or Roman Urdu — I will ALWAYS show a summary with Confirm / Edit / Cancel before touching your books.\n" +
        'Or ask me: "What is my true net profit today?" or "Who owes me the most?"',
      timestamp: "Live",
    },
  ]);

  const receivables: ClientReceivable[] = state.clientReceivables ?? [];
  const ledger: LedgerEntry[] = state.ledgerEntries ?? [];

  const sendPrompt = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || sending) return;
    setInput("");
    const nowLabel = new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
    const ownerTurn: ChatTurn = {
      id: `owner-${Date.now()}`,
      role: "owner",
      text: trimmed,
      timestamp: nowLabel,
    };
    setTurns((prev) => [...prev, ownerTurn]);
    setSending(true);
    try {
      const res = await parseDailyChat({ text: trimmed });
      const botTurn: ChatTurn = {
        id: `bot-${Date.now()}`,
        role: "copilot",
        text: res.replyText,
        proposal: res.proposal ?? null,
        proposalStatus: res.proposal ? "PENDING" : undefined,
        whatsappActions: res.whatsappActions ?? [],
        timestamp: nowLabel,
      };
      setTurns((prev) => [...prev, botTurn]);
    } catch (err) {
      onToast(
        "Co-Pilot could not parse message",
        err instanceof ApiError ? err.detail : "Please try rephrasing.",
        "error",
      );
    } finally {
      setSending(false);
    }
  };

  const startEditing = (turn: ChatTurn) => {
    if (!turn.proposal) return;
    setEditingTurnId(turn.id);
    setEditParty(turn.proposal.partyName);
    setEditAmount(String(turn.proposal.amountPkr));
    setEditNote(turn.proposal.itemSummary || turn.proposal.note);
  };

  const handleConfirmProposal = async (turn: ChatTurn, useEdits: boolean) => {
    if (!turn.proposal) return;
    const finalParty = useEdits ? editParty.trim() || turn.proposal.partyName : turn.proposal.partyName;
    const finalAmount = useEdits
      ? Math.max(1, Number.parseInt(editAmount, 10) || turn.proposal.amountPkr)
      : turn.proposal.amountPkr;
    const finalNote = useEdits ? editNote.trim() : turn.proposal.itemSummary || turn.proposal.note;

    setCommittingId(turn.id);
    try {
      const res = await commitDailyChat({
        entryType: turn.proposal.entryType,
        partyName: finalParty,
        amountPkr: finalAmount,
        category: turn.proposal.category,
        itemSummary: finalNote,
        orderCode: turn.proposal.orderCode ?? null,
        workerId: turn.proposal.workerId ?? null,
        phoneSynthetic: turn.proposal.phoneSynthetic ?? null,
        note: finalNote,
      });

      onStateUpdated(res.updatedState);
      setEditingTurnId(null);

      setTurns((prev) => [
        ...prev.map((t) =>
          t.id === turn.id ? { ...t, proposalStatus: "CONFIRMED" as const } : t,
        ),
        {
          id: `commit-${Date.now()}`,
          role: "copilot",
          text: res.replyText,
          whatsappActions: res.whatsappActions,
          timestamp: new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
        },
      ]);

      onToast(
        "Saved to Workshop Books",
        `${ENTRY_TYPE_LABELS[res.entry.entryType] ?? res.entry.entryType}: ${formatPkr(res.entry.amountPkr)}`,
        "success",
      );
    } catch (err) {
      onToast(
        "Could not save entry",
        err instanceof ApiError ? err.detail : "Failed to commit ledger entry.",
        "error",
      );
    } finally {
      setCommittingId(null);
    }
  };

  const handleCancelProposal = (turnId: string) => {
    setEditingTurnId(null);
    setTurns((prev) =>
      prev.map((t) =>
        t.id === turnId ? { ...t, proposalStatus: "CANCELLED" as const } : t,
      ),
    );
    onToast("Cancelled", "Entry discarded — nothing was written to your books.", "success");
  };

  const totalSales = ledger
    .filter((e) => e.entryType === "CREDIT_SALE" || e.entryType === "CASH_SALE")
    .reduce((acc, e) => acc + e.amountPkr, 0);
  const totalExpenses = ledger
    .filter((e) => e.entryType === "EXPENSE")
    .reduce((acc, e) => acc + e.amountPkr, 0);
  const totalLabor = state.workers.reduce((acc, w) => acc + w.accruedWagePkr, 0);
  const trueNetProfit = totalSales - totalExpenses - totalLabor;
  const totalReceivables = receivables.reduce((acc, c) => acc + c.balanceDuePkr, 0);

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
      {/* LEFT: WHATSAPP-STYLE DAILY CHAT CO-PILOT */}
      <section className="flex flex-col overflow-hidden rounded-2xl border border-[#E2DFD7] bg-white shadow-2xs xl:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECE4] bg-[#065F46] px-5 py-3.5 text-white">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/15">
              <MessageCircle className="h-5 w-5 text-[#A7F3D0]" />
            </span>
            <div>
              <h2 className="text-base font-bold leading-tight">
                Daily Chat Co-Pilot &amp; WhatsApp Actions
              </h2>
              <p className="text-xs text-[#D1FAE5]">
                Confirm / Edit / Cancel before saving · Zero book corruption
              </p>
            </div>
          </div>
          <span className="rounded-full bg-white/15 px-3 py-1 font-mono text-xs font-semibold">
            Net Today: {formatPkr(trueNetProfit)}
          </span>
        </div>

        {/* Quick-Tap Chips */}
        <div className="flex flex-wrap gap-1.5 border-b border-[#EFECE4] bg-[#F7F6F2] px-4 py-2.5">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={sending}
              onClick={() => void sendPrompt(q)}
              className="rounded-full border border-[#E2DFD7] bg-white px-3 py-1 text-xs font-medium text-[#374151] transition-colors hover:border-[#065F46] hover:bg-[#ECFDF5] hover:text-[#065F46] cursor-pointer disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>

        {/* Chat Thread */}
        <div className="kp-scroll flex-1 space-y-3.5 overflow-y-auto bg-[#FBFBF9] p-4 min-h-[380px] max-h-[540px]">
          {turns.map((turn) => {
            const isOwner = turn.role === "owner";
            const isEditing = editingTurnId === turn.id;
            return (
              <div
                key={turn.id}
                className={`flex flex-col ${isOwner ? "items-end" : "items-start"}`}
              >
                <div
                  className={`max-w-[92%] rounded-2xl px-4 py-3 text-sm whitespace-pre-line shadow-2xs ${
                    isOwner
                      ? "bg-[#DCFCE7] text-[#111827] rounded-br-sm"
                      : "border border-[#E2DFD7] bg-white text-[#111827] rounded-bl-sm"
                  }`}
                >
                  <p className="leading-relaxed">{turn.text}</p>

                  {/* Structured Confirm / Edit / Cancel Proposal Card */}
                  {turn.proposal && (
                    <div className="mt-3 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-3.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 rounded-md bg-[#E0F2FE] px-2 py-0.5 font-bold text-[#0369A1]">
                          <Sparkles className="h-3 w-3" />
                          {ENTRY_TYPE_LABELS[turn.proposal.entryType] ?? turn.proposal.entryType}
                        </span>
                        {turn.proposalStatus === "CONFIRMED" && (
                          <span className="inline-flex items-center gap-1 font-bold text-[#065F46]">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Saved to Books
                          </span>
                        )}
                        {turn.proposalStatus === "CANCELLED" && (
                          <span className="font-bold text-[#6B7280]">Cancelled</span>
                        )}
                      </div>

                      {!isEditing ? (
                        <div className="mt-2 space-y-1 text-[#1F2937]">
                          <div className="flex justify-between gap-4">
                            <span className="text-[#6B7280]">Party / Karigar:</span>
                            <span className="font-bold">{turn.proposal.partyName}</span>
                          </div>
                          <div className="flex justify-between gap-4">
                            <span className="text-[#6B7280]">Amount:</span>
                            <span className="font-mono font-bold text-[#065F46]">
                              {formatPkr(turn.proposal.amountPkr)}
                            </span>
                          </div>
                          <div className="flex justify-between gap-4">
                            <span className="text-[#6B7280]">Category:</span>
                            <span className="font-semibold">{turn.proposal.category}</span>
                          </div>
                          <p className="mt-1.5 rounded-lg bg-white px-2.5 py-1.5 text-[11px] text-[#4B5563]">
                            {turn.proposal.impactPreview}
                          </p>
                        </div>
                      ) : (
                        <div className="mt-2.5 space-y-2">
                          <label className="block">
                            <span className="text-[10px] font-bold uppercase text-[#6B7280]">
                              Party / Karigar Name
                            </span>
                            <input
                              type="text"
                              value={editParty}
                              onChange={(e) => setEditParty(e.target.value)}
                              className="mt-0.5 h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs font-semibold text-[#111827]"
                            />
                          </label>
                          <label className="block">
                            <span className="text-[10px] font-bold uppercase text-[#6B7280]">
                              Amount (PKR)
                            </span>
                            <input
                              type="number"
                              min={1}
                              value={editAmount}
                              onChange={(e) => setEditAmount(e.target.value)}
                              className="mt-0.5 h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 font-mono text-xs font-bold text-[#111827]"
                            />
                          </label>
                          <label className="block">
                            <span className="text-[10px] font-bold uppercase text-[#6B7280]">
                              Details / Note
                            </span>
                            <input
                              type="text"
                              value={editNote}
                              onChange={(e) => setEditNote(e.target.value)}
                              className="mt-0.5 h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs text-[#111827]"
                            />
                          </label>
                        </div>
                      )}

                      {turn.proposalStatus === "PENDING" && (
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={committingId === turn.id}
                            onClick={() => void handleConfirmProposal(turn, isEditing)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#065F46] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#047857] disabled:opacity-60 cursor-pointer"
                          >
                            {committingId === turn.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Check className="h-3.5 w-3.5" />
                            )}
                            {isEditing ? "Save Edited Entry" : "Confirm & Save"}
                          </button>

                          {!isEditing && (
                            <button
                              type="button"
                              disabled={committingId === turn.id}
                              onClick={() => startEditing(turn)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold text-[#111827] hover:bg-[#F1F5F9] cursor-pointer"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              Edit
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={committingId === turn.id}
                            onClick={() => handleCancelProposal(turn.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs font-semibold text-[#991B1B] hover:bg-[#FEE2E2] cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* One-Tap WhatsApp Action Buttons */}
                  {turn.whatsappActions && turn.whatsappActions.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {turn.whatsappActions.map((act, idx) => (
                        <a
                          key={`${act.actionType}-${idx}`}
                          href={buildWhatsAppUrl(act.messageText, act.phoneSynthetic)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#25D366] px-3 py-2 text-xs font-bold text-white shadow-2xs transition-colors hover:bg-[#1EB956]"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          <span>{act.label}</span>
                          <ExternalLink className="h-3 w-3 opacity-85" />
                        </a>
                      ))}
                    </div>
                  )}

                  <span className="mt-1.5 block text-right text-[10px] text-[#6B7280]">
                    {turn.timestamp}
                  </span>
                </div>
              </div>
            );
          })}
          {sending && (
            <div className="flex items-center gap-2 text-xs text-[#6B7280]">
              <Loader2 className="h-4 w-4 animate-spin text-[#065F46]" />
              <span>Co-Pilot analyzing your message…</span>
            </div>
          )}
        </div>

        {/* Chat Input Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendPrompt(input);
          }}
          className="flex items-center gap-2 border-t border-[#EFECE4] bg-white p-3"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder='Type a sale, expense, advance, or question (e.g. "Who owes me the most?")…'
            className="h-11 flex-1 rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] px-3.5 text-sm text-[#111827] focus:border-[#065F46] focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-[#065F46] px-4 text-sm font-bold text-white shadow-2xs hover:bg-[#047857] disabled:opacity-50 cursor-pointer"
          >
            <Send className="h-4 w-4" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      </section>

      {/* RIGHT: LIVE CLIENT RECEIVABLES (ONE-TAP WHATSAPP REMINDERS) + RECENT LEDGER */}
      <aside className="space-y-4 xl:col-span-4">
        <div className="rounded-2xl border border-[#E2DFD7] bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#111827]">
              <Users className="h-4 w-4 text-[#065F46]" />
              Unpaid Client Balances
            </h3>
            <span className="font-mono text-xs font-bold text-[#B45309]">
              {formatPkr(totalReceivables)}
            </span>
          </div>
          <p className="mt-1 text-xs text-[#6B7280]">
            One-tap WhatsApp payment reminders with pre-filled balance &amp; order ref.
          </p>

          <div className="mt-3 space-y-2.5">
            {receivables.map((c) => {
              const reminderMsg =
                `Assalam-o-Alaikum ${c.clientName},\n` +
                `Gentle payment reminder from Karkhana Pulse` +
                (c.lastOrderCode ? ` (Ref: ${c.lastOrderCode})` : "") +
                `.\nCurrent outstanding balance: PKR ${c.balanceDuePkr.toLocaleString()}.\n` +
                `Kindly share transfer confirmation when convenient. Shukriya!`;
              return (
                <div
                  key={c.clientId}
                  className="rounded-xl border border-[#EFECE4] bg-[#FBFBF9] p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[#111827]">
                        {c.clientName}
                      </p>
                      <p className="text-[11px] font-mono text-[#6B7280]">
                        {c.lastOrderCode ?? "Account"} · {c.phoneSynthetic}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-sm font-bold text-[#B45309]">
                      {formatPkr(c.balanceDuePkr)}
                    </span>
                  </div>
                  {c.balanceDuePkr > 0 && (
                    <a
                      href={buildWhatsAppUrl(reminderMsg, c.phoneSynthetic)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#25D366] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#1EB956]"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      Send WhatsApp Reminder
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-[#E2DFD7] bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#111827]">
              <TrendingUp className="h-4 w-4 text-[#065F46]" />
              Confirmed Ledger Today ({ledger.length})
            </h3>
          </div>
          <div className="mt-2.5 divide-y divide-[#F1EFE9] max-h-64 overflow-y-auto">
            {ledger.slice(0, 8).map((entry) => {
              const isInflow =
                entry.entryType === "CASH_SALE" ||
                entry.entryType === "CREDIT_SALE" ||
                entry.entryType === "PAYMENT_RECEIVED";
              return (
                <div key={entry.entryId} className="py-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#111827] truncate">
                      {entry.partyName}
                    </span>
                    <span
                      className={`font-mono font-bold shrink-0 ${
                        isInflow ? "text-[#065F46]" : "text-[#B45309]"
                      }`}
                    >
                      {isInflow ? "+" : "-"}
                      {formatPkr(entry.amountPkr)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#6B7280] truncate">
                    {ENTRY_TYPE_LABELS[entry.entryType] ?? entry.entryType} · {entry.itemSummary}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </aside>
    </div>
  );
}
