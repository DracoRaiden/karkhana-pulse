import React from "react";
import { LandingNav } from "@/components/landing/LandingNav";
import { HeroSection } from "@/components/landing/HeroSection";
import { ProblemSection } from "@/components/landing/ProblemSection";
import { InteractiveWalkthroughSection } from "@/components/landing/InteractiveWalkthroughSection";
import { ValueBentoSection } from "@/components/landing/ValueBentoSection";
import { FinalCtaSection } from "@/components/landing/FinalCtaSection";

export default function LandingPage() {
  return (
    <div className="min-h-[100dvh] bg-[#F7F6F2] text-[#111827]">
      <LandingNav />
      <HeroSection />
      <ProblemSection />
      <InteractiveWalkthroughSection />
      <ValueBentoSection />
      <FinalCtaSection />
    </div>
  );
}
