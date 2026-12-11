import React from "react";
import { AmbientBackground } from "@/components/landing/AmbientBackground";
import { LandingNav } from "@/components/landing/LandingNav";
import { HeroHeader } from "@/components/landing/HeroHeader";
import { ProblemContextSection } from "@/components/landing/ProblemContextSection";
import { InteractiveSandboxSection } from "@/components/landing/InteractiveSandboxSection";
import { BeforeAfterSection } from "@/components/landing/BeforeAfterSection";
import { InteractiveBentoSection } from "@/components/landing/InteractiveBentoSection";
import { FaqSection } from "@/components/landing/FaqSection";
import { LaunchCtaSection } from "@/components/landing/LaunchCtaSection";

export default function LandingPage() {
  return (
    <div className="relative min-h-[100dvh] overflow-x-clip bg-transparent text-[#111827]">
      <AmbientBackground />
      <div className="relative z-10">
        <LandingNav />
        <HeroHeader />
        <ProblemContextSection />
        <InteractiveSandboxSection />
        <BeforeAfterSection />
        <InteractiveBentoSection />
        <FaqSection />
        <LaunchCtaSection />
      </div>
    </div>
  );
}
