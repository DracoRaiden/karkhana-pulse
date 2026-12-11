import React from "react";
import { LandingNav } from "@/components/landing/LandingNav";
import { InteractiveHero } from "@/components/landing/InteractiveHero";
import { BeforeAfterSection } from "@/components/landing/BeforeAfterSection";
import { InteractiveBentoSection } from "@/components/landing/InteractiveBentoSection";
import { LaunchCtaSection } from "@/components/landing/LaunchCtaSection";

export default function LandingPage() {
  return (
    <div className="min-h-[100dvh] bg-[#F7F6F2] text-[#111827]">
      <LandingNav />
      <InteractiveHero />
      <BeforeAfterSection />
      <InteractiveBentoSection />
      <LaunchCtaSection />
    </div>
  );
}
