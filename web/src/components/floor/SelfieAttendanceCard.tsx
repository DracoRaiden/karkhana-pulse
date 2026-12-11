"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  RefreshCw,
  ScanFace,
  UserCheck,
  UserPlus,
  Video,
  VideoOff,
  X,
} from "lucide-react";
import type {
  AttendanceClockResponse,
  AttendanceEnrollResponse,
  ProductionStage,
  Worker,
  WorkshopStateSnapshot,
} from "@/types/contracts";
import {
  ApiError,
  clockAttendanceSelfie,
  enrollAttendanceFace,
  requestUploadUrl,
  uploadFileToPresignedUrl,
} from "@/lib/api";
import { formatPkr } from "@/lib/format";

interface SelfieAttendanceCardProps {
  workers: Worker[];
  onStateUpdated: (snapshot: WorkshopStateSnapshot) => void;
  onToast: (title: string, description: string, tone: "success" | "error") => void;
}

interface CapturedFrame {
  blob: Blob;
  previewUrl: string;
}

const PHOTO_PROMPTS = [
  "Photo 1 of 3 — Look straight at the camera",
  "Photo 2 of 3 — Turn head slightly left",
  "Photo 3 of 3 — Turn head slightly right",
];

const STATIONS: ProductionStage[] = ["CUTTING", "STITCHING", "QC", "DISPATCH"];

