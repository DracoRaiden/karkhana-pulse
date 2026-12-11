"use client";

import React from "react";
import { Camera, ChevronDown, ChevronUp, Sparkles, Zap } from "lucide-react";
import {
  DEMO_SCENARIOS,
  type DemoScenarioTrigger,
} from "@/lib/demoScenarios";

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
    <div className="border-t border-slate-200 bg-white">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center justify-between px-3.5 py-2 text-left transition-colors hover:bg-slate-50 cursor-pointer"
        aria-expanded={expanded}
      >
        <div className="flex items-center gap-2">
          <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-indigo-50 text-indigo-600">
            <Sparkles className="h-3 w-3" />
          </span>
          <span className="text-xs font-semibold text-slate-800">
            Quick Demo Scenarios
          </span>
          <span className="rounded-full bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
            3 live triggers
          </span>
        </div>
        {expanded ? (
          <ChevronDown className="h-4 w-4 text-slate-400" />
        ) : (
          <ChevronUp className="h-4 w-4 text-slate-400" />
        )}
      </button>

      {expanded && (
        <div className="grid grid-cols-1 gap-2 border-t border-slate-100 bg-slate-50/80 p-3">
          {DEMO_SCENARIOS.map((scenario) => (
            <button
              key={scenario.id}
              type="button"
              disabled={disabled}
              onClick={() => onTriggerScenario(scenario)}
              className="group flex w-full items-start justify-between gap-2.5 rounded-xl border border-slate-200 bg-white p-2.5 text-left transition-all hover:border-slate-300 hover:bg-slate-50/70 disabled:cursor-not-allowed disabled:opacity-55 cursor-pointer"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-white">
                    {scenario.badge}
                  </span>
                  {scenario.hasFixturePhoto && (
                    <span className="inline-flex items-center gap-1 rounded bg-rose-50 px-1.5 py-0.5 text-[9px] font-semibold text-rose-700 ring-1 ring-rose-200/70">
                      <Camera className="h-2.5 w-2.5" />
                      Photo attached
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs font-bold text-slate-900">
                  {scenario.shortTitle}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {scenario.impactPreview}
                </p>
              </div>
              <span className="mt-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 transition-colors group-hover:border-slate-900 group-hover:bg-slate-900 group-hover:text-white">
                <Zap className="h-3.5 w-3.5" />
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
