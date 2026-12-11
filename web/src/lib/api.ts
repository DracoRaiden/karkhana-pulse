/**
 * Strictly typed REST client for Karkhana Pulse FastAPI backend.
 * Imports all domain and wire contracts from `@/types/contracts`.
 */

import type {
  ApprovalDecisionRequest,
  ApprovalDecisionResponse,
  AttendanceClockRequest,
  AttendanceClockResponse,
  AttendanceEnrollRequest,
  AttendanceEnrollResponse,
  BootstrapRequest,
  BootstrapResponse,
  CashAdvanceRequest,
  CashAdvanceResponse,
  DailyChatCommitRequest,
  DailyChatCommitResponse,
  DailyChatParseRequest,
  DailyChatParseResponse,
  FloorEventRequest,
  FloorEventResponse,
  SupplierBillRequest,
  SupplierBillResponse,
  UploadUrlRequest,
  UploadUrlResponse,
  WorkshopStateSnapshot,
} from "@/types/contracts";
import { getApiBaseUrl, resolveMediaUrl } from "@/lib/format";

export interface HealthResponse {
  status: string;
  storageMode: string;
  llmMode: string;
  sttMode: string;
  bedrockModelId: string;
  awsReady?: boolean;
  isSyntheticData: boolean;
}

export class ApiError extends Error {
  readonly status: number;
  readonly detail: string;
  readonly path: string;

  constructor(status: number, detail: string, path: string) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
    this.path = path;
  }
}

async function parseErrorDetail(res: Response): Promise<string> {
  try {
    const data: unknown = await res.json();
    if (data && typeof data === "object" && "detail" in data) {
      const detailVal = (data as { detail: unknown }).detail;
      if (typeof detailVal === "string" && detailVal.trim().length > 0) {
        return detailVal;
      }
      if (Array.isArray(detailVal) && detailVal.length > 0) {
        const first = detailVal[0];
        if (first && typeof first === "object" && "msg" in first) {
          return String((first as { msg: unknown }).msg);
        }
      }
    }
  } catch {
    // Non-JSON response body; fall back to HTTP status text.
  }
  return res.statusText || `Request failed with status ${res.status}`;
}

async function requestJson<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const url = `${getApiBaseUrl()}${path}`;
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: {
        Accept: "application/json",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...(init.headers ?? {}),
      },
      cache: "no-store",
    });
  } catch (err) {
    const message =
      err instanceof Error
        ? `Cannot reach Karkhana Pulse API (${err.message})`
        : "Cannot reach Karkhana Pulse API";
    throw new ApiError(0, message, path);
  }

  if (!res.ok) {
    const detail = await parseErrorDetail(res);
    throw new ApiError(res.status, detail, path);
  }

  return (await res.json()) as T;
}

export function getHealth(): Promise<HealthResponse> {
  return requestJson<HealthResponse>("/health", { method: "GET" });
}

export function getWorkshopState(): Promise<WorkshopStateSnapshot> {
  return requestJson<WorkshopStateSnapshot>("/api/state", { method: "GET" });
}

export function requestUploadUrl(
  req: UploadUrlRequest,
): Promise<UploadUrlResponse> {
  return requestJson<UploadUrlResponse>("/api/upload-url", {
    method: "POST",
    body: JSON.stringify(req),
  });
}

export async function uploadFileToPresignedUrl(
  uploadUrl: string,
  file: Blob,
  contentType: string,
): Promise<void> {
  const resolved = resolveMediaUrl(uploadUrl) ?? uploadUrl;
  let res: Response;
  try {
    res = await fetch(resolved, {
      method: "PUT",
      headers: {
        "Content-Type": contentType || "application/octet-stream",
      },
      body: file,
    });
  } catch (err) {
    const message =
      err instanceof Error
        ? `Media upload failed (${err.message})`
        : "Media upload failed";
    throw new ApiError(0, message, resolved);
  }

  if (!res.ok) {
    const detail = await parseErrorDetail(res);
    throw new ApiError(res.status, detail, resolved);
  }
}

export function submitFloorEvent(
  req: FloorEventRequest,
): Promise<FloorEventResponse> {
  return requestJson<FloorEventResponse>("/api/floor-event", {
    method: "POST",
    body: JSON.stringify(req),
  });
}

export function submitApprovalDecision(
  approvalId: string,
  req: ApprovalDecisionRequest,
): Promise<ApprovalDecisionResponse> {
  const encodedId = encodeURIComponent(approvalId);
  return requestJson<ApprovalDecisionResponse>(
    `/api/approvals/${encodedId}/decision`,
    {
      method: "POST",
      body: JSON.stringify(req),
    },
  );
}

export function bootstrapWorkshop(
  req: BootstrapRequest,
): Promise<BootstrapResponse> {
  return requestJson<BootstrapResponse>("/api/bootstrap", {
    method: "POST",
    body: JSON.stringify(req),
  });
}

export function resetDemoWorkshop(): Promise<WorkshopStateSnapshot> {
  return requestJson<WorkshopStateSnapshot>("/api/reset-demo", {
    method: "POST",
  });
}

export function submitSupplierBill(
  req: SupplierBillRequest,
): Promise<SupplierBillResponse> {
  return requestJson<SupplierBillResponse>("/api/supplier-bill", {
    method: "POST",
    body: JSON.stringify(req),
  });
}

export function enrollAttendanceFace(
  req: AttendanceEnrollRequest,
): Promise<AttendanceEnrollResponse> {
  return requestJson<AttendanceEnrollResponse>("/api/attendance/enroll", {
    method: "POST",
    body: JSON.stringify(req),
  });
}

export function clockAttendanceSelfie(
  req: AttendanceClockRequest,
): Promise<AttendanceClockResponse> {
  return requestJson<AttendanceClockResponse>("/api/attendance/clock", {
    method: "POST",
    body: JSON.stringify(req),
  });
}

export function submitCashAdvance(
  req: CashAdvanceRequest,
): Promise<CashAdvanceResponse> {
  return requestJson<CashAdvanceResponse>("/api/payroll/advance", {
    method: "POST",
    body: JSON.stringify(req),
  });
}

export function parseDailyChat(
  req: DailyChatParseRequest,
): Promise<DailyChatParseResponse> {
  return requestJson<DailyChatParseResponse>("/api/daily-chat/parse", {
    method: "POST",
    body: JSON.stringify(req),
  });
}

export function commitDailyChat(
  req: DailyChatCommitRequest,
): Promise<DailyChatCommitResponse> {
  return requestJson<DailyChatCommitResponse>("/api/daily-chat/commit", {
    method: "POST",
    body: JSON.stringify(req),
  });
}
