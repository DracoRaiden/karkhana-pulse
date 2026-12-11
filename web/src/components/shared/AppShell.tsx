"use client";

import React from "react";
import { WorkshopSyncProvider } from "@/hooks/useWorkshopSync";
import { ToastViewport } from "@/components/shared/ToastViewport";
import { GlobalParticlesCanvas } from "@/components/motion/GlobalParticlesCanvas";

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <WorkshopSyncProvider>
      <div className="relative flex min-h-[100dvh] w-full flex-col overflow-x-clip bg-[#F7F6F2] text-[#111827]">
        <GlobalParticlesCanvas />
        <main className="relative z-10 min-w-0 flex-1">{children}</main>
        <ToastViewport />
      </div>
    </WorkshopSyncProvider>
  );
}
