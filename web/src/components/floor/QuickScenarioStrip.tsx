"use client";

import React from "react";
import { Camera, ChevronDown, ChevronUp, Sparkles, Zap } from "lucide-react";
import {
  DEMO_SCENARIOS,
  type DemoScenarioTrigger,
} from "@/lib/demoScenarios";

const PLAIN_DESCRIPTIONS: Record<string, string> = {
  "scenario-1-hero-disruption":
    "Triggers oil-stain photo + PKR 45,000 cutoff alert & supplier PO",
  "scenario-2-piece-rate-credit":
    "Moves ORD-401 to QC & credits PKR 8,800 to Bilal's daily wages",
  "scenario-3-worker-absence":
    "Flags cutting bottleneck & drafts karigar shift approval card",
};

interface QuickScenarioStripProps {
  expanded: boolean;
  onToggle: () => void;
  disabled: boolean;
  onTriggerScenario: (scenario: DemoScenarioTrigger) => void;
}

export function QuickScenarioStrip({
  expanded,
  onToggle,
  disabled,
  onTriggerScenario,
}: QuickScenarioStripProps) {
  return (
    <div className="border-t border-[#E2DFD7] bg-white">
      <button
        type="button"
        onClick={onToggle}
        className="flex min-h-12 w-full items-center justify-between px-4 py-2.5 text-left transition-colors hover:bg-[#F7F6F2] cursor-pointer"
        aria-expanded={expanded}
      >
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#ECFDF5] text-[#065F46] ring-1 ring-[#A7F3D0]">
            <Sparkles className="h-4 w-4" />
          </span>
          <span className="text-base font-bold text-[#111827]">
            Quick Demo Scenarios
          </span>
          <span className="rounded-full bg-[#EFECE4] px-2.5 py-0.5 font-mono text-sm font-semibold text-[#374151]">
            3
          </span>
        </div>
        {expanded ? (
          <ChevronDown className="h-5 w-5 text-[#4B5563]" />
        ) : (
          <ChevronUp className="h-5 w-5 text-[#4B5563]" />
        )}
      </button>

      {expanded && (
        <div className="kp-scroll max-h-64 space-y-2.5 overflow-y-auto border-t border-[#EFECE4] bg-[#F7F6F2] p-3.5">
          {DEMO_SCENARIOS.map((scenario) => (
            <button
              key={scenario.id}
              type="button"
              disabled={disabled}
              onClick={() => onTriggerScenario(scenario)}
              className="group flex min-h-16 w-full items-center justify-between gap-3 rounded-2xl border border-[#E2DFD7] bg-white p-3.5 text-left transition-all hover:border-[#065F46] hover:bg-[#ECFDF5]/40 disabled:cursor-not-allowed disabled:opacity-55 cursor-pointer"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-base font-bold text-[#111827]">
                    {scenario.shortTitle}
                  </p>
                  {scenario.hasFixturePhoto && (
                    <span className="inline-flex items-center gap-1 rounded-lg border border-[#FECDD3] bg-[#FFF1F2] px-2 py-0.5 text-sm font-semibold text-[#BE123C]">
                      <Camera className="h-3.5 w-3.5" />
                      <span>Photo</span>
                    </span>
                  )}
                </div>
                <p className="mt-1 text-sm leading-snug text-[#4B5563]">
                  {PLAIN_DESCRIPTIONS[scenario.id] ?? scenario.impactPreview}
                </p>
              </div>
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E2DFD7] bg-[#F7F6F2] text-[#065F46] transition-colors group-hover:border-[#065F46] group-hover:bg-[#065F46] group-hover:text-white">
                <Zap className="h-5 w-5" />
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
