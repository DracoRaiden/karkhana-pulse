import React from "react";
import { AmbientBackground } from "@/components/landing/AmbientBackground";
import { LandingNav } from "@/components/landing/LandingNav";
import { InteractiveHero } from "@/components/landing/InteractiveHero";
import { BeforeAfterSection } from "@/components/landing/BeforeAfterSection";
import { InteractiveBentoSection } from "@/components/landing/InteractiveBentoSection";
import { LaunchCtaSection } from "@/components/landing/LaunchCtaSection";

export default function LandingPage() {
  return (
    <div className="relative min-h-[100dvh] overflow-x-clip bg-[#F7F6F2] text-[#111827]">
      <AmbientBackground />
      <div className="relative z-10">
        <LandingNav />
        <InteractiveHero />
        <BeforeAfterSection />
        <InteractiveBentoSection />
        <LaunchCtaSection />
      </div>
    </div>
  );
}
