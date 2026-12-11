"use client";

import React, { useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  MessageCircle,
  Receipt,
  ScanFace,
  Send,
  TrendingUp,
  Wallet,
} from "lucide-react";
import type {
  AttendanceLog,
  CashAdvanceRecord,
  PriceCreepAlert,
  SupplierBillResponse,
  WorkshopStateSnapshot,
} from "@/types/contracts";
import {
  ApiError,
  requestUploadUrl,
  submitCashAdvance,
  submitSupplierBill,
  uploadFileToPresignedUrl,
} from "@/lib/api";
import { formatPkr, formatTimePkt } from "@/lib/format";
import {
  buildSupplierPriceAlertMessage,
  buildWhatsAppUrl,
} from "@/lib/whatsapp";

const SAMPLE_PRICE_CREEP_BILL = `Vendor: Faisalabad Looms Co. (Synthetic)
MAT-01 Cotton Pique Fabric — Navy: 30 meters @ Rs 730
MAT-05 Embroidery Thread Cones: 15 cones @ Rs 365`;

export function PriceCreepAlertsBanner({
  alerts,
}: {
  alerts: PriceCreepAlert[];
}) {
  if (!alerts.length) return null;
  const top = alerts[0];
  return (
    <div className="mb-5 rounded-2xl border border-[#FECDD3] bg-[#FFF1F2] p-4 shadow-2xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#BE123C] text-white">
            <TrendingUp className="h-4 w-4" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#BE123C]">
                Price-Creep Alert ({alerts.length})
              </span>
              <span className="rounded-full bg-[#BE123C] px-2 py-0.5 font-mono text-xs font-bold text-white">
                +{top.priceChangePct.toFixed(1)}%
              </span>
            </div>
            <p className="mt-1 text-base font-semibold text-[#111827]">
              {top.message}
            </p>
            {alerts.length > 1 && (
              <p className="mt-1 text-xs text-[#6B7280]">
                + {alerts.length - 1} more supplier rate alert(s) logged in Raw Materials &amp; Stock.
              </p>
            )}
          </div>
        </div>
        <a
          href={buildWhatsAppUrl(
            buildSupplierPriceAlertMessage({
              vendorName: top.vendorName,
              itemName: top.itemName,
              previousPricePkr: top.previousUnitPricePkr,
              newPricePkr: top.newUnitPricePkr,
              changePct: top.priceChangePct,
              unit: top.unit,
            }),
          )}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#25D366] px-3.5 py-2 text-xs font-bold text-white shadow-2xs hover:bg-[#1EB956]"
        >
          <MessageCircle className="h-3.5 w-3.5" />
          WhatsApp Vendor Pushback
        </a>
      </div>
    </div>
  );
}

interface SupplierBillScannerCardProps {
  alerts: PriceCreepAlert[];
  onStateUpdated: (snapshot: WorkshopStateSnapshot, summary: string) => void;
  onError: (title: string, detail: string) => void;
}

