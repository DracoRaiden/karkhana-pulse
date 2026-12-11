/**
 * Auto-reconnecting WebSocket client for `/ws/live` with exponential backoff.
 */

import type { WebSocketDelta, WebSocketEventType } from "@/types/contracts";
import { getWsUrl } from "@/lib/format";

export type WsConnectionState = "connected" | "reconnecting";

const VALID_EVENT_TYPES = new Set<WebSocketEventType>([
  "ORDER_UPDATED",
  "APPROVAL_CREATED",
  "APPROVAL_RESOLVED",
  "WAGE_UPDATED",
  "STOCK_UPDATED",
  "FLOOR_EVENT_LOGGED",
  "WORKSHOP_RESET",
]);

function isWebSocketDelta(value: unknown): value is WebSocketDelta {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.type === "string" &&
    VALID_EVENT_TYPES.has(candidate.type as WebSocketEventType) &&
    typeof candidate.timestamp === "string" &&
    candidate.payload !== null &&
    typeof candidate.payload === "object"
  );
}

export interface WorkshopWebSocketOptions {
  url?: string;
  onDelta: (delta: WebSocketDelta) => void;
  onStatusChange: (status: WsConnectionState) => void;
}

export class WorkshopWebSocketClient {
  private readonly url: string;
  private readonly onDelta: (delta: WebSocketDelta) => void;
  private readonly onStatusChange: (status: WsConnectionState) => void;

  private socket: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private attempt = 0;
  private closedByClient = false;

  constructor(options: WorkshopWebSocketOptions) {
    this.url = options.url ?? getWsUrl();
    this.onDelta = options.onDelta;
    this.onStatusChange = options.onStatusChange;
  }

  connect(): void {
    if (typeof window === "undefined") return;
    this.closedByClient = false;
    this.openSocket();
  }

  disconnect(): void {
    this.closedByClient = true;
    this.clearTimers();
    if (this.socket) {
      this.socket.onopen = null;
      this.socket.onmessage = null;
      this.socket.onerror = null;
      this.socket.onclose = null;
      try {
        this.socket.close();
      } catch {
        // Ignore close errors during teardown.
      }
      this.socket = null;
    }
  }

  private openSocket(): void {
    if (this.closedByClient) return;
    this.clearTimers();

    try {
      const ws = new WebSocket(this.url);
      this.socket = ws;

      ws.onopen = () => {
        if (this.closedByClient) return;
        this.attempt = 0;
        this.onStatusChange("connected");
        this.startKeepalive();
      };

      ws.onmessage = (event) => {
        if (typeof event.data !== "string") return;
        try {
          const parsed: unknown = JSON.parse(event.data);
          if (isWebSocketDelta(parsed)) {
            this.onDelta(parsed);
          }
        } catch {
          // Ignore malformed non-JSON frames.
        }
      };

      ws.onerror = () => {
        // Browser always fires onclose after onerror; reconnect handled there.
      };

      ws.onclose = () => {
        this.clearKeepalive();
        if (this.closedByClient) return;
        this.onStatusChange("reconnecting");
        this.scheduleReconnect();
      };
    } catch {
      this.onStatusChange("reconnecting");
      this.scheduleReconnect();
    }
  }

  private startKeepalive(): void {
    this.clearKeepalive();
    this.pingTimer = setInterval(() => {
      if (this.socket && this.socket.readyState === WebSocket.OPEN) {
        try {
          this.socket.send("ping");
        } catch {
          // Next close event will trigger reconnect.
        }
      }
    }, 25000);
  }

  private scheduleReconnect(): void {
    if (this.closedByClient) return;
    const baseDelay = Math.min(1000 * Math.pow(2, this.attempt), 15000);
    const jitter = Math.round(Math.random() * 350);
    this.attempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.openSocket();
    }, baseDelay + jitter);
  }

  private clearKeepalive(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private clearTimers(): void {
    this.clearKeepalive();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }
}
