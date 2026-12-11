"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { MotionConfig } from "framer-motion";
import { WorkshopSyncProvider } from "@/hooks/useWorkshopSync";
import { TopNav } from "@/components/shared/TopNav";
import { ToastViewport } from "@/components/shared/ToastViewport";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isLanding = pathname === "/";

  return (
    <MotionConfig reducedMotion="user">
      <WorkshopSyncProvider>
        <div className="flex min-h-[100dvh] w-full flex-col overflow-x-hidden bg-[#F7F6F2] text-[#111827]">
          {!isLanding && <TopNav />}
          <main className="min-w-0 flex-1">{children}</main>
          <ToastViewport />
        </div>
      </WorkshopSyncProvider>
    </MotionConfig>
  );
}
