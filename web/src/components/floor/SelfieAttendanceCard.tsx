"use client";

import React, { useRef, useState } from "react";
import {
  Camera,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  ScanFace,
  UserCheck,
} from "lucide-react";
import type {
  AttendanceClockResponse,
  Worker,
  WorkshopStateSnapshot,
} from "@/types/contracts";
import {
  ApiError,
  clockAttendanceSelfie,
  requestUploadUrl,
  uploadFileToPresignedUrl,
} from "@/lib/api";
import { formatPkr } from "@/lib/format";

interface SelfieAttendanceCardProps {
  workers: Worker[];
  onStateUpdated: (snapshot: WorkshopStateSnapshot) => void;
  onToast: (title: string, description: string, tone: "success" | "error") => void;
}

export function SelfieAttendanceCard({
  workers,
  onStateUpdated,
  onToast,
}: SelfieAttendanceCardProps) {
  const selfieInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedWorkerId, setSelectedWorkerId] = useState<string>(
    workers[1]?.workerId ?? workers[0]?.workerId ?? "W-02",
  );
  const [simulate10hShift, setSimulate10hShift] = useState(true);
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lon: number } | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string>("Tap Verify GPS or take selfie");
  const [busy, setBusy] = useState(false);
  const [lastClock, setLastClock] = useState<AttendanceClockResponse | null>(null);

  const fetchBrowserGps = (): Promise<{ lat: number; lon: number } | null> => {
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
  };

  const handleSelfieSelected = async (file: File) => {
    setBusy(true);
    try {
      const coords = gpsCoords ?? (await fetchBrowserGps());
      const contentType = file.type || "image/jpeg";
      const presigned = await requestUploadUrl({
        filename: file.name || `selfie_${selectedWorkerId}_${Date.now()}.jpg`,
        contentType,
        mediaType: "image",
      });
      await uploadFileToPresignedUrl(presigned.uploadUrl, file, contentType);

      const selectedWorker = workers.find((w) => w.workerId === selectedWorkerId);
      const isClockOut = selectedWorker?.attendanceStatus === "CLOCKED_IN";

      const res = await clockAttendanceSelfie({
        imageS3Key: presigned.s3Key,
        action: "AUTO",
        latitude: coords?.lat ?? null,
        longitude: coords?.lon ?? null,
        workerIdHint: selectedWorkerId || null,
        simulatedShiftHours: isClockOut && simulate10hShift ? 10.0 : null,
      });

      setLastClock(res);
      onStateUpdated(res.updatedState);
      onToast(
        res.log.action === "CLOCK_IN"
          ? `${res.worker.name} Clocked In`
          : `${res.worker.name} Clocked Out`,
        res.log.notes,
        "success",
      );
    } catch (err) {
      onToast(
        "Selfie verification failed",
        err instanceof ApiError ? err.detail : "Could not verify selfie.",
        "error",
      );
    } finally {
      setBusy(false);
    }
  };

  const activeWorker = workers.find((w) => w.workerId === selectedWorkerId);
  const isClockedIn = activeWorker?.attendanceStatus === "CLOCKED_IN";

  return (
    <div className="kp-scroll flex-1 space-y-4 overflow-y-auto p-4">
      <div className="rounded-2xl border border-[#E2DFD7] bg-white p-5 shadow-2xs">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#065F46]">
          <ScanFace className="h-4 w-4" />
          <span>AWS Rekognition + Browser GPS</span>
        </div>
        <h2 className="mt-1 text-lg font-bold text-[#111827]">
          2-Second Selfie Shift Clock-In / Out
        </h2>
        <p className="mt-1 text-sm text-[#4B5563]">
          No fingerprint machine needed. Face matching verifies your identity, free browser
          GPS confirms you are on-site, and shift/overtime wages calculate automatically.
        </p>

        <div className="mt-4 space-y-3">
          <label className="block">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#4B5563]">
              Karigar (Auto-enrolls face on first selfie)
            </span>
            <select
              value={selectedWorkerId}
              onChange={(e) => setSelectedWorkerId(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] px-3 text-sm font-semibold text-[#111827]"
            >
              {workers.map((w) => (
                <option key={w.workerId} value={w.workerId}>
                  {w.name} ({w.workerId}) —{" "}
                  {w.attendanceStatus === "CLOCKED_IN" ? "CLOCKED IN" : "OFF SHIFT"}
                  {w.faceEnrolled ? " · Face Enrolled" : ""}
                </option>
              ))}
            </select>
          </label>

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

          <label className="flex items-center gap-2 text-xs text-[#4B5563] cursor-pointer">
            <input
              type="checkbox"
              checked={simulate10hShift}
              onChange={(e) => setSimulate10hShift(e.target.checked)}
              className="h-4 w-4 rounded accent-[#065F46]"
            />
            <span>Demo mode: simulate 10h shift (2h overtime) on Clock-Out</span>
          </label>

          <input
            ref={selfieInputRef}
            type="file"
            accept="image/*"
            capture="user"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleSelfieSelected(f);
              e.target.value = "";
            }}
          />

          <button
            type="button"
            disabled={busy}
            onClick={() => selfieInputRef.current?.click()}
            className={`flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-5 text-base font-bold text-white shadow-sm transition-colors disabled:opacity-60 cursor-pointer ${
              isClockedIn
                ? "bg-[#B45309] hover:bg-[#92400E]"
                : "bg-[#065F46] hover:bg-[#047857]"
            }`}
          >
            {busy ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Camera className="h-5 w-5" />
            )}
            <span>
              {busy
                ? "Verifying with AWS Rekognition…"
                : isClockedIn
                  ? `Take Selfie to Clock Out (${activeWorker?.name ?? "Karigar"})`
                  : `Take 2-Sec Selfie to Clock In (${activeWorker?.name ?? "Karigar"})`}
            </span>
          </button>
        </div>
      </div>

      {lastClock && (
        <div className="rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5] p-4 text-sm">
          <div className="flex items-center gap-2 font-bold text-[#065F46]">
            <CheckCircle2 className="h-5 w-5" />
            <span>
              {lastClock.worker.name} —{" "}
              {lastClock.log.action === "CLOCK_IN" ? "CLOCKED IN" : "CLOCKED OUT"}
            </span>
          </div>
          <p className="mt-1 text-[#111827]">{lastClock.log.notes}</p>
          <div className="mt-2.5 flex flex-wrap gap-2 text-xs font-mono">
            <span className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-[#065F46]">
              <UserCheck className="h-3.5 w-3.5" />
              Rekognition: {lastClock.log.faceConfidence.toFixed(1)}%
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
    </div>
  );
}
