"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { WebSocketDelta, WorkshopStateSnapshot } from "@/types/contracts";
import { ApiError, getWorkshopState, resetDemoWorkshop } from "@/lib/api";
import { WorkshopWebSocketClient } from "@/lib/ws";

export type ConnectionStatus = "connected" | "reconnecting" | "polling";
export type ToastTone = "success" | "warning" | "error" | "info";

export interface ToastAction {
  label: string;
  href?: string;
  onClick?: () => void;
}

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  tone: ToastTone;
  action?: ToastAction;
}

export interface PushToastInput {
  title: string;
  description?: string;
  tone?: ToastTone;
  durationMs?: number;
  action?: ToastAction;
}

export interface WorkshopSyncContextValue {
  state: WorkshopStateSnapshot | null;
  loading: boolean;
  error: string | null;
  connectionStatus: ConnectionStatus;
  recentlyUpdatedOrderCodes: Set<string>;
  toasts: ToastMessage[];
  isResetting: boolean;
  refreshState: () => Promise<WorkshopStateSnapshot | null>;
  applySnapshot: (
    snapshot: WorkshopStateSnapshot,
    highlightOrderCodes?: string[],
  ) => void;
  resetDemo: () => Promise<boolean>;
  pushToast: (input: PushToastInput) => void;
  dismissToast: (id: string) => void;
}

const WorkshopSyncContext = createContext<WorkshopSyncContextValue | null>(
  null,
);

function extractOrderCode(delta: WebSocketDelta): string | null {
  const raw = delta.payload?.orderCode;
  return typeof raw === "string" && raw.trim().length > 0 ? raw.trim() : null;
}

