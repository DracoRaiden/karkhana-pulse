"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowUpRight,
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

export function FloorMasterClient() {
  const { state, applySnapshot, pushToast } = useWorkshopSync();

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

  // Auto-scroll to bottom when new events appear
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

  // Clean up object URLs, recorder & microphone tracks on unmount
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
          // Ignore recorder teardown errors on unmount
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

  // Advance pipeline step indicator smoothly during submission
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
          "Voice recording interrupted by browser. Please try again or type Roman Urdu below.",
        );
      };

      recorder.onstop = async () => {
        // Immediately release microphone hardware so the OS red mic indicator turns off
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
          await uploadFileToPresignedUrl(presigned.uploadUrl, blob, contentType);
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
          await uploadFileToPresignedUrl(presigned.uploadUrl, blob, contentType);
          uploadedSampleKey = presigned.s3Key;
        }
      } catch {
        // Fail gracefully to text-only if sample photo fetch/upload is unavailable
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
    <div className="flex min-h-[calc(100dvh-104px)] w-full flex-col items-center overflow-x-hidden md:justify-center md:px-4 md:py-6 lg:min-h-[calc(100dvh-61px)]">
      {/* Mobile full-bleed / Desktop sleek phone-panel frame */}
      <div className="flex h-[calc(100dvh-104px)] w-full max-w-full flex-col overflow-hidden bg-white md:h-[min(780px,calc(100dvh-108px))] md:max-w-[460px] md:rounded-3xl md:border md:border-slate-200 md:shadow-lg md:shadow-slate-900/5">
        {/* Compact Floor Header */}
        <div className="shrink-0 border-b border-slate-200 bg-white px-3.5 pt-3 pb-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                <h1 className="truncate text-sm font-bold tracking-tight text-slate-900">
                  Floor Master Intake
                </h1>
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Voice, photo, or Roman Urdu updates
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {/* Supervisor Selector */}
              <label className="relative flex items-center">
                <User className="pointer-events-none absolute left-2 h-3 w-3 text-slate-400" />
                <select
                  aria-label="Select floor supervisor"
                  value={submittedBy}
                  onChange={(e) => setSubmittedBy(e.target.value)}
                  className="h-8 max-w-[122px] truncate rounded-lg border border-slate-200 bg-slate-50 pr-2 pl-6 text-xs font-semibold text-slate-800 focus:border-slate-400 focus:bg-white focus:outline-none sm:max-w-none"
                >
                  {supervisors.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>

              <Link
                href="/owner"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
                title="Switch to Owner Control Room"
              >
                <span>Owner</span>
                <ArrowUpRight className="h-3 w-3" />
              </Link>
            </div>
          </div>

          {/* Station Picker Pills */}
          <div
            role="radiogroup"
            aria-label="Production station"
            className="mt-2.5 grid grid-cols-4 gap-1.5"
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
                  className={`h-8 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    active
                      ? "bg-slate-900 text-white shadow-xs"
                      : "border border-slate-200 bg-slate-50/70 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  {st.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* WhatsApp-Style Live Event Feed */}
        <div className="kp-scroll flex-1 overflow-y-auto bg-slate-100/75 px-3.5 py-4">
          {floorEvents.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <p className="text-xs font-semibold text-slate-600">
                No floor updates logged yet
              </p>
              <p className="mt-1 max-w-[240px] text-[11px] text-slate-500">
                Record a Roman Urdu voice note, snap a defect photo, or tap a
                Quick Demo Scenario below.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex justify-center">
                <span className="rounded-full border border-slate-200/80 bg-white/90 px-2.5 py-0.5 text-[10px] font-medium text-slate-500">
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

        {/* Interactive Pipeline Progress Pill */}
        {activePipelineLabel && (
          <div className="shrink-0 border-t border-indigo-100 bg-indigo-50/90 px-3.5 py-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-indigo-900">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" />
                <span>{activePipelineLabel}…</span>
              </div>
              <div className="flex items-center gap-1">
                {PIPELINE_STEPS.map((step, idx) => (
                  <span
                    key={step}
                    className={`h-1.5 w-4 rounded-full transition-colors ${
                      idx <= pipelineStepIndex
                        ? "bg-indigo-600"
                        : "bg-indigo-200"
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
          disabled={submitting || uploadingImage || uploadingAudio || isRecording}
          onTriggerScenario={handleTriggerScenario}
        />

        {/* Sticky Bottom Multimodal Composer */}
        <div className="shrink-0 border-t border-slate-200 bg-white px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {/* Graceful microphone fallback notice */}
          {micNotice && (
            <div className="mb-2 flex items-start justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
              <div className="flex items-start gap-1.5">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                <span>{micNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setMicNotice(null)}
                className="text-amber-600 hover:text-amber-900 cursor-pointer"
                aria-label="Dismiss microphone notice"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Active recording bar */}
          {isRecording && (
            <div className="mb-2 flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-3 py-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-rose-700">
                <span className="animate-rec-pulse h-2.5 w-2.5 rounded-full bg-rose-600" />
                <span>Recording Roman Urdu voice note…</span>
              </div>
              <span className="font-mono text-xs font-bold text-rose-700 tabular-nums">
                {formatTimer(recordingSec)}
              </span>
            </div>
          )}

          {/* Uploaded attachment chips (photo & audio) */}
          {(imagePreviewLocalUrl || audioS3Key) && (
            <div className="mb-2 flex flex-wrap items-center gap-2">
              {imagePreviewLocalUrl && (
                <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 py-1 pr-2 pl-1.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={imagePreviewLocalUrl}
                    alt="Attached defect preview"
                    className="h-8 w-8 rounded-lg object-cover"
                  />
                  <div className="min-w-0">
                    <p className="max-w-[130px] truncate text-[11px] font-semibold text-slate-800">
                      {imageFilename || "Defect photo"}
                    </p>
                    <p className="text-[10px] text-emerald-700">
                      {uploadingImage ? "Uploading…" : "Ready to send"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={clearImageAttachment}
                    className="rounded-md p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700 cursor-pointer"
                    aria-label="Remove attached photo"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {audioS3Key && (
                <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  <span className="font-mono text-[11px] font-semibold text-emerald-900 tabular-nums">
                    Voice note ({formatTimer(audioDurationSec)})
                  </span>
                  <button
                    type="button"
                    onClick={clearAudioAttachment}
                    className="rounded-md p-0.5 text-emerald-600 hover:bg-emerald-100 hover:text-emerald-900 cursor-pointer"
                    aria-label="Remove voice note"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Hidden Camera / Image Picker */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={handleImageSelected}
          />

          {/* Composer Row */}
          <form onSubmit={handleSend} className="flex items-center gap-1.5">
            {/* Voice Note Button */}
            <button
              type="button"
              onClick={handleToggleVoiceRecord}
              disabled={submitting || uploadingAudio}
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-all cursor-pointer disabled:opacity-50 ${
                isRecording
                  ? "border-rose-500 bg-rose-600 text-white shadow-sm"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-slate-100"
              }`}
              title={isRecording ? "Stop recording" : "Record voice note"}
              aria-label={isRecording ? "Stop recording" : "Record voice note"}
            >
              {isRecording ? (
                <Square className="h-4 w-4 fill-current" />
              ) : uploadingAudio ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Mic className="h-5 w-5" />
              )}
            </button>

            {/* Camera / Defect Photo Button */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={submitting || uploadingImage || isRecording}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
              title="Snap or attach defect photo"
              aria-label="Snap or attach defect photo"
            >
              {uploadingImage ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Camera className="h-5 w-5" />
              )}
            </button>

            {/* Roman Urdu / English Text Input */}
            <input
              type="text"
              value={messageText}
              onChange={(e) => setMessageText(e.target.value)}
              disabled={submitting || isRecording}
              placeholder="Roman Urdu or English update…"
              className="h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none disabled:opacity-60"
            />

            {/* Send Button */}
            <button
              type="submit"
              disabled={!canSend}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white shadow-xs transition-all hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 cursor-pointer"
              title="Send floor update"
              aria-label="Send floor update"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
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
