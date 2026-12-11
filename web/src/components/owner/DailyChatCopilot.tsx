"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  CheckCircle2,
  Edit3,
  ExternalLink,
  Loader2,
  MessageCircle,
  Mic,
  Send,
  Sparkles,
  Square,
  TrendingUp,
  Users,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type {
  ClientReceivable,
  DailyChatProposal,
  LedgerEntry,
  WhatsAppActionPayload,
  WorkshopStateSnapshot,
} from "@/types/contracts";
import {
  ApiError,
  commitDailyChat,
  parseDailyChat,
  requestUploadUrl,
  uploadFileToPresignedUrl,
} from "@/lib/api";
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
  spokenText?: string | null;
  modelUsed?: string | null;
  isVoice?: boolean;
  proposal?: DailyChatProposal | null;
  proposalStatus?: "PENDING" | "CONFIRMED" | "CANCELLED";
  whatsappActions?: WhatsAppActionPayload[];
  timestamp: string;
}

const QUICK_PROMPTS = [
  "Give today's complete summary",
  "What is my true net profit today?",
  "Aaj ka mukammal khulasa batao",
  "Who owes me the most?",
  "Which materials are low or had price jumps?",
  "Sold 40 polo shirts to Al-Rehman Exports on credit for 48,000",
  "Bilal ko 1,500 peshgi di",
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
  const [language, setLanguage] = useState<"auto" | "en" | "roman_urdu">("auto");
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [speakingTurnId, setSpeakingTurnId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [committingId, setCommittingId] = useState<string | null>(null);

  // Voice recording (Bedrock Voxtral STT)
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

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
        "Assalam-o-Alaikum! I'm your English / Roman Urdu Voice & Chat Co-Pilot.\n" +
        "Tap the Mic or type credit sales, expenses, or worker advances — I will ALWAYS show a summary with Confirm / Edit / Cancel before touching your books.\n" +
        'Try asking: "What is my true net profit today?" or "Aaj ka net munafa kitna hai?"',
      spokenText:
        "Assalam o Alaikum! Main aap ka Karkhana Pulse Voice Co-Pilot hoon. Aap English ya Roman Urdu mein bol ya likh kar sales, kharchay, ya peshgi record kar sakte hain.",
      timestamp: "Live",
    },
  ]);

  const receivables: ClientReceivable[] = state.clientReceivables ?? [];
  const ledger: LedgerEntry[] = state.ledgerEntries ?? [];

  const stopSpeech = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingTurnId(null);
  }, []);

  const speakText = useCallback(
    (text: string, turnId: string) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 1.02;
      utterance.pitch = 1.0;
      const voices = window.speechSynthesis.getVoices();
      const preferred =
        voices.find((v) => /en-PK|en-IN|ur-PK/i.test(v.lang)) ||
        voices.find((v) => /en-GB|en-US/i.test(v.lang));
      if (preferred) utterance.voice = preferred;
      utterance.onend = () => setSpeakingTurnId(null);
      utterance.onerror = () => setSpeakingTurnId(null);
      setSpeakingTurnId(turnId);
      window.speechSynthesis.speak(utterance);
    },
    [],
  );

  useEffect(() => {
    return () => {
      stopSpeech();
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
    };
  }, [stopSpeech]);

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
      const recentHistory = turns
        .filter((t) => t.id !== "welcome-1")
        .slice(-8)
        .map((t) => ({ role: t.role, text: t.text }));
      const res = await parseDailyChat({
        text: trimmed,
        language,
        history: recentHistory,
      });
      const botId = `bot-${Date.now()}`;
      const botTurn: ChatTurn = {
        id: botId,
        role: "copilot",
        text: res.replyText,
        spokenText: res.spokenText ?? res.replyText,
        modelUsed: res.modelUsed ?? null,
        proposal: res.proposal ?? null,
        proposalStatus: res.proposal ? "PENDING" : undefined,
        whatsappActions: res.whatsappActions ?? [],
        timestamp: nowLabel,
      };
      setTurns((prev) => [...prev, botTurn]);
      if (autoSpeak && (res.spokenText || res.replyText)) {
        speakText(res.spokenText || res.replyText, botId);
      }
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

  const sendVoiceBlob = async (blob: Blob) => {
    setSending(true);
    const nowLabel = new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
    try {
      const filename = `copilot_voice_${Date.now()}.webm`;
      const contentType = blob.type || "audio/webm";
      const file = new File([blob], filename, { type: contentType });
      const presigned = await requestUploadUrl({
        filename,
        contentType,
        mediaType: "audio",
      });
      await uploadFileToPresignedUrl(presigned.uploadUrl, file, contentType);

      const recentHistory = turns
        .filter((t) => t.id !== "welcome-1")
        .slice(-8)
        .map((t) => ({ role: t.role, text: t.text }));
      const res = await parseDailyChat({
        audioS3Key: presigned.s3Key,
        language,
        history: recentHistory,
      });

      const ownerTurn: ChatTurn = {
        id: `owner-voice-${Date.now()}`,
        role: "owner",
        text: res.transcript || "(Voice message transcribed)",
        isVoice: true,
        timestamp: nowLabel,
      };
      const botId = `bot-voice-${Date.now() + 1}`;
      const botTurn: ChatTurn = {
        id: botId,
        role: "copilot",
        text: res.replyText,
        spokenText: res.spokenText ?? res.replyText,
        modelUsed: res.modelUsed ?? null,
        proposal: res.proposal ?? null,
        proposalStatus: res.proposal ? "PENDING" : undefined,
        whatsappActions: res.whatsappActions ?? [],
        timestamp: nowLabel,
      };
      setTurns((prev) => [...prev, ownerTurn, botTurn]);
      if (autoSpeak && (res.spokenText || res.replyText)) {
        speakText(res.spokenText || res.replyText, botId);
      }
    } catch (err) {
      onToast(
        "Voice transcription failed",
        err instanceof ApiError
          ? err.detail
          : "Could not process voice note. Check microphone permissions.",
        "error",
      );
    } finally {
      setSending(false);
    }
  };

  const toggleVoiceRecording = async () => {
    if (isRecording) {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setIsRecording(false);
      setRecordingSec(0);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
      return;
    }

    stopSpeech();
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      onToast(
        "Microphone unavailable",
        "Your browser does not support audio recording here.",
        "error",
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : "audio/webm";
      const recorder = new MediaRecorder(stream, { mimeType });
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        for (const track of stream.getTracks()) track.stop();
        const audioBlob = new Blob(audioChunksRef.current, { type: mimeType });
        if (audioBlob.size > 0) {
          void sendVoiceBlob(audioBlob);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setRecordingSec(0);
      timerRef.current = window.setInterval(() => {
        setRecordingSec((s) => s + 1);
      }, 1000);
    } catch (err) {
      onToast(
        "Microphone permission denied",
        err instanceof Error ? err.message : "Allow microphone access to speak to Co-Pilot.",
        "error",
      );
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
    const finalParty = useEdits
      ? editParty.trim() || turn.proposal.partyName
      : turn.proposal.partyName;
    const finalAmount = useEdits
      ? Math.max(1, Number.parseInt(editAmount, 10) || turn.proposal.amountPkr)
      : turn.proposal.amountPkr;
    const finalNote = useEdits
      ? editNote.trim()
      : turn.proposal.itemSummary || turn.proposal.note;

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

      const commitId = `commit-${Date.now()}`;
      setTurns((prev) => [
        ...prev.map((t) =>
          t.id === turn.id ? { ...t, proposalStatus: "CONFIRMED" as const } : t,
        ),
        {
          id: commitId,
          role: "copilot",
          text: res.replyText,
          spokenText: res.replyText,
          whatsappActions: res.whatsappActions,
          timestamp: new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
        },
      ]);

      if (autoSpeak) {
        speakText(res.replyText, commitId);
      }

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
      {/* LEFT: WHATSAPP-STYLE VOICE & CHAT CO-PILOT */}
      <section className="flex flex-col overflow-hidden rounded-2xl border border-[#E2DFD7] bg-white shadow-2xs xl:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECE4] bg-[#065F46] px-5 py-3.5 text-white">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/15">
              <MessageCircle className="h-5 w-5 text-[#A7F3D0]" />
            </span>
            <div>
              <h2 className="text-base font-bold leading-tight">
                Daily Voice &amp; Chat Co-Pilot
              </h2>
              <p className="text-xs text-[#D1FAE5]">
                English / Roman Urdu Voice · Confirm / Edit / Cancel before saving
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Language Mode Selector */}
            <div className="inline-flex rounded-lg bg-white/15 p-0.5 text-[11px] font-bold">
              {(
                [
                  { id: "auto", label: "Auto" },
                  { id: "en", label: "EN" },
                  { id: "roman_urdu", label: "Roman Urdu" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setLanguage(opt.id)}
                  className={`rounded-md px-2 py-1 transition-colors cursor-pointer ${
                    language === opt.id
                      ? "bg-white text-[#065F46]"
                      : "text-white/85 hover:text-white"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Auto-Speak Voice Reply Toggle */}
            <button
              type="button"
              onClick={() => {
                if (autoSpeak) stopSpeech();
                setAutoSpeak((v) => !v);
              }}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-colors cursor-pointer ${
                autoSpeak
                  ? "bg-[#A7F3D0] text-[#065F46]"
                  : "bg-white/15 text-white/85 hover:bg-white/25"
              }`}
              title="Toggle spoken voice replies"
            >
              {autoSpeak ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
              <span>{autoSpeak ? "Voice ON" : "Voice OFF"}</span>
            </button>
          </div>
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
            const isSpeakingThis = speakingTurnId === turn.id;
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
                  {turn.isVoice && (
                    <span className="mb-1 inline-flex items-center gap-1 rounded-full bg-[#065F46]/10 px-2 py-0.5 text-[10px] font-bold text-[#065F46]">
                      <Mic className="h-3 w-3" />
                      Voice Transcribed (Bedrock Voxtral)
                    </span>
                  )}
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

                  <div className="mt-1.5 flex items-center justify-between gap-3">
                    {!isOwner ? (
                      <button
                        type="button"
                        onClick={() =>
                          isSpeakingThis
                            ? stopSpeech()
                            : speakText(turn.spokenText || turn.text, turn.id)
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#065F46] hover:underline cursor-pointer"
                      >
                        {isSpeakingThis ? (
                          <>
                            <Square className="h-3 w-3 fill-current" />
                            Stop Voice
                          </>
                        ) : (
                          <>
                            <Volume2 className="h-3 w-3" />
                            Listen
                          </>
                        )}
                      </button>
                    ) : (
                      <span />
                    )}
                    <span className="text-[10px] text-[#6B7280]">
                      {turn.modelUsed && !isOwner
                        ? `${turn.modelUsed.replace("mistral.mistral-large-3-675b-instruct", "Mistral Large 3").replace("qwen.qwen3-235b-a22b-2507-v1:0", "Qwen3 235B")} · `
                        : ""}
                      {turn.timestamp}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
          {sending && (
            <div className="flex items-center gap-2 text-xs text-[#6B7280]">
              <Loader2 className="h-4 w-4 animate-spin text-[#065F46]" />
              <span>Voice Co-Pilot processing in English / Roman Urdu…</span>
            </div>
          )}
        </div>

        {/* Chat + Voice Input Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendPrompt(input);
          }}
          className="flex items-center gap-2 border-t border-[#EFECE4] bg-white p-3"
        >
          <button
            type="button"
            disabled={sending}
            onClick={() => void toggleVoiceRecording()}
            className={`inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl px-3.5 text-sm font-bold shadow-2xs transition-colors cursor-pointer disabled:opacity-50 ${
              isRecording
                ? "animate-pulse bg-[#DC2626] text-white hover:bg-[#B91C1C]"
                : "border border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46] hover:bg-[#D1FAE5]"
            }`}
            title="Speak in English or Roman Urdu"
          >
            {isRecording ? (
              <>
                <Square className="h-4 w-4 fill-current" />
                <span className="font-mono text-xs">{recordingSec}s · Send</span>
              </>
            ) : (
              <>
                <Mic className="h-4 w-4" />
                <span className="hidden sm:inline">Speak</span>
              </>
            )}
          </button>

          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              isRecording
                ? "Listening in English / Roman Urdu… tap red button to send"
                : 'Speak or type (e.g. "Aaj ka net munafa kitna hai?" or "Who owes me the most?")…'
            }
            disabled={isRecording}
            className="h-11 flex-1 rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] px-3.5 text-sm text-[#111827] focus:border-[#065F46] focus:bg-white focus:outline-none disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={sending || isRecording || !input.trim()}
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
            <span className="font-mono text-xs font-bold text-[#065F46]">
              Net {formatPkr(trueNetProfit)}
            </span>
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
