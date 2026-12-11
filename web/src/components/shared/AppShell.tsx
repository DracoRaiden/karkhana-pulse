"use client";

import React from "react";
import { WorkshopSyncProvider } from "@/hooks/useWorkshopSync";
import { TopNav } from "@/components/shared/TopNav";
import { ToastViewport } from "@/components/shared/ToastViewport";

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <WorkshopSyncProvider>
      <div className="flex min-h-[100dvh] w-full flex-col overflow-x-hidden bg-[#F8FAFC] text-[#0F172A]">
        <TopNav />
        <main className="min-w-0 flex-1">{children}</main>
        <ToastViewport />
      </div>
    </WorkshopSyncProvider>
  );
}
