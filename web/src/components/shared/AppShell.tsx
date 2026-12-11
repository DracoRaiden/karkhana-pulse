"use client";

import React from "react";
import { WorkshopSyncProvider } from "@/hooks/useWorkshopSync";
import { ToastViewport } from "@/components/shared/ToastViewport";

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <WorkshopSyncProvider>
      <div className="flex min-h-[100dvh] w-full flex-col overflow-x-clip bg-[#F7F6F2] text-[#111827]">
        <main className="min-w-0 flex-1">{children}</main>
        <ToastViewport />
      </div>
    </WorkshopSyncProvider>
  );
}
