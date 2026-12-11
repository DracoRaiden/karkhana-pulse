/**
 * Formatting & URL helpers for Karkhana Pulse.
 * All date/number formatters use deterministic locales/timezones so SSR and
 * client hydration remain 100% consistent.
 */

const DEFAULT_API_URL = "http://127.0.0.1:8000";
const DEFAULT_WS_URL = "ws://127.0.0.1:8000/ws/live";

export function getApiBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL?.trim();
  const base = configured && configured.length > 0 ? configured : DEFAULT_API_URL;
  return base.replace(/\/+$/, "");
}

export function getWsUrl(): string {
  const configured = process.env.NEXT_PUBLIC_WS_URL?.trim();
  if (configured && configured.length > 0) {
    return configured;
  }
  // Derive WS URL from API base if NEXT_PUBLIC_API_URL was customized
  const apiBase = getApiBaseUrl();
  if (apiBase !== DEFAULT_API_URL) {
    const wsOrigin = apiBase.replace(/^http:\/\//i, "ws://").replace(/^https:\/\//i, "wss://");
    return `${wsOrigin}/ws/live`;
  }
  return DEFAULT_WS_URL;
}

const pkrIntegerFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
});

/**
 * Format a numeric amount in Pakistani Rupees.
 * Example: 45000 -> "PKR 45,000", 0 -> "PKR 0", -3500 -> "-PKR 3,500"
 */
export function formatPkr(amount: number): string {
  if (!Number.isFinite(amount) || amount === 0) {
    return "PKR 0";
  }
  const rounded = Math.round(amount);
  const absFormatted = pkrIntegerFormatter.format(Math.abs(rounded));
  return rounded < 0 ? `-PKR ${absFormatted}` : `PKR ${absFormatted}`;
}

/**
 * Format compact numeric PKR without currency prefix when currency is shown separately.
 */
export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return "0";
  return pkrIntegerFormatter.format(Math.round(value));
}

/**
 * Format estimated remaining production hours concisely.
 */
export function formatHoursRemaining(hours: number): string {
  if (!Number.isFinite(hours) || hours <= 0) {
    return "0.0h left";
  }
  return `${hours.toFixed(1)}h left`;
}

const pktDateTimeFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Karachi",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const pktTimeFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Karachi",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});

/**
 * Format an ISO deadline string into a concise PKT label + relative hint when
 * a reference timestamp (e.g. snapshot.lastUpdated) is supplied.
 */
export function formatRelativeDeadline(
  deadlineIso: string,
  referenceIso?: string,
): string {
  const deadlineMs = Date.parse(deadlineIso);
  if (Number.isNaN(deadlineMs)) {
    return deadlineIso;
  }

  const absoluteLabel = `${pktDateTimeFormatter.format(new Date(deadlineMs))} PKT`;

  if (!referenceIso) {
    return absoluteLabel;
  }

  const refMs = Date.parse(referenceIso);
  if (Number.isNaN(refMs)) {
    return absoluteLabel;
  }

  const diffHours = (deadlineMs - refMs) / (1000 * 60 * 60);
  if (diffHours < 0) {
    const overdue = Math.abs(diffHours);
    return overdue >= 24
      ? `${Math.round(overdue / 24)}d overdue`
      : `${overdue.toFixed(0)}h overdue`;
  }
  if (diffHours < 48) {
    return `Due in ${Math.max(1, Math.round(diffHours))}h`;
  }
  const days = Math.round(diffHours / 24);
  return `Due in ${days}d`;
}

/**
 * Format an ISO timestamp as PKT time (e.g. "09:15 AM").
 */
export function formatTimePkt(isoString: string): string {
  const parsed = Date.parse(isoString);
  if (Number.isNaN(parsed)) {
    return "";
  }
  return pktTimeFormatter.format(new Date(parsed));
}

/**
 * Resolve media preview or upload URLs safely for both local FastAPI and S3.
 * - Leaves `https://` S3 pre-signed URLs untouched.
 * - Prefixes relative paths (e.g. `/api/local-media/...`) with NEXT_PUBLIC_API_URL.
 * - Normalizes localhost/127.0.0.1 local-media URLs to match NEXT_PUBLIC_API_URL so
 *   LAN phone previews and CORS stay consistent.
 */
export function resolveMediaUrl(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;

  if (/^https:\/\//i.test(trimmed)) {
    return trimmed;
  }

  const apiBase = getApiBaseUrl();

  if (trimmed.startsWith("/")) {
    return `${apiBase}${trimmed}`;
  }

  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/api\/local-(media|upload)\//i.test(trimmed)) {
    const pathStart = trimmed.indexOf("/api/local-");
    return `${apiBase}${trimmed.slice(pathStart)}`;
  }

  if (/^http:\/\//i.test(trimmed)) {
    return trimmed;
  }

  return `${apiBase}/${trimmed.replace(/^\/+/, "")}`;
}

/**
 * Produce a compact, readable AWS Step Functions Execution ARN preview for card footers.
 */
export function truncateExecutionArn(arn: string | null): string | null {
  if (!arn) return null;
  const parts = arn.split(":");
  const tail = parts[parts.length - 1];
  if (!tail) return arn.slice(0, 28);
  return `sfn:…:${tail.slice(0, 22)}`;
}