export function useWorkshopSyncInternal(): WorkshopSyncContextValue {
  const [state, setState] = useState<WorkshopStateSnapshot | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [connectionStatus, setConnectionStatus] =
    useState<ConnectionStatus>("reconnecting");
  const [recentlyUpdatedOrderCodes, setRecentlyUpdatedOrderCodes] = useState<
    Set<string>
  >(() => new Set());
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [isResetting, setIsResetting] = useState<boolean>(false);

  const wsConnectedRef = useRef<boolean>(false);
  const refreshDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const highlightTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map(),
  );
  const toastTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map(),
  );
  const mountedRef = useRef<boolean>(true);
  const syncErrorNotifiedRef = useRef<boolean>(false);

  const dismissToast = useCallback((id: string) => {
    const existingTimer = toastTimersRef.current.get(id);
    if (existingTimer) {
      clearTimeout(existingTimer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback(
    ({
      title,
      description,
      tone = "info",
      durationMs = 4500,
      action,
    }: PushToastInput) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [
        ...prev.slice(-3),
        { id, title, description, tone, action },
      ]);
      const timer = setTimeout(() => {
        toastTimersRef.current.delete(id);
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, durationMs);
      toastTimersRef.current.set(id, timer);
    },
    [],
  );

  const highlightOrders = useCallback((codes: string[]) => {
    const valid = codes.filter((c) => typeof c === "string" && c.trim().length > 0);
    if (valid.length === 0) return;

    setRecentlyUpdatedOrderCodes((prev) => {
      const next = new Set(prev);
      for (const code of valid) {
        next.add(code);
      }
      return next;
    });

    for (const code of valid) {
      const prevTimer = highlightTimersRef.current.get(code);
      if (prevTimer) clearTimeout(prevTimer);
      const timer = setTimeout(() => {
        highlightTimersRef.current.delete(code);
        if (!mountedRef.current) return;
        setRecentlyUpdatedOrderCodes((prev) => {
          if (!prev.has(code)) return prev;
          const next = new Set(prev);
          next.delete(code);
          return next;
        });
      }, 2500);
      highlightTimersRef.current.set(code, timer);
    }
  }, []);

  const refreshState = useCallback(async (): Promise<WorkshopStateSnapshot | null> => {
    try {
      const snapshot = await getWorkshopState();
      if (!mountedRef.current) return null;
      setState(snapshot);
      setError(null);
      setLoading(false);
      syncErrorNotifiedRef.current = false;
      if (!wsConnectedRef.current) {
        setConnectionStatus("polling");
      }
      return snapshot;
    } catch (err) {
      if (!mountedRef.current) return null;
      const msg =
        err instanceof ApiError
          ? err.detail
          : "Unable to load workshop state from backend.";
      setError(msg);
      setLoading(false);
      if (!syncErrorNotifiedRef.current) {
        syncErrorNotifiedRef.current = true;
        pushToast({
          title: "Connection interrupted",
          description: "Unable to reach the workshop API. Retrying automatically.",
          tone: "error",
          durationMs: 5000,
        });
      }
      return null;
    }
  }, [pushToast]);

  const scheduleAuthoritativeRefresh = useCallback(() => {
    if (refreshDebounceRef.current) {
      clearTimeout(refreshDebounceRef.current);
    }
    refreshDebounceRef.current = setTimeout(() => {
      refreshDebounceRef.current = null;
      void refreshState();
    }, 120);
  }, [refreshState]);

  const applySnapshot = useCallback(
    (snapshot: WorkshopStateSnapshot, highlightOrderCodes?: string[]) => {
      setState(snapshot);
      setError(null);
      setLoading(false);
      if (highlightOrderCodes && highlightOrderCodes.length > 0) {
        highlightOrders(highlightOrderCodes);
      }
    },
    [highlightOrders],
  );

  const resetDemo = useCallback(async (): Promise<boolean> => {
    if (isResetting) return false;
    setIsResetting(true);
    try {
      const snapshot = await resetDemoWorkshop();
      if (!mountedRef.current) return false;
      setState(snapshot);
      setError(null);
      pushToast({
        title: "Demo workshop reset",
        description:
          "Restored Al-Faisal Stitching Unit seed state (6 active orders, PKR 12,500 protected).",
        tone: "success",
      });
      return true;
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.detail : "Could not reset demo workshop.";
      pushToast({
        title: "Reset failed",
        description: msg,
        tone: "error",
      });
      return false;
    } finally {
      if (mountedRef.current) {
        setIsResetting(false);
      }
    }
  }, [isResetting, pushToast]);

  // Initial state fetch + WebSocket subscription
  useEffect(() => {
    mountedRef.current = true;
    void refreshState();

    const wsClient = new WorkshopWebSocketClient({
      onDelta: (delta) => {
        if (!mountedRef.current) return;
        const orderCode = extractOrderCode(delta);
        if (orderCode) {
          highlightOrders([orderCode]);
        }
        scheduleAuthoritativeRefresh();
      },
      onStatusChange: (wsStatus) => {
        if (!mountedRef.current) return;
        wsConnectedRef.current = wsStatus === "connected";
        if (wsStatus === "connected") {
          setConnectionStatus("connected");
          // Sync authoritative snapshot right after reconnect so no deltas were missed
          scheduleAuthoritativeRefresh();
        } else {
          setConnectionStatus((prev) =>
            prev === "polling" ? "polling" : "reconnecting",
          );
        }
      },
    });

    wsClient.connect();

    return () => {
      mountedRef.current = false;
      wsClient.disconnect();
      if (refreshDebounceRef.current) {
        clearTimeout(refreshDebounceRef.current);
      }
      for (const timer of highlightTimersRef.current.values()) {
        clearTimeout(timer);
      }
      highlightTimersRef.current.clear();
      for (const timer of toastTimersRef.current.values()) {
        clearTimeout(timer);
      }
      toastTimersRef.current.clear();
    };
  }, [highlightOrders, refreshState, scheduleAuthoritativeRefresh]);

  // Quiet fallback polling every 8s ONLY while WebSocket is disconnected
  useEffect(() => {
    if (connectionStatus === "connected") return;
    const pollId = setInterval(() => {
      if (!wsConnectedRef.current) {
        void refreshState();
      }
    }, 8000);
    return () => clearInterval(pollId);
  }, [connectionStatus, refreshState]);

  return useMemo(
    () => ({
      state,
      loading,
      error,
      connectionStatus,
      recentlyUpdatedOrderCodes,
      toasts,
      isResetting,
      refreshState,
      applySnapshot,
      resetDemo,
      pushToast,
      dismissToast,
    }),
    [
      state,
      loading,
      error,
      connectionStatus,
      recentlyUpdatedOrderCodes,
      toasts,
      isResetting,
      refreshState,
      applySnapshot,
      resetDemo,
      pushToast,
      dismissToast,
    ],
  );
}

export function WorkshopSyncProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const value = useWorkshopSyncInternal();
  return React.createElement(
    WorkshopSyncContext.Provider,
    { value },
    children,
  );
}

export function useWorkshopSync(): WorkshopSyncContextValue {
  const ctx = useContext(WorkshopSyncContext);
  if (!ctx) {
    throw new Error(
      "useWorkshopSync must be used within a WorkshopSyncProvider",
    );
  }
  return ctx;
}
