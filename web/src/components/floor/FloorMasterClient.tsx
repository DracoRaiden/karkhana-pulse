"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { QRCodeSVG } from "qrcode.react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Mic,
  Play,
  Send,
  Square,
  UserX,
  X,
} from "lucide-react";
import type {
  FloorEventRequest,
  FloorEventResponse,
  ProductionStage,
} from "@/types/contracts";
import { useWorkshopSync } from "@/hooks/useWorkshopSync";
import {
  ApiError,
  requestUploadUrl,
  submitFloorEvent,
  uploadFileToPresignedUrl,
} from "@/lib/api";
import {
  DEMO_SCENARIOS,
  type DemoScenarioTrigger,
} from "@/lib/demoScenarios";
import { FloorEventBubble } from "@/components/floor/FloorEventBubble";
import { SelfieAttendanceCard } from "@/components/floor/SelfieAttendanceCard";
import { ImageLightboxModal } from "@/components/shared/ImageLightboxModal";
import {
  AnimatedSegmentedControl,
  type SegmentedOption,
} from "@/components/motion/AnimatedSegmentedControl";

type FloorTab = "chat" | "shift" | "scenarios";

const FLOOR_TABS: readonly SegmentedOption<FloorTab>[] = [
  { value: "chat", label: "Chat" },
  { value: "shift", label: "Selfie Shift" },
  { value: "scenarios", label: "Demos (3)" },
];

const STATIONS: { id: ProductionStage; label: string }[] = [
  { id: "CUTTING", label: "Cutting" },
  { id: "STITCHING", label: "Stitching" },
  { id: "QC", label: "QC" },
  { id: "DISPATCH", label: "Dispatch" },
];

const FALLBACK_SUPERVISORS = [
  "Master Tariq",
  "Bilal",
  "Kamran",
  "Sajid",
  "Imran",
  "Farhan",
  "Usman",
  "Naveed",
];

const SCENARIO_DISPLAY: Record<
  string,
  {
    title: string;
    description: string;
    icon: React.ComponentType<{ className?: string }>;
    iconTone: string;
  }
> = {
  "scenario-1-hero-disruption": {
    title: "Machine Jam + Oil Stain Photo",
    description:
      "Attaches stained shirt photo & triggers a PKR 45,000 cutoff alert on Management Board.",
    icon: AlertTriangle,
    iconTone: "border-[#FECDD3] bg-[#FFF1F2] text-[#BE123C]",
  },
  "scenario-2-piece-rate-credit": {
    title: "Batch Completed (40 Hoodies)",
    description:
      "Advances ORD-401 progress & credits Bilal's piece-rate wage live.",
    icon: CheckCircle2,
    iconTone: "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]",
  },
  "scenario-3-worker-absence": {
    title: "Karigar Absent (Fever)",
    description:
      "Marks Kamran unavailable & recalculates cutting station capacity.",
    icon: UserX,
    iconTone: "border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]",
  },
};

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

const AUDIO_MIME_PRIORITY = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
  "audio/ogg;codecs=opus",
] as const;

function pickSupportedAudioMimeType(): string {
  if (
    typeof MediaRecorder === "undefined" ||
    typeof MediaRecorder.isTypeSupported !== "function"
  ) {
    return "";
  }
  for (const candidate of AUDIO_MIME_PRIORITY) {
    try {
      if (MediaRecorder.isTypeSupported(candidate)) {
        return candidate;
      }
    } catch {
      // Ignore unsupported probe errors
    }
  }
  return "";
}

function resolveAudioUploadMeta(rawMimeType: string | undefined): {
  extension: "webm" | "m4a" | "ogg";
  contentType: string;
} {
  const normalized = (rawMimeType || "").toLowerCase();
  if (
    normalized.includes("mp4") ||
    normalized.includes("m4a") ||
    normalized.includes("aac")
  ) {
    return { extension: "m4a", contentType: "audio/mp4" };
  }
  if (normalized.includes("ogg")) {
    return { extension: "ogg", contentType: "audio/ogg" };
  }
  return { extension: "webm", contentType: "audio/webm" };
}

const RECORDING_EQ_PEAKS = [0.45, 0.95, 0.65, 1, 0.72, 0.9, 0.5];

