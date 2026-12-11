"use client";

import React, { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  Image as ImageIcon,
  Loader2,
  MessageSquareText,
  Sparkles,
  UploadCloud,
  X,
} from "lucide-react";
import type { BootstrapResponse } from "@/types/contracts";
import {
  ApiError,
  bootstrapWorkshop,
  requestUploadUrl,
  uploadFileToPresignedUrl,
} from "@/lib/api";
import { AnimatedNumber } from "@/components/motion/AnimatedNumber";

const formatInt = (v: number) => `${Math.round(v)}`;

type BootstrapMode = "sample" | "chat" | "parchi";

const EXTRACTION_STEPS = [
  "Reading unstructured workshop history",
  "Extracting orders, karigars & stock",
  "Seeding Digital Production Twin",
] as const;

const SAMPLE_CHAT_SNIPPET = `[12/17/26, 09:02:11] Haji Faisal (Owner - Synthetic): Assalam o Alaikum team! Al-Faisal Stitching & Export Workshop (Synthetic Data) ka naya production week shuru ho gaya hai.
[12/17/26, 09:05:44] Master Tariq: Stitching Line 1 par ORD-402 (Nordic Wear Co. Synthetic - 200 Navy Cotton Polo Shirts) full speed par hai. Air-cargo deadline kal subah 4:00 AM hai.
[12/17/26, 09:07:18] Haji Faisal (Owner - Synthetic): Yaad rakhna ORD-402 pe 45,000 PKR late penalty clause hai. Tariq sahab aap ka piece rate 210 PKR aur overtime 500/hr fix hai.
[12/17/26, 09:14:30] Bilal: Line 2 par ORD-401 (Alpine Outfitters Ltd. - 160 Cotton Fleece Hoodies 320 GSM) stitch kar raha hoon. 120 complete hain.
[12/17/26, 10:02:45] Storekeeper (Synthetic): MAT-01 Cotton Pique Fabric — Navy: 26.0 meters bacha hai (reorder threshold 20.0m, cost 650 PKR/m).
[12/18/26, 09:15:00] Master Tariq: ORD-402 Nordic Wear polos ke 28 pieces subah complete ho gaye, total 145 done.
[12/18/26, 10:00:00] Karkhana Pulse AI: 6 active orders, 8 karigars, 5 material SKUs tracked (43 lines parsed).`;

interface BootstrapPanelProps {
  currentOrdersCount: number;
  currentWorkersCount: number;
  currentStockCount: number;
  onBootstrapped: (response: BootstrapResponse) => void;
  onViewTwin: () => void;
  onError: (title: string, detail: string) => void;
}

