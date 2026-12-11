"use client";

import React, { useEffect, useRef, useState } from "react";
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
  const [mode, setMode] = useState<BootstrapMode>("sample");
  const [previewExpanded, setPreviewExpanded] = useState<boolean>(false);

  // Mode 2: WhatsApp .txt upload or paste
  const [chatText, setChatText] = useState<string>("");
  const [chatFilename, setChatFilename] = useState<string | null>(null);
  const [chatDragActive, setChatDragActive] = useState<boolean>(false);
  const chatFileInputRef = useRef<HTMLInputElement | null>(null);

  // Mode 3: Handwritten register (Parchi) photo
  const [parchiFile, setParchiFile] = useState<File | null>(null);
  const [parchiPreviewUrl, setParchiPreviewUrl] = useState<string | null>(null);
  const [parchiDragActive, setParchiDragActive] = useState<boolean>(false);
  const parchiFileInputRef = useRef<HTMLInputElement | null>(null);

  // Extraction progress & results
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
        onError("Empty chat export", "The selected .txt file has no readable lines.");
        return;
      }
      setChatText(text);
      setChatFilename(file.name);
      setResult(null);
    } catch {
      onError("Could not read file", "Please upload a plain-text WhatsApp .txt export.");
    }
  };

  const handleSelectParchiFile = (file: File) => {
    if (!file.type.startsWith("image/")) {
      onError("Unsupported file type", "Please select a JPG, PNG, or WebP photo of the register.");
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
      onError("Chat text required", "Upload a WhatsApp .txt export or paste chat lines first.");
      return;
    }
    if (mode === "parchi" && !parchiFile) {
      onError("Register photo required", "Upload or capture a handwritten parchi photo first.");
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
    <div className="mt-5 space-y-5">
      {/* Main Bootstrap Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs sm:p-6">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-700">
              <Sparkles className="h-3 w-3" />
              <span>Day-0 Zero-Training Onboarding</span>
            </div>
            <h2 className="mt-2 text-lg font-bold tracking-tight text-slate-900">
              Seed Your Digital Production Twin in 60 Seconds
            </h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-600">
              No spreadsheets or ERP migration required. Feed an existing factory
              WhatsApp group chat export or snap a handwritten order register (
              <em>parchi</em>) — Karkhana Pulse extracts active orders, karigar
              piece-rates, and raw material stock automatically.
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 text-[11px] text-slate-600">
            <span className="font-mono font-bold text-slate-900 tabular-nums">
              {currentOrdersCount}
            </span>
            <span>orders</span>
            <span className="text-slate-300">·</span>
            <span className="font-mono font-bold text-slate-900 tabular-nums">
              {currentWorkersCount}
            </span>
            <span>karigars</span>
            <span className="text-slate-300">·</span>
            <span className="font-mono font-bold text-slate-900 tabular-nums">
              {currentStockCount}
            </span>
            <span>SKUs</span>
          </div>
        </div>

        {/* 3-Mode Segmented Selector */}
        <div
          role="tablist"
          aria-label="Bootstrap input source"
          className="mt-5 grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50/90 p-1.5 sm:grid-cols-3"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "sample"}
            onClick={() => setMode("sample")}
            disabled={isRunning}
            className={`flex items-center gap-2.5 rounded-lg px-3.5 py-2.5 text-left transition-all cursor-pointer disabled:opacity-60 ${
              mode === "sample"
                ? "bg-white text-slate-900 shadow-xs ring-1 ring-slate-200"
                : "text-slate-600 hover:bg-white/60 hover:text-slate-900"
            }`}
          >
            <span
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                mode === "sample"
                  ? "bg-emerald-600 text-white"
                  : "bg-slate-200/80 text-slate-600"
              }`}
            >
              <Sparkles className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs font-bold">
                One-Click Sample Export
              </p>
              <p className="truncate text-[11px] text-slate-500">
                Fastest for stage demo (43 lines)
              </p>
            </div>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={mode === "chat"}
            onClick={() => setMode("chat")}
            disabled={isRunning}
            className={`flex items-center gap-2.5 rounded-lg px-3.5 py-2.5 text-left transition-all cursor-pointer disabled:opacity-60 ${
              mode === "chat"
                ? "bg-white text-slate-900 shadow-xs ring-1 ring-slate-200"
                : "text-slate-600 hover:bg-white/60 hover:text-slate-900"
            }`}
          >
            <span
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                mode === "chat"
                  ? "bg-slate-900 text-white"
                  : "bg-slate-200/80 text-slate-600"
              }`}
            >
              <MessageSquareText className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs font-bold">
                Upload / Paste WhatsApp .txt
              </p>
              <p className="truncate text-[11px] text-slate-500">
                Roman Urdu / English chat export
              </p>
            </div>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={mode === "parchi"}
            onClick={() => setMode("parchi")}
            disabled={isRunning}
            className={`flex items-center gap-2.5 rounded-lg px-3.5 py-2.5 text-left transition-all cursor-pointer disabled:opacity-60 ${
              mode === "parchi"
                ? "bg-white text-slate-900 shadow-xs ring-1 ring-slate-200"
                : "text-slate-600 hover:bg-white/60 hover:text-slate-900"
            }`}
          >
            <span
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                mode === "parchi"
                  ? "bg-indigo-600 text-white"
                  : "bg-slate-200/80 text-slate-600"
              }`}
            >
              <Camera className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs font-bold">
                Handwritten Register (Parchi)
              </p>
              <p className="truncate text-[11px] text-slate-500">
                Vision OCR via Bedrock Nova 2 Lite
              </p>
            </div>
          </button>
        </div>

        {/* Mode 1: One-Click Sample Export */}
        {mode === "sample" && (
          <div className="mt-5 space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-emerald-600" />
                  <span className="text-xs font-bold text-slate-900">
                    al_faisal_chat_export.txt
                  </span>
                  <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-800">
                    43 lines · Synthetic Roman Urdu
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewExpanded((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <span>
                    {previewExpanded ? "Hide chat snippet" : "Inspect raw chat"}
                  </span>
                  {previewExpanded ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
              <p className="mt-1.5 text-xs text-slate-600">
                Contains messy WhatsApp updates from Haji Faisal, Master Tariq,
                Bilal, Kamran, and Storekeeper covering 6 active export/local
                orders, 8 karigar piece-rates, and 5 raw material SKUs.
              </p>

              {previewExpanded && (
                <pre className="kp-scroll mt-3 max-h-52 overflow-auto rounded-lg border border-slate-200 bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-slate-100 whitespace-pre-wrap">
                  {SAMPLE_CHAT_SNIPPET}
                </pre>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-[11px] text-slate-500">
                Calls{" "}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-700">
                  POST /api/bootstrap
                </code>{" "}
                with{" "}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-700">
                  useSampleFixture: true
                </code>
                .
              </p>
              <button
                type="button"
                onClick={runBootstrap}
                disabled={isRunning}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
              >
                {isRunning ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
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

        {/* Mode 2: Upload / Paste WhatsApp .txt Export */}
        {mode === "chat" && (
          <div className="mt-5 space-y-4">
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
              className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-5 text-center transition-colors cursor-pointer ${
                chatDragActive
                  ? "border-emerald-400 bg-emerald-50/70"
                  : "border-slate-200 bg-slate-50/60 hover:border-slate-300 hover:bg-slate-50"
              }`}
            >
              <UploadCloud className="h-6 w-6 text-slate-400" />
              <p className="mt-2 text-xs font-semibold text-slate-800">
                Drop a WhatsApp <span className="font-mono">.txt</span> export
                here, or click to browse
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Read directly in browser · Never leaves your workspace until you
                click Extract
              </p>
              {chatFilename && (
                <span className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                  <FileText className="h-3 w-3" />
                  Loaded: {chatFilename}
                </span>
              )}
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label
                  htmlFor="bootstrap-chat-textarea"
                  className="text-xs font-semibold text-slate-700"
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
                    className="text-[11px] font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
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
                className="w-full rounded-xl border border-slate-200 bg-white p-3 font-mono text-xs leading-relaxed text-slate-800 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none disabled:opacity-60"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                {chatText.trim()
                  ? `${chatText.trim().split(/\r?\n/).length} lines ready`
                  : "0 lines loaded"}
              </span>
              <button
                type="button"
                onClick={runBootstrap}
                disabled={isRunning || !chatText.trim()}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                {isRunning ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <UploadCloud className="h-4 w-4" />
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
          <div className="mt-5 space-y-4">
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
                className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-7 text-center transition-colors cursor-pointer ${
                  parchiDragActive
                    ? "border-indigo-400 bg-indigo-50/70"
                    : "border-slate-200 bg-slate-50/60 hover:border-slate-300 hover:bg-slate-50"
                }`}
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
                  <ImageIcon className="h-5 w-5" />
                </span>
                <p className="mt-3 text-xs font-semibold text-slate-900">
                  Drop a handwritten order register (<em>parchi</em>) photo, or
                  tap to open camera
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Uploads via pre-signed URL → parses Urdu/English line items →
                  seeds Production Twin
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:flex-row sm:items-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={parchiPreviewUrl}
                  alt="Handwritten workshop register preview"
                  className="h-36 w-full rounded-xl border border-slate-200 object-cover sm:h-28 sm:w-40"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-slate-900">
                    {parchiFile?.name ?? "parchi_register.jpg"}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {parchiFile
                      ? `${Math.max(1, Math.round(parchiFile.size / 1024))} KB · Ready for pre-signed upload & vision extraction`
                      : "Ready for extraction"}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => parchiFileInputRef.current?.click()}
                      disabled={isRunning}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                    >
                      Replace photo
                    </button>
                    <button
                      type="button"
                      onClick={clearParchiFile}
                      disabled={isRunning}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer disabled:opacity-50"
                    >
                      <X className="h-3 w-3" />
                      Remove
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
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-indigo-600 px-4 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                {isRunning ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Camera className="h-4 w-4" />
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

        {/* Live Animated Extraction Progress */}
        {isRunning && (
          <div className="animate-fade-up mt-5 rounded-xl border border-indigo-200 bg-indigo-50/75 p-4">
            <div className="flex items-center gap-2 text-xs font-bold text-indigo-900">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
              <span>Day-0 Extraction Pipeline Running…</span>
            </div>
            <ol className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
              {EXTRACTION_STEPS.map((label, idx) => {
                const done = idx < activeStepIdx;
                const current = idx === activeStepIdx;
                return (
                  <li
                    key={label}
                    className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-[11px] font-semibold transition-all ${
                      done
                        ? "border-emerald-200 bg-white text-emerald-800"
                        : current
                          ? "border-indigo-300 bg-white text-indigo-900 shadow-2xs"
                          : "border-indigo-100/80 bg-white/50 text-slate-400"
                    }`}
                  >
                    {done ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    ) : current ? (
                      <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-indigo-600" />
                    ) : (
                      <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border border-slate-300 font-mono text-[9px]">
                        {idx + 1}
                      </span>
                    )}
                    <span>{label}</span>
                  </li>
                );
              })}
            </ol>
          </div>
        )}
      </section>

      {/* Emerald Result Summary Banner */}
      {result && !isRunning && (
        <section className="animate-fade-up rounded-2xl border border-emerald-200 bg-emerald-50/80 p-5 shadow-2xs">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs">
                <CheckCircle2 className="h-5 w-5" />
              </span>
              <div>
                <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                  Digital Production Twin Seeded
                </p>
                <h3 className="mt-0.5 text-base font-bold text-slate-900">
                  {result.state.workshopName}
                </h3>
                <p className="mt-0.5 text-xs text-emerald-900/80">
                  Structured orders, piece-rate worker ledger, and fabric stock
                  thresholds are now live and WebSocket-synced.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onViewTwin}
              className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700 cursor-pointer"
            >
              <span>View Live Production Twin</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-3">
            <div className="rounded-xl border border-emerald-200/80 bg-white p-3.5">
              <p className="text-[11px] font-medium text-slate-500">
                Orders Seeded
              </p>
              <p className="mt-1 font-mono text-2xl font-extrabold text-slate-900 tabular-nums">
                {result.ordersSeeded}
              </p>
            </div>
            <div className="rounded-xl border border-emerald-200/80 bg-white p-3.5">
              <p className="text-[11px] font-medium text-slate-500">
                Karigars Seeded
              </p>
              <p className="mt-1 font-mono text-2xl font-extrabold text-slate-900 tabular-nums">
                {result.workersSeeded}
              </p>
            </div>
            <div className="rounded-xl border border-emerald-200/80 bg-white p-3.5">
              <p className="text-[11px] font-medium text-slate-500">
                Stock SKUs Seeded
              </p>
              <p className="mt-1 font-mono text-2xl font-extrabold text-slate-900 tabular-nums">
                {result.stockSeeded}
              </p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