export function FloorMasterClient() {
  const prefersReducedMotion = useReducedMotion();
  const { state, applySnapshot, pushToast } = useWorkshopSync();

  const [activeTab, setActiveTab] = useState<FloorTab>("chat");
  const [station, setStation] = useState<ProductionStage>("STITCHING");
  const [submittedBy, setSubmittedBy] = useState<string>("Master Tariq");
  const [messageText, setMessageText] = useState<string>("");

  // Attachments
  const [imageS3Key, setImageS3Key] = useState<string | null>(null);
  const [imagePreviewLocalUrl, setImagePreviewLocalUrl] = useState<
    string | null
  >(null);
  const [imageFilename, setImageFilename] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState<boolean>(false);

  const [audioS3Key, setAudioS3Key] = useState<string | null>(null);
  const [audioDurationSec, setAudioDurationSec] = useState<number>(0);
  const [uploadingAudio, setUploadingAudio] = useState<boolean>(false);

  // Voice recording state
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordingSec, setRecordingSec] = useState<number>(0);
  const [micNotice, setMicNotice] = useState<string | null>(null);

  // Submission & receipts
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [runningScenarioId, setRunningScenarioId] = useState<string | null>(
    null,
  );
  const [localEventIds, setLocalEventIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [receiptsByEventId, setReceiptsByEventId] = useState<
    Record<string, FloorEventResponse>
  >({});
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  // QR code URL for Scenarios panel
  const [floorUrl, setFloorUrl] = useState<string>("/floor");
  const [copiedUrl, setCopiedUrl] = useState<boolean>(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingSecRef = useRef<number>(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const feedEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setFloorUrl(`${window.location.origin}/floor`);
    }
  }, []);

  const supervisors = useMemo(() => {
    const fromState =
      state?.workers.map((w) => w.name).filter((n) => n.trim().length > 0) ??
      [];
    if (fromState.length === 0) return FALLBACK_SUPERVISORS;
    return fromState;
  }, [state?.workers]);

  const floorEvents = useMemo(() => {
    const events = state?.floorEvents ?? [];
    return [...events].sort(
      (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt),
    );
  }, [state?.floorEvents]);

  useEffect(() => {
    if (activeTab === "chat") {
      feedEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [floorEvents.length, activeTab]);

  const stopMediaStream = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Track may already be ended
        }
      });
      mediaStreamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = null;
      }
      const recorder = mediaRecorderRef.current;
      if (recorder && recorder.state !== "inactive") {
        try {
          recorder.ondataavailable = null;
          recorder.onstop = null;
          recorder.onerror = null;
          recorder.stop();
        } catch {
          // Ignore recorder teardown errors
        }
      }
      mediaRecorderRef.current = null;
      stopMediaStream();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (imagePreviewLocalUrl) {
        URL.revokeObjectURL(imagePreviewLocalUrl);
      }
    };
  }, [imagePreviewLocalUrl]);

  const clearImageAttachment = () => {
    if (imagePreviewLocalUrl) {
      URL.revokeObjectURL(imagePreviewLocalUrl);
    }
    setImagePreviewLocalUrl(null);
    setImageS3Key(null);
    setImageFilename(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const clearAudioAttachment = () => {
    setAudioS3Key(null);
    setAudioDurationSec(0);
  };

  const handleImageSelected = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const localUrl = URL.createObjectURL(file);
    if (imagePreviewLocalUrl) {
      URL.revokeObjectURL(imagePreviewLocalUrl);
    }
    setImagePreviewLocalUrl(localUrl);
    setImageFilename(file.name);
    setUploadingImage(true);

    try {
      const contentType = file.type || "image/jpeg";
      const presigned = await requestUploadUrl({
        filename: file.name || "defect_photo.jpg",
        contentType,
        mediaType: "image",
      });
      await uploadFileToPresignedUrl(presigned.uploadUrl, file, contentType);
      setImageS3Key(presigned.s3Key);
      pushToast({
        title: "Photo attached",
        description: "Tap Send to submit your update.",
        tone: "success",
        durationMs: 2800,
      });
    } catch (err) {
      clearImageAttachment();
      const detail =
        err instanceof ApiError
          ? err.detail
          : "Could not upload defect photo.";
      pushToast({
        title: "Photo upload failed",
        description: detail,
        tone: "error",
      });
    } finally {
      setUploadingImage(false);
    }
  };

  const stopRecordingAndUpload = () => {
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      try {
        recorder.stop();
      } catch {
        stopMediaStream();
      }
    } else {
      stopMediaStream();
    }
    setIsRecording(false);
  };

  const handleToggleVoiceRecord = async () => {
    setMicNotice(null);

    if (isRecording) {
      stopRecordingAndUpload();
      return;
    }

    if (
      typeof window === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setMicNotice(
        "Voice recording requires HTTPS or localhost microphone permission. Type below or try Quick Scenarios.",
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];
      recordingSecRef.current = 0;
      setRecordingSec(0);

      const chosenMimeType = pickSupportedAudioMimeType();
      const recorder = chosenMimeType
        ? new MediaRecorder(stream, { mimeType: chosenMimeType })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (evt) => {
        if (evt.data && evt.data.size > 0) {
          audioChunksRef.current.push(evt.data);
        }
      };

      recorder.onerror = () => {
        if (recordingTimerRef.current) {
          clearInterval(recordingTimerRef.current);
          recordingTimerRef.current = null;
        }
        stopMediaStream();
        mediaRecorderRef.current = null;
        audioChunksRef.current = [];
        setIsRecording(false);
        setMicNotice(
          "Recording was interrupted. Try again or type your update below.",
        );
      };

      recorder.onstop = async () => {
        stopMediaStream();
        mediaRecorderRef.current = null;

        const duration = Math.max(1, recordingSecRef.current);
        const { extension, contentType } = resolveAudioUploadMeta(
          recorder.mimeType || chosenMimeType,
        );
        const blob = new Blob(audioChunksRef.current, { type: contentType });
        audioChunksRef.current = [];

        if (blob.size === 0) {
          setMicNotice("No audio captured. Please try again.");
          return;
        }

        setUploadingAudio(true);
        try {
          const filename = `voice_note_${Date.now()}.${extension}`;
          const presigned = await requestUploadUrl({
            filename,
            contentType,
            mediaType: "audio",
          });
          await uploadFileToPresignedUrl(
            presigned.uploadUrl,
            blob,
            contentType,
          );
          setAudioS3Key(presigned.s3Key);
          setAudioDurationSec(duration);
          pushToast({
            title: "Voice note ready",
            description: `${formatTimer(duration)} audio attached. Tap Send.`,
            tone: "success",
            durationMs: 3000,
          });
        } catch (err) {
          const detail =
            err instanceof ApiError
              ? err.detail
              : "Could not upload voice note.";
          pushToast({
            title: "Voice upload failed",
            description: detail,
            tone: "error",
          });
        } finally {
          setUploadingAudio(false);
        }
      };

      recorder.start(250);
      setIsRecording(true);
      recordingTimerRef.current = setInterval(() => {
        recordingSecRef.current += 1;
        setRecordingSec(recordingSecRef.current);
      }, 1000);
    } catch {
      stopMediaStream();
      mediaRecorderRef.current = null;
      setIsRecording(false);
      setMicNotice(
        "Microphone access denied or unavailable. Type below or try Quick Scenarios.",
      );
    }
  };

  const executeFloorSubmission = async (
    req: FloorEventRequest,
    clearInputsAfter: boolean,
  ): Promise<boolean> => {
    setSubmitting(true);

    try {
      const response = await submitFloorEvent(req);

      setLocalEventIds((prev) => {
        const next = new Set(prev);
        next.add(response.parsedEvent.eventId);
        return next;
      });
      setReceiptsByEventId((prev) => ({
        ...prev,
        [response.parsedEvent.eventId]: response,
      }));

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

      if (clearInputsAfter) {
        setMessageText("");
        clearImageAttachment();
        clearAudioAttachment();
      }

      if (response.createdApprovals.length > 0) {
        pushToast({
          title: `Sent · ${response.createdApprovals.length} Management approval${
            response.createdApprovals.length > 1 ? "s" : ""
          } created`,
          description:
            response.rippleImpact?.summary ??
            "Management Panel updated live.",
          tone: "warning",
          durationMs: 6000,
          action: {
            label: "View on Management Board",
            href: "/owner",
          },
        });
      } else {
        pushToast({
          title: "Karigar update sent",
          description: response.parsedEvent.orderCode
            ? `${response.parsedEvent.orderCode} updated on Management Board.`
            : "Workshop updated live.",
          tone: "success",
          durationMs: 4500,
          action: {
            label: "View on Management Board",
            href: "/owner",
          },
        });
      }
      return true;
    } catch (err) {
      const detail =
        err instanceof ApiError
          ? err.detail
          : "Could not submit karigar update to backend.";
      pushToast({
        title: "Submission failed",
        description: detail,
        tone: "error",
      });
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (submitting || uploadingImage || uploadingAudio || isRecording) return;

    const trimmed = messageText.trim();
    if (!trimmed && !audioS3Key && !imageS3Key) {
      return;
    }

    await executeFloorSubmission(
      {
        text: trimmed || null,
        audioS3Key,
        imageS3Key,
        station,
        submittedBy,
      },
      true,
    );
  };

  const handleTriggerScenario = async (scenario: DemoScenarioTrigger) => {
    if (submitting || uploadingImage || uploadingAudio || isRecording) return;
    setRunningScenarioId(scenario.id);
    setStation(scenario.station);
    setSubmittedBy(scenario.submittedBy);

    let uploadedSampleKey: string | null = scenario.request.imageS3Key ?? null;

    if (scenario.samplePhotoPath) {
      setUploadingImage(true);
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
          uploadedSampleKey = presigned.s3Key;
        }
      } catch {
        uploadedSampleKey = null;
      } finally {
        setUploadingImage(false);
      }
    }

    const ok = await executeFloorSubmission(
      {
        ...scenario.request,
        imageS3Key: uploadedSampleKey,
      },
      false,
    );
    setRunningScenarioId(null);
    if (ok) {
      setActiveTab("chat");
    }
  };

  const handleCopyFloorUrl = async () => {
    try {
      await navigator.clipboard.writeText(floorUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const canSend =
    !submitting &&
    !uploadingImage &&
    !uploadingAudio &&
    !isRecording &&
    (messageText.trim().length > 0 ||
      Boolean(audioS3Key) ||
      Boolean(imageS3Key));

  const isBusy = submitting || uploadingImage || uploadingAudio;

  return (
    <div className="flex h-[100dvh] w-full flex-col items-center overflow-hidden bg-transparent md:justify-center md:px-4 md:py-6">
      {/* Edge-to-edge native height on mobile (< md), clean max-w-xl card on desktop */}
      <div className="flex h-full w-full flex-col overflow-hidden bg-white md:h-[min(860px,calc(100dvh-3rem))] md:max-w-xl md:rounded-3xl md:border md:border-[#E2DFD7] md:shadow-xl md:shadow-[#111827]/8">
        {/* 1. Minimal Slim Header (56px) */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[#E2DFD7] bg-white px-3.5 sm:px-4">
          <Link
            href="/demo"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-sm font-semibold text-[#374151] transition-colors hover:bg-[#F7F6F2] hover:text-[#111827]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Roles</span>
          </Link>

          <h1 className="text-base font-semibold tracking-tight text-[#111827]">
            Karigar App
          </h1>

          <Link
            href="/owner"
            className="inline-flex min-h-10 items-center rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-3.5 text-sm font-semibold text-[#065F46] transition-colors hover:bg-[#D1FAE5]"
          >
            Management
          </Link>
        </header>

        {/* 2. Clean 2-Panel Switcher */}
        <div className="shrink-0 border-b border-[#EFECE4] bg-[#F7F6F2]/70 px-3.5 py-2.5 sm:px-4">
          <AnimatedSegmentedControl
            options={FLOOR_TABS}
            value={activeTab}
            onChange={setActiveTab}
            layoutId="floor-panel-tab"
            ariaLabel="Karigar app panels"
            equalWidth
            className="w-full rounded-xl border border-[#E2DFD7] bg-white p-1"
            buttonClassName="min-h-10 rounded-lg px-3 py-1.5 text-sm font-semibold sm:text-[15px]"
          />
        </div>

        {/* PANEL 1: CHAT & REPORT */}
        {activeTab === "chat" && (
          <div className="flex min-h-0 flex-1 flex-col">
            {/* Single Slim Context Row (48px): Station + Master side-by-side */}
            <div className="grid shrink-0 grid-cols-2 gap-2 border-b border-[#E2DFD7] bg-white px-3.5 py-2 sm:px-4">
              <label className="flex min-w-0 items-center gap-2 rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] px-3">
                <span className="shrink-0 text-sm font-medium text-[#4B5563]">
                  Station
                </span>
                <select
                  aria-label="Production station"
                  value={station}
                  onChange={(e) =>
                    setStation(e.target.value as ProductionStage)
                  }
                  className="h-11 min-w-0 flex-1 bg-transparent text-sm font-semibold text-[#111827] focus:outline-none"
                >
                  {STATIONS.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex min-w-0 items-center gap-2 rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] px-3">
                <span className="shrink-0 text-sm font-medium text-[#4B5563]">
                  Karigar
                </span>
                <select
                  aria-label="Select karigar"
                  value={submittedBy}
                  onChange={(e) => setSubmittedBy(e.target.value)}
                  className="h-11 min-w-0 flex-1 truncate bg-transparent text-sm font-semibold text-[#111827] focus:outline-none"
                >
                  {supervisors.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Generous Full-Height Message Feed */}
            <div className="kp-scroll min-h-0 flex-1 overflow-y-auto bg-[#F7F6F2] px-3.5 py-4 sm:px-4">
              {floorEvents.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center p-6 text-center">
                  <p className="text-base font-semibold text-[#111827]">
                    No karigar updates yet
                  </p>
                  <p className="mt-1.5 max-w-[300px] text-base leading-relaxed text-[#4B5563]">
                    Send an Urdu or English note, snap a defect photo, or try a
                    Quick Scenario.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {floorEvents.map((evt) => (
                    <FloorEventBubble
                      key={evt.eventId}
                      event={evt}
                      isRecentLocal={localEventIds.has(evt.eventId)}
                      receipt={receiptsByEventId[evt.eventId] ?? null}
                      onImageClick={setLightboxUrl}
                    />
                  ))}
                  <div ref={feedEndRef} />
                </div>
              )}
            </div>

            {/* Subtle Processing Line When Busy */}
            {isBusy && (
              <div className="flex shrink-0 items-center gap-2 border-t border-[#A7F3D0] bg-[#ECFDF5] px-4 py-2 text-sm font-medium text-[#065F46]">
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                <span>
                  {uploadingImage || uploadingAudio
                    ? "Uploading media…"
                    : "Updating Management Board…"}
                </span>
              </div>
            )}

            {/* Sticky Bottom Composer */}
            <div className="shrink-0 border-t border-[#E2DFD7] bg-white px-3.5 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-4">
              {micNotice && (
                <div className="mb-2.5 flex items-start justify-between gap-2 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-sm text-[#92400E]">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" />
                    <span>{micNotice}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMicNotice(null)}
                    className="text-[#92400E] hover:text-[#78350F] cursor-pointer"
                    aria-label="Dismiss microphone notice"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              <AnimatePresence>
                {isRecording && (
                  <motion.div
                    key="recording-eq-bar"
                    initial={
                      prefersReducedMotion
                        ? { opacity: 0 }
                        : { opacity: 0, y: 6, scale: 0.98 }
                    }
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={
                      prefersReducedMotion
                        ? { opacity: 0 }
                        : { opacity: 0, y: 4, scale: 0.98 }
                    }
                    transition={{ duration: 0.2 }}
                    className="mb-2.5 flex items-center justify-between gap-3 rounded-xl border border-[#FECDD3] bg-[#FFF1F2] px-3.5 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5 text-sm font-bold text-[#BE123C]">
                      <span className="animate-rec-pulse h-3 w-3 shrink-0 rounded-full bg-[#BE123C]" />
                      <span className="truncate">Recording voice note…</span>
                    </div>

                    <div className="flex shrink-0 items-center gap-3">
                      <div
                        aria-hidden="true"
                        className="flex h-5 items-end gap-[3px]"
                      >
                        {RECORDING_EQ_PEAKS.map((peak, idx) => (
                          <motion.span
                            key={idx}
                            className="h-full w-[3px] origin-bottom rounded-full bg-[#BE123C]"
                            animate={
                              prefersReducedMotion
                                ? { scaleY: peak * 0.7 }
                                : {
                                    scaleY: [
                                      Math.max(0.22, peak * 0.3),
                                      peak,
                                      Math.max(0.25, peak * 0.4),
                                    ],
                                  }
                            }
                            transition={
                              prefersReducedMotion
                                ? { duration: 0.2 }
                                : {
                                    duration: 0.5 + idx * 0.055,
                                    repeat: Infinity,
                                    repeatType: "mirror",
                                    ease: "easeInOut",
                                    delay: idx * 0.06,
                                  }
                            }
                          />
                        ))}
                      </div>

                      <span className="font-mono text-sm font-bold text-[#BE123C] tabular-nums">
                        {formatTimer(recordingSec)}
                      </span>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {(imagePreviewLocalUrl || audioS3Key) && (
                <div className="mb-2.5 flex flex-wrap items-center gap-2">
                  {imagePreviewLocalUrl && (
                    <div className="inline-flex items-center gap-2.5 rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] py-1.5 pr-2.5 pl-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={imagePreviewLocalUrl}
                        alt="Attached defect preview"
                        className="h-9 w-9 rounded-lg object-cover"
                      />
                      <div className="min-w-0">
                        <p className="max-w-[140px] truncate text-sm font-semibold text-[#111827]">
                          {imageFilename || "Defect photo"}
                        </p>
                        <p className="text-sm text-[#047857]">
                          {uploadingImage ? "Uploading…" : "Ready"}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={clearImageAttachment}
                        className="rounded-lg p-1.5 text-[#4B5563] hover:bg-[#EFECE4] cursor-pointer"
                        aria-label="Remove attached photo"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  )}

                  {audioS3Key && (
                    <div className="inline-flex items-center gap-2 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-2">
                      <CheckCircle2 className="h-4 w-4 text-[#047857]" />
                      <span className="font-mono text-sm font-semibold text-[#065F46] tabular-nums">
                        Voice ({formatTimer(audioDurationSec)})
                      </span>
                      <button
                        type="button"
                        onClick={clearAudioAttachment}
                        className="rounded-lg p-1 text-[#065F46] hover:bg-white/60 cursor-pointer"
                        aria-label="Remove voice note"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={handleImageSelected}
              />

              <form onSubmit={handleSend} className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleToggleVoiceRecord}
                  disabled={submitting || uploadingAudio}
                  className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border transition-all cursor-pointer disabled:opacity-50 ${
                    isRecording
                      ? "border-[#BE123C] bg-[#BE123C] text-white shadow-sm"
                      : "border-[#E2DFD7] bg-[#F7F6F2] text-[#111827] hover:border-[#065F46]/40 hover:bg-[#ECFDF5]"
                  }`}
                  title={isRecording ? "Stop recording" : "Record voice note"}
                  aria-label={
                    isRecording ? "Stop recording" : "Record voice note"
                  }
                >
                  {isRecording ? (
                    <Square className="h-5 w-5 fill-current" />
                  ) : uploadingAudio ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <Mic className="h-5 w-5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={submitting || uploadingImage || isRecording}
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] text-[#111827] transition-colors hover:border-[#065F46]/40 hover:bg-[#ECFDF5] cursor-pointer disabled:opacity-50"
                  title="Snap or attach defect photo"
                  aria-label="Snap or attach defect photo"
                >
                  {uploadingImage ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <Camera className="h-5 w-5" />
                  )}
                </button>

                <input
                  type="text"
                  value={messageText}
                  onChange={(e) => setMessageText(e.target.value)}
                  disabled={submitting || isRecording}
                  placeholder="Urdu or English update..."
                  className="h-12 min-w-0 flex-1 rounded-xl border border-[#CFCBC0] bg-[#F7F6F2] px-3.5 text-base text-[#111827] placeholder:text-[#6B7280] focus:border-[#065F46] focus:bg-white focus:outline-none disabled:opacity-60"
                />

                <button
                  type="submit"
                  disabled={!canSend}
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#065F46] text-white shadow-xs transition-all hover:bg-[#047857] disabled:cursor-not-allowed disabled:bg-[#EFECE4] disabled:text-[#6B7280] cursor-pointer"
                  title="Send karigar update"
                  aria-label="Send karigar update"
                >
                  {submitting ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <Send className="h-5 w-5" />
                  )}
                </button>
              </form>
            </div>
          </div>
        )}

        {/* PANEL 2: QUICK SCENARIOS (3) + REAL PHONE QR */}
        {activeTab === "scenarios" && (
          <div className="kp-scroll min-h-0 flex-1 space-y-5 overflow-y-auto bg-[#F7F6F2] p-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:p-5">
            <div>
              <p className="text-base text-[#374151]">
                Tap any calibrated scenario to fire a live karigar report and
                watch the Management Board react.
              </p>
            </div>

            <div className="space-y-3.5">
              {DEMO_SCENARIOS.map((scenario) => {
                const display = SCENARIO_DISPLAY[scenario.id];
                const Icon = display?.icon ?? Play;
                const isRunningThis = runningScenarioId === scenario.id;
                return (
                  <button
                    key={scenario.id}
                    type="button"
                    disabled={isBusy || isRecording}
                    onClick={() => handleTriggerScenario(scenario)}
                    className="group flex w-full items-start gap-4 rounded-2xl border border-[#E2DFD7] bg-white p-5 text-left shadow-2xs transition-all hover:border-[#065F46]/45 hover:shadow-sm disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
                  >
                    <span
                      className={`mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
                        display?.iconTone ??
                        "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]"
                      }`}
                    >
                      {isRunningThis ? (
                        <Loader2 className="h-5 w-5 animate-spin" />
                      ) : (
                        <Icon className="h-5 w-5" />
                      )}
                    </span>

                    <div className="min-w-0 flex-1">
                      <p className="text-base font-semibold text-[#111827] group-hover:text-[#065F46]">
                        {display?.title ?? scenario.shortTitle}
                      </p>
                      <p className="mt-1 text-sm leading-relaxed text-[#374151]">
                        {display?.description ?? scenario.impactPreview}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Scannable QR Code Card */}
            <section className="rounded-2xl border border-[#E2DFD7] bg-white p-6 text-center shadow-2xs">
              <h2 className="text-base font-semibold text-[#111827]">
                Scan to open Karigar App on your real phone
              </h2>
              <p className="mt-1 text-sm text-[#4B5563]">
                Keep Management Panel open on desktop while testing live from
                mobile.
              </p>

              <div className="mt-4 inline-flex rounded-2xl border border-[#E2DFD7] bg-[#F7F6F2] p-4">
                <div className="rounded-xl bg-white p-3">
                  <QRCodeSVG
                    value={floorUrl}
                    size={160}
                    level="M"
                    bgColor="#FFFFFF"
                    fgColor="#111827"
                  />
                </div>
              </div>

              <div className="mt-4 flex flex-col items-center gap-2">
                <p className="max-w-full truncate font-mono text-sm text-[#4B5563]">
                  {floorUrl}
                </p>
                <button
                  type="button"
                  onClick={handleCopyFloorUrl}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] px-4 text-sm font-semibold text-[#111827] transition-colors hover:bg-[#EFECE4] cursor-pointer"
                >
                  {copiedUrl ? (
                    <>
                      <Check className="h-4 w-4 text-[#047857]" />
                      <span>Copied link</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4 text-[#4B5563]" />
                      <span>Copy link</span>
                    </>
                  )}
                </button>
              </div>
            </section>
          </div>
        )}

        {/* PANEL 3: SELFIE SHIFT ATTENDANCE (AWS REKOGNITION + GPS) */}
        {activeTab === "shift" && (
          <SelfieAttendanceCard
            workers={state?.workers ?? []}
            onStateUpdated={(snap) => applySnapshot(snap)}
            onToast={(title, description, tone) =>
              pushToast({ title, description, tone, durationMs: 4500 })
            }
          />
        )}
      </div>

      {/* Photo Lightbox Modal */}
      <ImageLightboxModal
        imageUrl={lightboxUrl}
        caption="Karigar defect photo"
        onClose={() => setLightboxUrl(null)}
      />
    </div>
  );
}