export function SelfieAttendanceCard({
  workers,
  onStateUpdated,
  onToast,
}: SelfieAttendanceCardProps) {
  const [mode, setMode] = useState<"clock" | "enroll">("clock");

  // Live device camera state (shared viewfinder)
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [startingCamera, setStartingCamera] = useState(false);

  // Daily Check-In / Check-Out state
  const [clockAction, setClockAction] = useState<"AUTO" | "CLOCK_IN" | "CLOCK_OUT">("AUTO");
  const [simulate10hShift, setSimulate10hShift] = useState(true);
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lon: number } | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string>("Tap Lock GPS or start camera");
  const [clockBusy, setClockBusy] = useState(false);
  const [lastClock, setLastClock] = useState<AttendanceClockResponse | null>(null);

  // New Employee 3-Photo Enrollment state
  const [empName, setEmpName] = useState("");
  const [empRole, setEmpRole] = useState("Karigar");
  const [empStation, setEmpStation] = useState<ProductionStage>("STITCHING");
  const [empPieceRate, setEmpPieceRate] = useState("85");
  const [empOvertimeRate, setEmpOvertimeRate] = useState("400");
  const [capturedPhotos, setCapturedPhotos] = useState<CapturedFrame[]>([]);
  const [enrollBusy, setEnrollBusy] = useState(false);
  const [lastEnroll, setLastEnroll] = useState<AttendanceEnrollResponse | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setCameraError(
        "Device camera API is unavailable in this browser. Please open over HTTPS on a device with a camera.",
      );
      return;
    }
    setStartingCamera(true);
    try {
      stopCamera();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "user",
          width: { ideal: 720 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      // Attach stream after render commits video element
      requestAnimationFrame(() => {
        if (videoRef.current && streamRef.current) {
          videoRef.current.srcObject = streamRef.current;
          void videoRef.current.play().catch(() => {});
        }
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Camera permission denied or no camera found.";
      setCameraError(`Could not open device camera: ${msg}`);
      setCameraActive(false);
    } finally {
      setStartingCamera(false);
    }
  }, [stopCamera]);

  // Attach active stream if video element remounts on mode switch
  useEffect(() => {
    if (cameraActive && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      void videoRef.current.play().catch(() => {});
    }
  }, [cameraActive, mode]);

  // Clean up camera and preview object URLs on unmount
  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const fetchBrowserGps = useCallback((): Promise<{ lat: number; lon: number } | null> => {
    return new Promise((resolve) => {
      if (typeof navigator === "undefined" || !navigator.geolocation) {
        setGpsStatus("Browser GPS unavailable");
        resolve(null);
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const coords = {
            lat: Number(pos.coords.latitude.toFixed(6)),
            lon: Number(pos.coords.longitude.toFixed(6)),
          };
          setGpsCoords(coords);
          setGpsStatus(`GPS Locked (${coords.lat}, ${coords.lon})`);
          resolve(coords);
        },
        () => {
          setGpsStatus("GPS permission skipped (continuing with Rekognition)");
          resolve(gpsCoords);
        },
        { enableHighAccuracy: true, timeout: 6000, maximumAge: 60000 },
      );
    });
  }, [gpsCoords]);

  const captureVideoFrame = (): Promise<Blob> => {
    return new Promise((resolve, reject) => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.videoWidth === 0 || video.videoHeight === 0) {
        reject(new Error("Camera preview is not ready yet. Please wait a second and try again."));
        return;
      }
      const targetW = Math.min(720, video.videoWidth);
      const scale = targetW / video.videoWidth;
      const targetH = Math.round(video.videoHeight * scale);
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Could not initialize canvas for camera capture."));
        return;
      }
      ctx.drawImage(video, 0, 0, targetW, targetH);
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error("Failed to capture JPEG frame from camera."));
          } else {
            resolve(blob);
          }
        },
        "image/jpeg",
        0.9,
      );
    });
  };

  const uploadCameraBlob = async (blob: Blob, filename: string): Promise<string> => {
    const file = new File([blob], filename, { type: "image/jpeg" });
    const presigned = await requestUploadUrl({
      filename,
      contentType: "image/jpeg",
      mediaType: "image",
    });
    await uploadFileToPresignedUrl(presigned.uploadUrl, file, "image/jpeg");
    return presigned.s3Key;
  };

  // --- Daily Check-In / Check-Out (Live Comparison) ---
  const handleDailyCameraClock = async () => {
    if (!cameraActive) {
      await startCamera();
      return;
    }
    setClockBusy(true);
    try {
      const [coords, blob] = await Promise.all([
        gpsCoords ? Promise.resolve(gpsCoords) : fetchBrowserGps(),
        captureVideoFrame(),
      ]);
      const s3Key = await uploadCameraBlob(blob, `live_selfie_${Date.now()}.jpg`);

      const res = await clockAttendanceSelfie({
        imageS3Key: s3Key,
        action: clockAction,
        latitude: coords?.lat ?? null,
        longitude: coords?.lon ?? null,
        workerIdHint: null, // Strict live AWS Rekognition face comparison against all enrolled employees
        simulatedShiftHours: simulate10hShift ? 10.0 : null,
      });

      setLastClock(res);
      onStateUpdated(res.updatedState);
      onToast(
        res.log.action === "CLOCK_IN"
          ? `${res.worker.name} Checked In`
          : `${res.worker.name} Checked Out`,
        res.log.notes,
        "success",
      );
    } catch (err) {
      onToast(
        "Live face comparison failed",
        err instanceof ApiError
          ? err.detail
          : err instanceof Error
            ? err.message
            : "Could not verify live selfie.",
        "error",
      );
    } finally {
      setClockBusy(false);
    }
  };

  // --- New Employee 3-Photo Registration ---
  const handleSnapEnrollmentPhoto = async () => {
    if (!cameraActive) {
      await startCamera();
      return;
    }
    if (capturedPhotos.length >= 3) return;
    try {
      const blob = await captureVideoFrame();
      const previewUrl = URL.createObjectURL(blob);
      setCapturedPhotos((prev) => [...prev, { blob, previewUrl }]);
    } catch (err) {
      onToast(
        "Camera capture failed",
        err instanceof Error ? err.message : "Could not snap photo.",
        "error",
      );
    }
  };

  const removeEnrollmentPhoto = (idx: number) => {
    setCapturedPhotos((prev) => {
      const target = prev[idx];
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((_, i) => i !== idx);
    });
  };

  const handleRegisterEmployee = async () => {
    const cleanName = empName.trim();
    if (!cleanName) {
      onToast("Name required", "Enter the new employee's full name first.", "error");
      return;
    }
    if (capturedPhotos.length < 3) {
      onToast(
        "3 photos required",
        `Capture ${3 - capturedPhotos.length} more live camera photo(s) before saving.`,
        "error",
      );
      return;
    }
    setEnrollBusy(true);
    try {
      const slug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 20) || "emp";
      const s3Keys: string[] = [];
      for (let i = 0; i < capturedPhotos.length; i += 1) {
        const key = await uploadCameraBlob(
          capturedPhotos[i].blob,
          `enroll_${slug}_p${i + 1}_${Date.now()}.jpg`,
        );
        s3Keys.push(key);
      }

      const res = await enrollAttendanceFace({
        name: cleanName,
        role: empRole.trim() || "Karigar",
        station: empStation,
        pieceRatePkr: Math.max(0, Number.parseInt(empPieceRate, 10) || 85),
        overtimeHourlyPkr: Math.max(0, Number.parseInt(empOvertimeRate, 10) || 400),
        imageS3Keys: s3Keys,
      });

      setLastEnroll(res);
      onStateUpdated(res.updatedState);
      for (const frame of capturedPhotos) {
        URL.revokeObjectURL(frame.previewUrl);
      }
      setCapturedPhotos([]);
      setEmpName("");
      onToast(
        `${res.worker.name} (${res.worker.workerId}) Enrolled`,
        `${res.photosIndexed} photos permanently saved & indexed in AWS Rekognition.`,
        "success",
      );
    } catch (err) {
      onToast(
        "Employee enrollment failed",
        err instanceof ApiError
          ? err.detail
          : err instanceof Error
            ? err.message
            : "Could not enroll employee.",
        "error",
      );
    } finally {
      setEnrollBusy(false);
    }
  };

  const enrolledWorkers = workers.filter((w) => w.faceEnrolled);

  return (
    <div className="kp-scroll flex-1 space-y-4 overflow-y-auto p-4">
      {/* Hidden canvas used to snap JPEG frames directly from the live camera */}
      <canvas ref={canvasRef} className="hidden" />

      {/* Two Separate Primary Action Buttons */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => {
            setMode("clock");
            if (!cameraActive) void startCamera();
          }}
          className={`flex items-center justify-center gap-2 rounded-2xl border px-4 py-3.5 text-sm font-bold transition-all cursor-pointer ${
            mode === "clock"
              ? "border-[#065F46] bg-[#065F46] text-white shadow-sm"
              : "border-[#E2DFD7] bg-white text-[#111827] hover:border-[#065F46]"
          }`}
        >
          <ScanFace className="h-5 w-5" />
          <span>Daily Check-In / Check-Out</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setMode("enroll");
            if (!cameraActive) void startCamera();
          }}
          className={`flex items-center justify-center gap-2 rounded-2xl border px-4 py-3.5 text-sm font-bold transition-all cursor-pointer ${
            mode === "enroll"
              ? "border-[#1D4ED8] bg-[#1D4ED8] text-white shadow-sm"
              : "border-[#E2DFD7] bg-white text-[#111827] hover:border-[#1D4ED8]"
          }`}
        >
          <UserPlus className="h-5 w-5" />
          <span>Log New Employee (3 Photos)</span>
        </button>
      </div>

      {/* Live Device Camera Viewfinder (No File Uploads) */}
      <div className="rounded-2xl border border-[#E2DFD7] bg-white p-4 shadow-2xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#065F46]">
            <Camera className="h-4 w-4" />
            <span>
              {mode === "clock"
                ? "Live Camera — Rekognition Face Comparison"
                : "Live Camera — 3-Photo Permanent Enrollment"}
            </span>
          </div>
          {cameraActive ? (
            <button
              type="button"
              onClick={stopCamera}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E2DFD7] bg-[#F7F6F2] px-2.5 py-1 text-xs font-semibold text-[#374151] hover:bg-[#ECEAE3] cursor-pointer"
            >
              <VideoOff className="h-3.5 w-3.5" />
              Stop Camera
            </button>
          ) : (
            <button
              type="button"
              disabled={startingCamera}
              onClick={() => void startCamera()}
              className="inline-flex items-center gap-1 rounded-lg bg-[#065F46] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#047857] cursor-pointer disabled:opacity-60"
            >
              {startingCamera ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Video className="h-3.5 w-3.5" />
              )}
              Start Camera
            </button>
          )}
        </div>

        <div className="relative mt-3 overflow-hidden rounded-2xl bg-[#111827] aspect-[4/3] max-h-72 w-full flex items-center justify-center">
          {cameraActive ? (
            <>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="h-full w-full object-cover -scale-x-100"
              />
              {/* Subtle face alignment guide */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-44 w-36 rounded-full border-2 border-dashed border-white/75 shadow-[0_0_0_9999px_rgba(0,0,0,0.22)]" />
              </div>
              <div className="pointer-events-none absolute bottom-2.5 left-1/2 -translate-x-1/2 rounded-full bg-black/65 px-3 py-1 text-[11px] font-semibold text-white whitespace-nowrap">
                {mode === "clock"
                  ? "Center face in oval for live Rekognition match"
                  : capturedPhotos.length < 3
                    ? PHOTO_PROMPTS[capturedPhotos.length]
                    : "All 3 photos captured — ready to save!"}
              </div>
            </>
          ) : (
            <div className="flex flex-col items-center justify-center p-6 text-center text-white/80">
              <Camera className="h-10 w-10 text-white/60" />
              <p className="mt-2 text-sm font-semibold text-white">
                Device Camera Ready
              </p>
              <p className="mt-1 max-w-xs text-xs text-white/70">
                Uses your phone or laptop camera directly — no photo uploads allowed.
              </p>
              <button
                type="button"
                disabled={startingCamera}
                onClick={() => void startCamera()}
                className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-[#065F46] px-4 py-2 text-xs font-bold text-white hover:bg-[#047857] cursor-pointer"
              >
                {startingCamera ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Video className="h-4 w-4" />
                )}
                Open Device Camera
              </button>
            </div>
          )}
        </div>

        {cameraError && (
          <div className="mt-2.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
            {cameraError}
          </div>
        )}

        {/* MODE 1: DAILY CHECK-IN / CHECK-OUT */}
        {mode === "clock" && (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] px-3.5 py-2.5 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-[#374151]">
                <MapPin className="h-3.5 w-3.5 text-[#065F46]" />
                {gpsStatus}
              </span>
              <button
                type="button"
                onClick={() => void fetchBrowserGps()}
                className="rounded-lg bg-white px-2.5 py-1 font-semibold text-[#065F46] shadow-2xs hover:bg-[#ECFDF5] cursor-pointer"
              >
                Lock GPS
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] p-0.5 text-xs font-semibold">
                {(["AUTO", "CLOCK_IN", "CLOCK_OUT"] as const).map((act) => (
                  <button
                    key={act}
                    type="button"
                    onClick={() => setClockAction(act)}
                    className={`rounded-lg px-2.5 py-1.5 transition-colors cursor-pointer ${
                      clockAction === act
                        ? "bg-white text-[#065F46] shadow-2xs"
                        : "text-[#4B5563] hover:text-[#111827]"
                    }`}
                  >
                    {act === "AUTO" ? "Auto Detect" : act === "CLOCK_IN" ? "Check In" : "Check Out"}
                  </button>
                ))}
              </div>

              <label className="flex items-center gap-1.5 text-xs text-[#4B5563] cursor-pointer">
                <input
                  type="checkbox"
                  checked={simulate10hShift}
                  onChange={(e) => setSimulate10hShift(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-[#065F46]"
                />
                <span>Demo 10h shift on Check-Out</span>
              </label>
            </div>

            <button
              type="button"
              disabled={clockBusy}
              onClick={() => void handleDailyCameraClock()}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#065F46] px-5 text-base font-bold text-white shadow-sm transition-colors hover:bg-[#047857] disabled:opacity-60 cursor-pointer"
            >
              {clockBusy ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <ScanFace className="h-5 w-5" />
              )}
              <span>
                {clockBusy
                  ? "Comparing Live Selfie in AWS Rekognition…"
                  : cameraActive
                    ? "Capture Live Selfie — Check In / Out"
                    : "Open Camera for Daily Check-In / Out"}
              </span>
            </button>
            <p className="text-center text-[11px] text-[#6B7280]">
              AWS Rekognition automatically identifies the employee by comparing this live camera
              frame against their 3 permanently enrolled photos.
            </p>
          </div>
        )}

        {/* MODE 2: REGISTER NEW EMPLOYEE WITH 3 CAMERA PHOTOS */}
        {mode === "enroll" && (
          <div className="mt-4 space-y-3.5">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <label className="block">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#4B5563]">
                  Employee Full Name *
                </span>
                <input
                  type="text"
                  value={empName}
                  onChange={(e) => setEmpName(e.target.value)}
                  placeholder="e.g., Usman Tariq"
                  className="mt-1 h-10 w-full rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] px-3 text-sm font-medium text-[#111827]"
                />
              </label>

              <label className="block">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#4B5563]">
                  Role / Trade
                </span>
                <input
                  type="text"
                  value={empRole}
                  onChange={(e) => setEmpRole(e.target.value)}
                  placeholder="e.g., Senior Tailor"
                  className="mt-1 h-10 w-full rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] px-3 text-sm font-medium text-[#111827]"
                />
              </label>

              <label className="block">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#4B5563]">
                  Station
                </span>
                <select
                  value={empStation}
                  onChange={(e) => setEmpStation(e.target.value as ProductionStage)}
                  className="mt-1 h-10 w-full rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] px-3 text-sm font-semibold text-[#111827]"
                >
                  {STATIONS.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#4B5563]">
                    Piece (PKR)
                  </span>
                  <input
                    type="number"
                    min={0}
                    value={empPieceRate}
                    onChange={(e) => setEmpPieceRate(e.target.value)}
                    className="mt-1 h-10 w-full rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] px-2.5 text-sm font-mono text-[#111827]"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#4B5563]">
                    OT/hr (PKR)
                  </span>
                  <input
                    type="number"
                    min={0}
                    value={empOvertimeRate}
                    onChange={(e) => setEmpOvertimeRate(e.target.value)}
                    className="mt-1 h-10 w-full rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] px-2.5 text-sm font-mono text-[#111827]"
                  />
                </label>
              </div>
            </div>

            {/* 3-Photo Capture Strip */}
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#374151]">
                  Reference Camera Photos ({capturedPhotos.length} / 3)
                </span>
                {capturedPhotos.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      for (const f of capturedPhotos) URL.revokeObjectURL(f.previewUrl);
                      setCapturedPhotos([]);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#6B7280] hover:text-[#111827] cursor-pointer"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Reset Photos
                  </button>
                )}
              </div>

              <div className="mt-2 grid grid-cols-3 gap-2.5">
                {[0, 1, 2].map((slot) => {
                  const frame = capturedPhotos[slot];
                  return (
                    <div
                      key={slot}
                      className="relative aspect-square overflow-hidden rounded-xl border border-dashed border-[#CBD5E1] bg-[#F7F6F2] flex flex-col items-center justify-center text-center"
                    >
                      {frame ? (
                        <>
                          <img
                            src={frame.previewUrl}
                            alt={`Employee capture ${slot + 1}`}
                            className="h-full w-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => removeEnrollmentPhoto(slot)}
                            className="absolute right-1 top-1 rounded-full bg-black/70 p-1 text-white hover:bg-black cursor-pointer"
                            title="Retake photo"
                          >
                            <X className="h-3 w-3" />
                          </button>
                          <span className="absolute bottom-1 left-1 rounded bg-[#065F46]/90 px-1.5 py-0.5 text-[10px] font-bold text-white">
                            #{slot + 1} OK
                          </span>
                        </>
                      ) : (
                        <div className="px-2 text-[11px] text-[#6B7280]">
                          <Camera className="mx-auto h-4 w-4 text-[#94A3B8]" />
                          <span className="mt-1 block font-semibold">Photo {slot + 1}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                disabled={enrollBusy || capturedPhotos.length >= 3}
                onClick={() => void handleSnapEnrollmentPhoto()}
                className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#1D4ED8] bg-[#EFF6FF] px-4 text-sm font-bold text-[#1D4ED8] hover:bg-[#DBEAFE] disabled:opacity-50 cursor-pointer"
              >
                <Camera className="h-4 w-4" />
                <span>
                  {capturedPhotos.length >= 3
                    ? "3 / 3 Photos Captured"
                    : cameraActive
                      ? `Snap Photo ${capturedPhotos.length + 1} of 3`
                      : "Open Camera to Snap"}
                </span>
              </button>

              <button
                type="button"
                disabled={enrollBusy || capturedPhotos.length < 3 || !empName.trim()}
                onClick={() => void handleRegisterEmployee()}
                className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#1D4ED8] px-4 text-sm font-bold text-white shadow-sm hover:bg-[#1E40AF] disabled:opacity-50 cursor-pointer"
              >
                {enrollBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <UserPlus className="h-4 w-4" />
                )}
                <span>
                  {enrollBusy ? "Saving & Indexing 3 Faces…" : "Save Employee Permanently"}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Confirmation Banner: New Employee Permanently Enrolled */}
      {lastEnroll && (
        <div className="rounded-2xl border border-[#BFDBFE] bg-[#EFF6FF] p-4 text-sm">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-[#1E3A8A]">
              <CheckCircle2 className="h-5 w-5 text-[#1D4ED8]" />
              <span>
                {lastEnroll.worker.name} ({lastEnroll.worker.workerId}) Saved Permanently
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMode("clock")}
              className="rounded-lg bg-[#065F46] px-2.5 py-1 text-xs font-bold text-white hover:bg-[#047857] cursor-pointer"
            >
              Daily Check-In →
            </button>
          </div>
          <p className="mt-1 text-xs text-[#1E40AF]">
            {lastEnroll.photosIndexed} live camera photos indexed in AWS Rekognition (
            <span className="font-mono">{lastEnroll.rekognitionCollection}</span>) & metadata
            permanently archived in S3 + DynamoDB.
          </p>
        </div>
      )}

      {/* Confirmation Banner: Daily Check-In / Check-Out Result */}
      {lastClock && (
        <div className="rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5] p-4 text-sm">
          <div className="flex items-center gap-2 font-bold text-[#065F46]">
            <CheckCircle2 className="h-5 w-5" />
            <span>
              {lastClock.worker.name} ({lastClock.worker.workerId}) —{" "}
              {lastClock.log.action === "CLOCK_IN" ? "CHECKED IN" : "CHECKED OUT"}
            </span>
          </div>
          <p className="mt-1 text-[#111827]">{lastClock.log.notes}</p>
          <div className="mt-2.5 flex flex-wrap gap-2 text-xs font-mono">
            <span className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-[#065F46]">
              <UserCheck className="h-3.5 w-3.5" />
              Rekognition Match: {lastClock.log.faceConfidence.toFixed(1)}%
            </span>
            {lastClock.log.shiftHours > 0 && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-[#065F46]">
                <Clock className="h-3.5 w-3.5" />
                +{formatPkr(lastClock.log.wageEarnedPkr)} accrued
              </span>
            )}
          </div>
        </div>
      )}

      {/* Enrolled Employees Status Roster */}
      <div className="rounded-2xl border border-[#E2DFD7] bg-white p-4">
        <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[#4B5563]">
          <span>Enrolled Employees ({enrolledWorkers.length})</span>
          <span className="font-mono text-[11px] text-[#065F46]">Rekognition Active</span>
        </div>
        {enrolledWorkers.length === 0 ? (
          <p className="mt-2 text-xs text-[#6B7280]">
            No employees enrolled with 3 camera photos yet. Tap{" "}
            <strong>Log New Employee (3 Photos)</strong> above to register your first employee.
          </p>
        ) : (
          <div className="mt-2.5 divide-y divide-[#F1EFE9]">
            {enrolledWorkers.map((w) => (
              <div
                key={w.workerId}
                className="flex items-center justify-between gap-2 py-2 text-xs"
              >
                <div>
                  <span className="font-bold text-[#111827]">{w.name}</span>{" "}
                  <span className="font-mono text-[#6B7280]">({w.workerId})</span>
                  <span className="ml-1.5 text-[#4B5563]">
                    · {w.role} · {w.station}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="rounded-md bg-[#F3F4F6] px-2 py-0.5 font-mono text-[10px] text-[#374151]">
                    {(w.faceIds?.length || (w.faceEnrolled ? 1 : 0))} photo
                    {(w.faceIds?.length || 1) === 1 ? "" : "s"}
                  </span>
                  <span
                    className={`rounded-md px-2 py-0.5 font-bold text-[10px] ${
                      w.attendanceStatus === "CLOCKED_IN"
                        ? "bg-[#DCFCE7] text-[#065F46]"
                        : "bg-[#F3F4F6] text-[#4B5563]"
                    }`}
                  >
                    {w.attendanceStatus === "CLOCKED_IN" ? "ON SHIFT" : "OFF SHIFT"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
