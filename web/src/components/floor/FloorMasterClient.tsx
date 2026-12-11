"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertCircle,
  ArrowRight,
  Camera,
  CheckCircle2,
  Loader2,
  Mic,
  Send,
  Square,
  User,
  X,
} from "lucide-react";
import type { FloorEventRequest, ProductionStage } from "@/types/contracts";
import { useWorkshopSync } from "@/hooks/useWorkshopSync";
import {
  ApiError,
  requestUploadUrl,
  submitFloorEvent,
  uploadFileToPresignedUrl,
} from "@/lib/api";
import type { DemoScenarioTrigger } from "@/lib/demoScenarios";
import { FloorEventBubble } from "@/components/floor/FloorEventBubble";
import { QuickScenarioStrip } from "@/components/floor/QuickScenarioStrip";
import { ImageLightboxModal } from "@/components/shared/ImageLightboxModal";

const STATIONS: { id: ProductionStage; label: string }[] = [
  { id: "CUTTING", label: "Cutting" },
  { id: "STITCHING", label: "Stitching" },
  { id: "QC", label: "QC" },
  { id: "DISPATCH", label: "Dispatch" },
];

const PIPELINE_STEPS = [
  "Uploading media",
  "Parsing Roman Urdu & QC",
  "Calculating Ripple Impact",
  "Syncing Owner Twin",
] as const;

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
      // Ignore unsupported probe errors on restricted mobile WebViews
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

  const [showContextBanner, setShowContextBanner] = useState<boolean>(true);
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

  // Pipeline & submission
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [pipelineStepIndex, setPipelineStepIndex] = useState<number>(0);
  const [scenariosExpanded, setScenariosExpanded] = useState<boolean>(false);
  const [localEventIds, setLocalEventIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingSecRef = useRef<number>(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const feedEndRef = useRef<HTMLDivElement | null>(null);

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
    feedEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [floorEvents.length]);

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

  useEffect(() => {
    if (!submitting) return;
    const t1 = setTimeout(() => setPipelineStepIndex(2), 450);
    const t2 = setTimeout(() => setPipelineStepIndex(3), 1050);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [submitting]);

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
    setPipelineStepIndex(0);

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
        title: "Defect photo uploaded",
        description: "Attached to your floor update. Tap Send to analyze.",
        tone: "success",
        durationMs: 3000,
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
        "Voice recording requires HTTPS or localhost microphone support. Type Roman Urdu below or use Quick Demo Scenarios.",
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
          "Voice recording interrupted by browser. Try again or type Roman Urdu below.",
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
        setPipelineStepIndex(0);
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
            description: `${formatTimer(duration)} audio uploaded. Tap Send to submit.`,
            tone: "success",
            durationMs: 3200,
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
        "Microphone access denied or unavailable. Type Roman Urdu below or pick a Quick Demo Scenario.",
      );
    }
  };

  const executeFloorSubmission = async (
    req: FloorEventRequest,
    clearInputsAfter: boolean,
  ) => {
    setSubmitting(true);
    setPipelineStepIndex(1);

    try {
      const response = await submitFloorEvent(req);
      setPipelineStepIndex(3);

      setLocalEventIds((prev) => {
        const next = new Set(prev);
        next.add(response.parsedEvent.eventId);
        return next;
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

      if (clearInputsAfter) {
        setMessageText("");
        clearImageAttachment();
        clearAudioAttachment();
      }

      if (response.createdApprovals.length > 0) {
        pushToast({
          title: `Synced · ${response.createdApprovals.length} Owner HITL alert${
            response.createdApprovals.length > 1 ? "s" : ""
          } created`,
          description:
            response.rippleImpact?.summary ??
            "Owner Control Room has been alerted in real time.",
          tone: "warning",
          durationMs: 5500,
        });
      } else {
        pushToast({
          title: "Floor update synced to Owner Twin",
          description: response.parsedEvent.orderCode
            ? `${response.parsedEvent.orderCode} updated live.`
            : "Logged to Al-Faisal Production Twin.",
          tone: "success",
          durationMs: 3600,
        });
      }
    } catch (err) {
      const detail =
        err instanceof ApiError
          ? err.detail
          : "Could not submit floor event to backend.";
      pushToast({
        title: "Submission failed",
        description: detail,
        tone: "error",
      });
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
    setStation(scenario.station);
    setSubmittedBy(scenario.submittedBy);
    setScenariosExpanded(false);

    let uploadedSampleKey: string | null = scenario.request.imageS3Key ?? null;

    if (scenario.samplePhotoPath) {
      setUploadingImage(true);
      setPipelineStepIndex(0);
      try {
        const res = await fetch(scenario.samplePhotoPath);
        if (res.ok) {
          const blob = await res.blob();
          const contentType = blob.type || "image/png";
          const filename =
            scenario.samplePhotoPath.split("/").pop() || "oil_stain_polo.png";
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

    await executeFloorSubmission(
      {
        ...scenario.request,
        imageS3Key: uploadedSampleKey,
      },
      false,
    );
  };

  const canSend =
    !submitting &&
    !uploadingImage &&
    !uploadingAudio &&
    !isRecording &&
    (messageText.trim().length > 0 ||
      Boolean(audioS3Key) ||
      Boolean(imageS3Key));

  const activePipelineLabel =
    uploadingImage || uploadingAudio
      ? PIPELINE_STEPS[0]
      : submitting
        ? PIPELINE_STEPS[pipelineStepIndex]
        : null;

  return (
    <div className="flex min-h-[calc(100dvh-100px)] w-full flex-col items-center overflow-x-clip md:justify-center md:px-4 md:py-6">
      {/* Mobile full-bleed / Desktop crisp phone frame */}
      <div className="flex h-[calc(100dvh-100px)] w-full max-w-full flex-col overflow-hidden bg-white md:h-[min(820px,calc(100dvh-124px))] md:max-w-[500px] md:rounded-3xl md:border md:border-[#E2DFD7] md:shadow-xl md:shadow-[#111827]/8">
        {/* Friendly Dismissible Context Banner */}
        {showContextBanner && (
          <div className="shrink-0 border-b border-[#A7F3D0] bg-[#ECFDF5] px-4 py-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 text-sm leading-snug text-[#065F46]">
                <p className="font-bold">Floor Master Mode</p>
                <p className="mt-0.5 text-[#065F46]/90">
                  Speak in Urdu, snap a defect photo, or tap a test scenario
                  below — watch the Owner board update live.
                </p>
                <Link
                  href="/owner"
                  className="mt-1.5 inline-flex items-center gap-1 font-bold text-[#065F46] underline decoration-[#065F46]/40 underline-offset-4 hover:text-[#047857]"
                >
                  <span>View Owner Board</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
              <button
                type="button"
                onClick={() => setShowContextBanner(false)}
                aria-label="Dismiss floor tip"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#065F46] hover:bg-white/60 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* Clean Floor Header */}
        <div className="shrink-0 border-b border-[#E2DFD7] bg-white px-4 pt-3.5 pb-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h1 className="truncate text-lg font-bold tracking-tight text-[#111827]">
                Floor Master Intake
              </h1>
              <p className="text-sm text-[#4B5563]">
                Voice, photo, or Roman Urdu
              </p>
            </div>

            {/* Supervisor Selector */}
            <label className="relative flex shrink-0 items-center">
              <User className="pointer-events-none absolute left-3 h-4 w-4 text-[#065F46]" />
              <select
                aria-label="Select floor supervisor"
                value={submittedBy}
                onChange={(e) => setSubmittedBy(e.target.value)}
                className="min-h-11 max-w-[165px] truncate rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] pr-3 pl-9 text-sm font-semibold text-[#111827] focus:border-[#065F46] focus:bg-white focus:outline-none"
              >
                {supervisors.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Generous Station Picker Pills with Sliding Active Pill */}
          <div
            role="radiogroup"
            aria-label="Production station"
            className="mt-3 grid grid-cols-4 gap-1.5"
          >
            {STATIONS.map((st) => {
              const active = station === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setStation(st.id)}
                  className={`relative min-h-11 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                    active
                      ? "text-white"
                      : "border border-[#E2DFD7] bg-[#F7F6F2] text-[#374151] hover:bg-[#EFECE4] hover:text-[#111827]"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="floor-station-pill"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-xl bg-[#065F46] shadow-xs"
                    />
                  )}
                  <span className="relative z-10">{st.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* WhatsApp-Inspired Live Event Feed */}
        <div className="kp-scroll flex-1 overflow-y-auto bg-[#F7F6F2] px-4 py-4">
          {floorEvents.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center p-6 text-center">
              <p className="text-base font-bold text-[#111827]">
                No floor updates logged yet
              </p>
              <p className="mt-1.5 max-w-[280px] text-base leading-relaxed text-[#4B5563]">
                Record a Roman Urdu voice note, snap a defect photo, or tap a
                Quick Demo Scenario below.
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
              <div className="flex justify-center">
                <span className="rounded-full border border-[#E2DFD7] bg-white px-3.5 py-1 text-sm font-semibold text-[#4B5563]">
                  Today · Live Floor Feed ({floorEvents.length})
                </span>
              </div>
              {floorEvents.map((evt) => (
                <FloorEventBubble
                  key={evt.eventId}
                  event={evt}
                  isRecentLocal={localEventIds.has(evt.eventId)}
                  onImageClick={setLightboxUrl}
                />
              ))}
              <div ref={feedEndRef} />
            </div>
          )}
        </div>

        {/* Pipeline Progress Bar */}
        {activePipelineLabel && (
          <div className="shrink-0 border-t border-[#A7F3D0] bg-[#ECFDF5] px-4 py-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-[#065F46]">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{activePipelineLabel}…</span>
              </div>
              <div className="flex items-center gap-1.5">
                {PIPELINE_STEPS.map((step, idx) => (
                  <span
                    key={step}
                    className={`h-2 w-5 rounded-full transition-colors ${
                      idx <= pipelineStepIndex ? "bg-[#065F46]" : "bg-[#A7F3D0]"
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Collapsible Quick Demo Scenarios Strip */}
        <QuickScenarioStrip
          expanded={scenariosExpanded}
          onToggle={() => setScenariosExpanded((v) => !v)}
          disabled={
            submitting || uploadingImage || uploadingAudio || isRecording
          }
          onTriggerScenario={handleTriggerScenario}
        />

        {/* Sticky Bottom Multimodal Composer (48px+ Controls & 16px Input) */}
        <div className="shrink-0 border-t border-[#E2DFD7] bg-white px-3.5 pt-3 pb-[max(0.85rem,env(safe-area-inset-bottom))]">
          {micNotice && (
            <div className="mb-2.5 flex items-start justify-between gap-2 rounded-xl border border-[#FDE68A] bg-[#FEF3C7] px-3.5 py-2.5 text-sm text-[#92400E]">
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
                initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.98 }}
                transition={{ duration: 0.2 }}
                className="mb-2.5 flex items-center justify-between gap-3 rounded-xl border border-[#FECDD3] bg-[#FFF1F2] px-3.5 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-2.5 text-sm font-bold text-[#BE123C]">
                  <span className="animate-rec-pulse h-3 w-3 shrink-0 rounded-full bg-[#BE123C]" />
                  <span className="truncate">Recording Roman Urdu…</span>
                </div>

                <div className="flex shrink-0 items-center gap-3">
                  {/* Live bouncing equalizer bars while MediaRecorder is active */}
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

          {/* Composer Row: 48px+ Controls & 16px Input */}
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
              aria-label={isRecording ? "Stop recording" : "Record voice note"}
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

            {/* 16px text-base prevents iOS Safari auto-zoom */}
            <input
              type="text"
              value={messageText}
              onChange={(e) => setMessageText(e.target.value)}
              disabled={submitting || isRecording}
              placeholder="Urdu or English update…"
              className="h-12 min-w-0 flex-1 rounded-xl border border-[#CFCBC0] bg-[#F7F6F2] px-3.5 text-base text-[#111827] placeholder:text-[#6B7280] focus:border-[#065F46] focus:bg-white focus:outline-none disabled:opacity-60"
            />

            <button
              type="submit"
              disabled={!canSend}
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#065F46] text-white shadow-xs transition-all hover:bg-[#047857] disabled:cursor-not-allowed disabled:bg-[#EFECE4] disabled:text-[#6B7280] cursor-pointer"
              title="Send floor update"
              aria-label="Send floor update"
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

      {/* Photo Lightbox Modal */}
      <ImageLightboxModal
        imageUrl={lightboxUrl}
        caption="Floor defect photo inspection preview"
        onClose={() => setLightboxUrl(null)}
      />
    </div>
  );
}