export function SupplierBillScannerCard({
  alerts,
  onStateUpdated,
  onError,
}: SupplierBillScannerCardProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [billText, setBillText] = useState("");
  const [busy, setBusy] = useState(false);
  const [lastResult, setLastResult] = useState<SupplierBillResponse | null>(null);

  const runBill = async (payload: { imageS3Key?: string; billText?: string }) => {
    setBusy(true);
    try {
      const res = await submitSupplierBill(payload);
      setLastResult(res);
      setBillText("");
      const alertSuffix =
        res.priceCreepAlerts.length > 0
          ? ` · ${res.priceCreepAlerts.length} Price-Creep Alert(s)!`
          : " · Rates within baseline.";
      onStateUpdated(
        res.updatedState,
        `Processed ${res.itemsProcessed.length} item(s) from ${res.vendorName}${alertSuffix}`,
      );
    } catch (err) {
      onError(
        "Supplier bill scan failed",
        err instanceof ApiError ? err.detail : "Could not process supplier bill.",
      );
    } finally {
      setBusy(false);
    }
  };

  const handlePhotoSelected = async (file: File) => {
    setBusy(true);
    try {
      const contentType = file.type || "image/jpeg";
      const presigned = await requestUploadUrl({
        filename: file.name || `supplier_bill_${Date.now()}.jpg`,
        contentType,
        mediaType: "image",
      });
      await uploadFileToPresignedUrl(presigned.uploadUrl, file, contentType);
      await runBill({ imageS3Key: presigned.s3Key });
    } catch (err) {
      setBusy(false);
      onError(
        "Bill upload failed",
        err instanceof ApiError ? err.detail : "Could not upload bill photo.",
      );
    }
  };

  return (
    <section className="rounded-2xl border border-[#E2DFD7] bg-white p-5 shadow-2xs sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#065F46]">
            <Receipt className="h-4 w-4" />
            <span>Supplier Bill OCR &amp; Price-Creep Radar</span>
          </div>
          <h3 className="mt-1 text-lg font-semibold text-[#111827]">
            Snap Supplier Bill to Auto-Restock &amp; Catch Silent Price Hikes
          </h3>
          <p className="mt-0.5 text-sm text-[#4B5563]">
            Upload a printed or handwritten supplier bill photo. Nova 2 Lite extracts items,
            updates stock counts, and alerts if unit prices jump &ge;5%.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handlePhotoSelected(f);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#065F46] px-4 text-sm font-semibold text-white hover:bg-[#047857] disabled:opacity-60 cursor-pointer"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Camera className="h-4 w-4" />
            )}
            <span>{busy ? "Scanning Bill…" : "Snap / Upload Bill"}</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => void runBill({ billText: SAMPLE_PRICE_CREEP_BILL })}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[#FDE68A] bg-[#FEF3C7] px-3.5 text-sm font-semibold text-[#92400E] hover:bg-[#FDE68A]/70 disabled:opacity-60 cursor-pointer"
          >
            <AlertTriangle className="h-4 w-4" />
            <span>Demo +12% Bill</span>
          </button>
        </div>
      </div>

      <form
        className="mt-4 flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          if (billText.trim()) void runBill({ billText: billText.trim() });
        }}
      >
        <input
          type="text"
          value={billText}
          onChange={(e) => setBillText(e.target.value)}
          placeholder="Or type bill line: e.g. MAT-01 Navy Pique: 30 meters @ Rs 730"
          className="h-11 flex-1 rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] px-3.5 text-sm text-[#111827] placeholder:text-[#6B7280] focus:border-[#065F46] focus:bg-white focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy || !billText.trim()}
          className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-[#E2DFD7] bg-white px-4 text-sm font-semibold text-[#111827] hover:bg-[#F7F6F2] disabled:opacity-50 cursor-pointer"
        >
          <Send className="h-4 w-4" />
          <span>Process Text</span>
        </button>
      </form>

      {lastResult && (
        <div className="mt-4 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-3.5 text-sm">
          <div className="flex items-center gap-2 font-semibold text-[#065F46]">
            <CheckCircle2 className="h-4 w-4" />
            <span>
              Restocked {lastResult.itemsProcessed.length} line(s) from {lastResult.vendorName}
            </span>
          </div>
          <ul className="mt-2 space-y-1 text-[#111827]">
            {lastResult.itemsProcessed.map((it, i) => (
              <li key={`${it.name}-${i}`} className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-bold text-[#065F46]">
                  {it.matchedSku ?? "NEW"}
                </span>
                <span>
                  +{it.qty} {it.unit} {it.name} @ {formatPkr(it.unitPricePkr)}
                </span>
                {it.priceCreepTriggered && (
                  <span className="rounded-full bg-[#BE123C] px-2 py-0.5 font-mono text-xs font-bold text-white">
                    +{it.priceChangePct.toFixed(1)}% CREEP
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {alerts.length > 0 && (
        <div className="mt-4 space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-[#BE123C]">
            Active Price-Creep Alerts
          </p>
          {alerts.slice(0, 4).map((a) => (
            <div
              key={a.alertId}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FECDD3] bg-[#FFF1F2] px-3.5 py-2.5 text-sm"
            >
              <span className="font-medium text-[#111827]">{a.message}</span>
              <span className="font-mono text-xs font-bold text-[#BE123C]">
                +{a.priceChangePct.toFixed(1)}%
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

interface CashAdvanceChatBarProps {
  advances: CashAdvanceRecord[];
  attendanceLogs: AttendanceLog[];
  onStateUpdated: (snapshot: WorkshopStateSnapshot, summary: string) => void;
  onError: (title: string, detail: string) => void;
}

export function CashAdvanceAndShiftPanel({
  advances,
  attendanceLogs,
  onStateUpdated,
  onError,
}: CashAdvanceChatBarProps) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  const handleSend = async (msg: string) => {
    const cleaned = msg.trim();
    if (!cleaned) return;
    setBusy(true);
    try {
      const res = await submitCashAdvance({ text: cleaned });
      setText("");
      onStateUpdated(
        res.updatedState,
        `Deducted ${formatPkr(res.advance.amountPkr)} cash advance for ${res.worker.name} (Net payable: ${formatPkr(res.netPayablePkr)})`,
      );
    } catch (err) {
      onError(
        "Cash advance failed",
        err instanceof ApiError ? err.detail : "Could not record cash advance.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* Chat for Cash Advances */}
      <section className="rounded-2xl border border-[#E2DFD7] bg-white p-5 shadow-2xs">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#065F46]">
          <Wallet className="h-4 w-4" />
          <span>Chat for Cash Advances</span>
        </div>
        <h3 className="mt-1 text-base font-semibold text-[#111827]">
          Deduct Mid-Week Cash Advances Instantly
        </h3>
        <p className="mt-0.5 text-sm text-[#4B5563]">
          Type in English or Roman Urdu — automatically deducted from the karigar&apos;s
          payroll &amp; WhatsApp Pay Slip.
        </p>

        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend(text);
          }}
        >
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder='e.g. "Gave Bilal 1,500 advance"'
            className="h-11 flex-1 rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] px-3.5 text-sm text-[#111827] placeholder:text-[#6B7280] focus:border-[#065F46] focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={busy || !text.trim()}
            className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-[#065F46] px-4 text-sm font-semibold text-white hover:bg-[#047857] disabled:opacity-50 cursor-pointer"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            <span>Deduct</span>
          </button>
        </form>

        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {[
            "Gave Bilal 1,500 advance",
            "Gave Master Tariq 2,000 advance",
          ].map((preset) => (
            <button
              key={preset}
              type="button"
              disabled={busy}
              onClick={() => void handleSend(preset)}
              className="rounded-lg border border-[#E2DFD7] bg-[#F7F6F2] px-2.5 py-1 text-xs font-medium text-[#374151] hover:bg-[#ECFDF5] hover:text-[#065F46] cursor-pointer"
            >
              {preset}
            </button>
          ))}
        </div>

        {advances.length > 0 && (
          <ul className="mt-3 space-y-1.5 border-t border-[#EFECE4] pt-3">
            {advances.slice(0, 4).map((adv) => (
              <li
                key={adv.advanceId}
                className="flex items-center justify-between gap-2 text-xs text-[#374151]"
              >
                <span className="truncate">
                  <strong className="text-[#111827]">{adv.workerName}</strong> — {adv.note}
                </span>
                <span className="shrink-0 font-mono font-bold text-[#BE123C]">
                  -{formatPkr(adv.amountPkr)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* AWS Rekognition Selfie Shift Logs */}
      <section className="rounded-2xl border border-[#E2DFD7] bg-white p-5 shadow-2xs">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#065F46]">
          <ScanFace className="h-4 w-4" />
          <span>AWS Rekognition Selfie Attendance</span>
        </div>
        <h3 className="mt-1 text-base font-semibold text-[#111827]">
          Verified On-Site Shifts &amp; Overtime
        </h3>
        <p className="mt-0.5 text-sm text-[#4B5563]">
          Workers clock in/out with a 2-second selfie + browser GPS on the Floor App.
        </p>

        {attendanceLogs.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-[#D6D3C9] bg-[#F7F6F2] p-4 text-center text-sm text-[#4B5563]">
            No selfie shifts logged yet. Open <strong>Floor App → Selfie Shift</strong> to test
            live AWS Rekognition clock-in.
          </div>
        ) : (
          <ul className="mt-3 space-y-2">
            {attendanceLogs.slice(0, 4).map((log) => (
              <li
                key={log.logId}
                className="rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="font-semibold text-[#111827]">
                    {log.workerName} ·{" "}
                    <span
                      className={
                        log.action === "CLOCK_IN" ? "text-[#047857]" : "text-[#B45309]"
                      }
                    >
                      {log.action === "CLOCK_IN" ? "CLOCKED IN" : "CLOCKED OUT"}
                    </span>
                  </span>
                  <span className="font-mono text-[#4B5563]">
                    {formatTimePkt(log.timestamp)} PKT
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-[#374151]">
                  <span className="inline-flex items-center gap-1 rounded bg-white px-1.5 py-0.5 font-mono">
                    <ScanFace className="h-3 w-3 text-[#065F46]" />
                    {log.faceConfidence.toFixed(1)}%
                  </span>
                  {log.gpsDistanceM !== null && (
                    <span className="inline-flex items-center gap-1 rounded bg-white px-1.5 py-0.5 font-mono">
                      <MapPin className="h-3 w-3 text-[#065F46]" />
                      {log.gpsVerified ? "On-Site" : "Off-Site"} ({Math.round(log.gpsDistanceM)}m)
                    </span>
                  )}
                  {log.shiftHours > 0 && (
                    <span className="inline-flex items-center gap-1 rounded bg-[#ECFDF5] px-1.5 py-0.5 font-mono font-semibold text-[#065F46]">
                      <Clock className="h-3 w-3" />
                      {log.shiftHours}h ({log.overtimeHours}h OT) · +{formatPkr(log.wageEarnedPkr)}
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