export function BootstrapPanel({
  currentOrdersCount,
  currentWorkersCount,
  currentStockCount,
  onBootstrapped,
  onViewTwin,
  onError,
}: BootstrapPanelProps) {
  const prefersReducedMotion = useReducedMotion();
  const [mode, setMode] = useState<BootstrapMode>("sample");
  const [previewExpanded, setPreviewExpanded] = useState<boolean>(false);

  const [chatText, setChatText] = useState<string>("");
  const [chatFilename, setChatFilename] = useState<string | null>(null);
  const [chatDragActive, setChatDragActive] = useState<boolean>(false);
  const chatFileInputRef = useRef<HTMLInputElement | null>(null);

  const [parchiFile, setParchiFile] = useState<File | null>(null);
  const [parchiPreviewUrl, setParchiPreviewUrl] = useState<string | null>(null);
  const [parchiDragActive, setParchiDragActive] = useState<boolean>(false);
  const parchiFileInputRef = useRef<HTMLInputElement | null>(null);

  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [activeStepIdx, setActiveStepIdx] = useState<number>(0);
  const [result, setResult] = useState<BootstrapResponse | null>(null);

  useEffect(() => {
    return () => {
      if (parchiPreviewUrl) {
        URL.revokeObjectURL(parchiPreviewUrl);
      }
    };
  }, [parchiPreviewUrl]);

  useEffect(() => {
    if (!isRunning) return;
    const t1 = setTimeout(() => setActiveStepIdx(1), 380);
    const t2 = setTimeout(() => setActiveStepIdx(2), 880);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [isRunning]);

  const handleReadChatFile = async (file: File) => {
    try {
      const text = await file.text();
      if (!text.trim()) {
        onError(
          "Empty chat export",
          "The selected .txt file has no readable lines.",
        );
        return;
      }
      setChatText(text);
      setChatFilename(file.name);
      setResult(null);
    } catch {
      onError(
        "Could not read file",
        "Please upload a plain-text WhatsApp .txt export.",
      );
    }
  };

  const handleSelectParchiFile = (file: File) => {
    if (!file.type.startsWith("image/")) {
      onError(
        "Unsupported file type",
        "Please select a JPG, PNG, or WebP photo of the register.",
      );
      return;
    }
    if (parchiPreviewUrl) {
      URL.revokeObjectURL(parchiPreviewUrl);
    }
    setParchiFile(file);
    setParchiPreviewUrl(URL.createObjectURL(file));
    setResult(null);
  };

  const clearParchiFile = () => {
    if (parchiPreviewUrl) {
      URL.revokeObjectURL(parchiPreviewUrl);
    }
    setParchiFile(null);
    setParchiPreviewUrl(null);
    if (parchiFileInputRef.current) {
      parchiFileInputRef.current.value = "";
    }
  };

  const runBootstrap = async () => {
    if (isRunning) return;

    if (mode === "chat" && !chatText.trim()) {
      onError(
        "Chat text required",
        "Upload a WhatsApp .txt export or paste chat lines first.",
      );
      return;
    }
    if (mode === "parchi" && !parchiFile) {
      onError(
        "Register photo required",
        "Upload or capture a handwritten parchi photo first.",
      );
      return;
    }

    setIsRunning(true);
    setActiveStepIdx(0);
    setResult(null);

    try {
      let response: BootstrapResponse;

      if (mode === "sample") {
        response = await bootstrapWorkshop({ useSampleFixture: true });
      } else if (mode === "chat") {
        response = await bootstrapWorkshop({ chatText: chatText.trim() });
      } else {
        const file = parchiFile!;
        const contentType = file.type || "image/jpeg";
        const presigned = await requestUploadUrl({
          filename: file.name || "parchi_register.jpg",
          contentType,
          mediaType: "image",
        });
        await uploadFileToPresignedUrl(presigned.uploadUrl, file, contentType);
        setActiveStepIdx(1);
        response = await bootstrapWorkshop({ imageS3Key: presigned.s3Key });
      }

      setActiveStepIdx(2);
      setResult(response);
      onBootstrapped(response);
    } catch (err) {
      const detail =
        err instanceof ApiError
          ? err.detail
          : "Could not bootstrap Digital Production Twin.";
      onError("Day-0 Bootstrap failed", detail);
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Main Bootstrap Card */}
      <section className="rounded-2xl border border-[#E2DFD7] bg-white p-6 shadow-2xs sm:p-8">
        <div className="flex flex-col gap-4 border-b border-[#EFECE4] pb-5 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-3.5 py-1 text-sm font-semibold text-[#065F46]">
              <Sparkles className="h-4 w-4" />
              <span>Day-0 Zero-Training Onboarding</span>
            </div>
            <h2 className="mt-3 text-xl font-bold tracking-tight text-[#111827] sm:text-2xl">
              Seed Your Digital Production Twin in 60 Seconds
            </h2>
            <p className="mt-2 max-w-2xl text-base leading-relaxed text-[#374151]">
              No spreadsheets or ERP migration required. Feed an existing
              factory WhatsApp group chat export or snap a handwritten order
              register (<em>parchi</em>) — Karkhana Pulse extracts active
              orders, karigar piece-rates, and raw material stock automatically.
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2.5 rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] px-4 py-2.5 text-sm text-[#374151]">
            <span className="font-mono font-bold text-[#111827] tabular-nums">
              {currentOrdersCount}
            </span>
            <span>orders</span>
            <span className="text-[#CFCBC0]">·</span>
            <span className="font-mono font-bold text-[#111827] tabular-nums">
              {currentWorkersCount}
            </span>
            <span>karigars</span>
            <span className="text-[#CFCBC0]">·</span>
            <span className="font-mono font-bold text-[#111827] tabular-nums">
              {currentStockCount}
            </span>
            <span>SKUs</span>
          </div>
        </div>

        {/* 3-Mode Selector */}
        <div
          role="tablist"
          aria-label="Bootstrap input source"
          className="mt-6 grid grid-cols-1 gap-2.5 rounded-2xl border border-[#E2DFD7] bg-[#F7F6F2] p-1.5 sm:grid-cols-3"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "sample"}
            onClick={() => setMode("sample")}
            disabled={isRunning}
            className={`flex min-h-16 items-center gap-3 rounded-xl px-4 py-3 text-left transition-all cursor-pointer disabled:opacity-60 ${
              mode === "sample"
                ? "bg-white text-[#111827] shadow-xs ring-1 ring-[#E2DFD7]"
                : "text-[#374151] hover:bg-white/60 hover:text-[#111827]"
            }`}
          >
            <span
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                mode === "sample"
                  ? "bg-[#065F46] text-white"
                  : "bg-[#EFECE4] text-[#4B5563]"
              }`}
            >
              <Sparkles className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-base font-bold">Sample Export</p>
              <p className="truncate text-sm text-[#4B5563]">
                1-click demo (43 lines)
              </p>
            </div>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={mode === "chat"}
            onClick={() => setMode("chat")}
            disabled={isRunning}
            className={`flex min-h-16 items-center gap-3 rounded-xl px-4 py-3 text-left transition-all cursor-pointer disabled:opacity-60 ${
              mode === "chat"
                ? "bg-white text-[#111827] shadow-xs ring-1 ring-[#E2DFD7]"
                : "text-[#374151] hover:bg-white/60 hover:text-[#111827]"
            }`}
          >
            <span
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                mode === "chat"
                  ? "bg-[#065F46] text-white"
                  : "bg-[#EFECE4] text-[#4B5563]"
              }`}
            >
              <MessageSquareText className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-base font-bold">WhatsApp .txt</p>
              <p className="truncate text-sm text-[#4B5563]">
                Upload or paste chat
              </p>
            </div>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={mode === "parchi"}
            onClick={() => setMode("parchi")}
            disabled={isRunning}
            className={`flex min-h-16 items-center gap-3 rounded-xl px-4 py-3 text-left transition-all cursor-pointer disabled:opacity-60 ${
              mode === "parchi"
                ? "bg-white text-[#111827] shadow-xs ring-1 ring-[#E2DFD7]"
                : "text-[#374151] hover:bg-white/60 hover:text-[#111827]"
            }`}
          >
            <span
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                mode === "parchi"
                  ? "bg-[#065F46] text-white"
                  : "bg-[#EFECE4] text-[#4B5563]"
              }`}
            >
              <Camera className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-base font-bold">Parchi Photo</p>
              <p className="truncate text-sm text-[#4B5563]">
                Bedrock Vision OCR
              </p>
            </div>
          </button>
        </div>

        {/* Mode 1: Sample Export */}
        {mode === "sample" && (
          <div className="mt-6 space-y-5">
            <div className="rounded-2xl border border-[#E2DFD7] bg-[#F7F6F2] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <FileText className="h-5 w-5 text-[#065F46]" />
                  <span className="font-mono text-base font-bold text-[#111827]">
                    al_faisal_chat_export.txt
                  </span>
                  <span className="rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-0.5 text-sm font-semibold text-[#065F46]">
                    43 lines · Synthetic Roman Urdu
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewExpanded((v) => !v)}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#E2DFD7] bg-white px-3.5 text-sm font-semibold text-[#111827] hover:bg-[#EFECE4] cursor-pointer"
                >
                  <span>
                    {previewExpanded ? "Hide chat snippet" : "Inspect raw chat"}
                  </span>
                  {previewExpanded ? (
                    <ChevronUp className="h-4 w-4" />
                  ) : (
                    <ChevronDown className="h-4 w-4" />
                  )}
                </button>
              </div>
              <p className="mt-2.5 text-base leading-relaxed text-[#374151]">
                Contains realistic WhatsApp updates from Haji Faisal, Master
                Tariq, Bilal, Kamran, and Storekeeper covering 6 active orders,
                8 karigar piece-rates, and 5 raw material SKUs.
              </p>

              {previewExpanded && (
                <pre className="kp-scroll mt-4 max-h-60 overflow-auto rounded-xl bg-[#111827] p-4 font-mono text-sm leading-relaxed text-[#F7F6F2] whitespace-pre-wrap">
                  {SAMPLE_CHAT_SNIPPET}
                </pre>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-[#4B5563]">
                Calls{" "}
                <code className="rounded bg-[#EFECE4] px-2 py-0.5 font-mono text-[#111827]">
                  POST /api/bootstrap
                </code>
              </p>
              <button
                type="button"
                onClick={runBootstrap}
                disabled={isRunning}
                className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#065F46] px-6 text-base font-semibold text-white shadow-xs transition-colors hover:bg-[#047857] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
              >
                {isRunning ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <Sparkles className="h-5 w-5" />
                )}
                <span>
                  {isRunning
                    ? "Extracting Twin…"
                    : "Bootstrap from Sample WhatsApp Export"}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* Mode 2: WhatsApp .txt Upload/Paste */}
        {mode === "chat" && (
          <div className="mt-6 space-y-5">
            <input
              ref={chatFileInputRef}
              type="file"
              accept=".txt,text/plain"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleReadChatFile(file);
              }}
            />

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setChatDragActive(true);
              }}
              onDragLeave={() => setChatDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setChatDragActive(false);
                const file = e.dataTransfer.files?.[0];
                if (file) void handleReadChatFile(file);
              }}
              onClick={() => chatFileInputRef.current?.click()}
              className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-6 text-center transition-colors cursor-pointer ${
                chatDragActive
                  ? "border-[#065F46] bg-[#ECFDF5]"
                  : "border-[#CFCBC0] bg-[#F7F6F2] hover:border-[#065F46]/60"
              }`}
            >
              <UploadCloud className="h-7 w-7 text-[#065F46]" />
              <p className="mt-2.5 text-base font-semibold text-[#111827]">
                Drop a WhatsApp <span className="font-mono">.txt</span> export
                here, or tap to browse
              </p>
              <p className="mt-1 text-sm text-[#4B5563]">
                Read directly in your browser before extraction
              </p>
              {chatFilename && (
                <span className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-1 text-sm font-semibold text-[#065F46]">
                  <FileText className="h-4 w-4" />
                  Loaded: {chatFilename}
                </span>
              )}
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <label
                  htmlFor="bootstrap-chat-textarea"
                  className="text-base font-semibold text-[#111827]"
                >
                  Or paste WhatsApp chat messages directly
                </label>
                {chatText.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setChatText("");
                      setChatFilename(null);
                    }}
                    className="text-sm font-semibold text-[#4B5563] hover:text-[#111827] cursor-pointer"
                  >
                    Clear text
                  </button>
                )}
              </div>
              <textarea
                id="bootstrap-chat-textarea"
                rows={6}
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                disabled={isRunning}
                placeholder="[12/18/26, 09:05] Master Tariq: ORD-402 Nordic Wear 200 Navy Polos, 145 done, 45,000 PKR penalty..."
                className="w-full rounded-2xl border border-[#CFCBC0] bg-white p-4 font-mono text-sm leading-relaxed text-[#111827] placeholder:text-[#6B7280] focus:border-[#065F46] focus:outline-none disabled:opacity-60"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="font-mono text-sm text-[#4B5563] tabular-nums">
                {chatText.trim()
                  ? `${chatText.trim().split(/\r?\n/).length} lines ready`
                  : "0 lines loaded"}
              </span>
              <button
                type="button"
                onClick={runBootstrap}
                disabled={isRunning || !chatText.trim()}
                className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#065F46] px-6 text-base font-semibold text-white shadow-xs transition-colors hover:bg-[#047857] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                {isRunning ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <UploadCloud className="h-5 w-5" />
                )}
                <span>
                  {isRunning ? "Extracting Twin…" : "Extract & Seed Workshop"}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* Mode 3: Handwritten Register (Parchi) Photo */}
        {mode === "parchi" && (
          <div className="mt-6 space-y-5">
            <input
              ref={parchiFileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleSelectParchiFile(file);
              }}
            />

            {!parchiPreviewUrl ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setParchiDragActive(true);
                }}
                onDragLeave={() => setParchiDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setParchiDragActive(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) handleSelectParchiFile(file);
                }}
                onClick={() => parchiFileInputRef.current?.click()}
                className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition-colors cursor-pointer ${
                  parchiDragActive
                    ? "border-[#065F46] bg-[#ECFDF5]"
                    : "border-[#CFCBC0] bg-[#F7F6F2] hover:border-[#065F46]/60"
                }`}
              >
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#065F46] ring-1 ring-[#A7F3D0]">
                  <ImageIcon className="h-6 w-6" />
                </span>
                <p className="mt-3.5 text-base font-bold text-[#111827]">
                  Drop a handwritten order register (<em>parchi</em>) photo, or
                  tap to open camera
                </p>
                <p className="mt-1 text-sm text-[#4B5563]">
                  Uploads via pre-signed URL → parses Urdu/English line items →
                  seeds Production Twin
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-4 rounded-2xl border border-[#E2DFD7] bg-[#F7F6F2] p-5 sm:flex-row sm:items-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={parchiPreviewUrl}
                  alt="Handwritten workshop register preview"
                  className="h-40 w-full rounded-xl border border-[#E2DFD7] object-cover sm:h-32 sm:w-44"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-base font-bold text-[#111827]">
                    {parchiFile?.name ?? "parchi_register.jpg"}
                  </p>
                  <p className="mt-1 text-sm text-[#4B5563]">
                    {parchiFile
                      ? `${Math.max(1, Math.round(parchiFile.size / 1024))} KB · Ready for vision extraction`
                      : "Ready for extraction"}
                  </p>
                  <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => parchiFileInputRef.current?.click()}
                      disabled={isRunning}
                      className="min-h-10 rounded-xl border border-[#E2DFD7] bg-white px-4 text-sm font-semibold text-[#111827] hover:bg-[#EFECE4] cursor-pointer disabled:opacity-50"
                    >
                      Replace photo
                    </button>
                    <button
                      type="button"
                      onClick={clearParchiFile}
                      disabled={isRunning}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-[#BE123C] hover:bg-[#FFF1F2] cursor-pointer disabled:opacity-50"
                    >
                      <X className="h-4 w-4" />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-3">
              <button
                type="button"
                onClick={runBootstrap}
                disabled={isRunning || !parchiFile}
                className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#065F46] px-6 text-base font-semibold text-white shadow-xs transition-colors hover:bg-[#047857] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                {isRunning ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <Camera className="h-5 w-5" />
                )}
                <span>
                  {isRunning
                    ? "Uploading & Reading Register…"
                    : "Upload & Seed from Parchi Photo"}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* Extraction Progress */}
        {isRunning && (
          <motion.div
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="mt-6 rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5] p-5"
          >
            <div className="flex items-center gap-2.5 text-base font-bold text-[#065F46]">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span>Day-0 Extraction Pipeline Running…</span>
            </div>
            <ol className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {EXTRACTION_STEPS.map((label, idx) => {
                const done = idx < activeStepIdx;
                const current = idx === activeStepIdx;
                return (
                  <li
                    key={label}
                    className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-3 text-sm font-semibold transition-all ${
                      done
                        ? "border-[#A7F3D0] bg-white text-[#047857]"
                        : current
                          ? "border-[#065F46] bg-white text-[#111827] shadow-xs ring-2 ring-[#065F46]/15"
                          : "border-[#E2DFD7] bg-white/60 text-[#4B5563]"
                    }`}
                  >
                    {done ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[#047857]" />
                    ) : current ? (
                      <span className="relative flex h-3.5 w-3.5 shrink-0">
                        {!prefersReducedMotion && (
                          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#065F46] opacity-75" />
                        )}
                        <span className="relative inline-flex h-3.5 w-3.5 rounded-full bg-[#065F46]" />
                      </span>
                    ) : (
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[#CFCBC0] font-mono text-xs">
                        {idx + 1}
                      </span>
                    )}
                    <span>{label}</span>
                  </li>
                );
              })}
            </ol>
          </motion.div>
        )}
      </section>

      {/* Result Summary Banner */}
      {result && !isRunning && (
        <motion.section
          initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28 }}
          className="rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5] p-6 shadow-xs"
        >
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="flex items-start gap-3.5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#065F46] text-white">
                <CheckCircle2 className="h-6 w-6" />
              </span>
              <div>
                <p className="text-sm font-bold uppercase tracking-wider text-[#065F46]">
                  Digital Production Twin Seeded
                </p>
                <h3 className="mt-0.5 text-xl font-bold text-[#111827]">
                  {result.state.workshopName}
                </h3>
                <p className="mt-1 text-base text-[#374151]">
                  Structured orders, piece-rate worker ledger, and fabric stock
                  thresholds are now live.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onViewTwin}
              className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#065F46] px-5 text-base font-semibold text-white shadow-xs transition-colors hover:bg-[#047857] cursor-pointer"
            >
              <span>View Live Production Twin</span>
              <ArrowRight className="h-5 w-5" />
            </button>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-[#A7F3D0] bg-white p-4">
              <p className="text-sm font-medium text-[#4B5563]">Orders Seeded</p>
              <p className="mt-1 font-mono text-2xl font-extrabold text-[#111827] tabular-nums">
                <AnimatedNumber value={result.ordersSeeded} format={formatInt} />
              </p>
            </div>
            <div className="rounded-xl border border-[#A7F3D0] bg-white p-4">
              <p className="text-sm font-medium text-[#4B5563]">
                Karigars Seeded
              </p>
              <p className="mt-1 font-mono text-2xl font-extrabold text-[#111827] tabular-nums">
                <AnimatedNumber value={result.workersSeeded} format={formatInt} />
              </p>
            </div>
            <div className="rounded-xl border border-[#A7F3D0] bg-white p-4">
              <p className="text-sm font-medium text-[#4B5563]">
                Stock SKUs Seeded
              </p>
              <p className="mt-1 font-mono text-2xl font-extrabold text-[#111827] tabular-nums">
                <AnimatedNumber value={result.stockSeeded} format={formatInt} />
              </p>
            </div>
          </div>
        </motion.section>
      )}
    </div>
  );
}
