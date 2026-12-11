"use client";

import React from "react";
import {
  Camera,
  FileSpreadsheet,
  ShieldCheck,
  Wallet,
} from "lucide-react";

const FEATURES = [
  {
    title: "Day-0 WhatsApp Onboarding",
    description:
      "Drop an existing WhatsApp group .txt export or snap a photo of a handwritten order register (parchi)—Karkhana Pulse seeds active orders, karigars, and stock in 60 seconds with zero manual typing.",
    highlight: "No spreadsheet migration or staff retraining",
    icon: FileSpreadsheet,
  },
  {
    title: "Visual Defect QC & Auto-Restock",
    description:
      "Floor supervisors snap a stained or torn garment photo. Amazon Bedrock Vision classifies scrap vs. reworkable defects, deducts replacement fabric meters, and drafts a supplier restock PO automatically.",
    highlight: "Prevents silent mid-order fabric stockouts",
    icon: Camera,
  },
  {
    title: "Fair Karigar Piece-Rate Ledger",
    description:
      "Every completed batch credits daily piece-rate wages automatically and generates bilingual WhatsApp pay slips. Disputed rework is held for owner review—never auto-docking a karigar's earned pay.",
    highlight: "Zero auto-docking guardrail enforced",
    icon: Wallet,
  },
  {
    title: "Human-in-the-Loop Safety Gate",
    description:
      "Real AWS Step Functions waitForTaskToken workflows pause every rupee spent, supplier PO, buyer delay notice, or wage adjustment until the workshop owner taps Approve, Edit, or Reject.",
    highlight: "100% owner control with full audit trail",
    icon: ShieldCheck,
  },
] as const;

export function ValueBentoSection() {
  return (
    <section
      id="features"
      className="border-b border-[#E2DFD7] bg-white py-20 sm:py-24"
    >
      <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          <p className="text-sm font-bold uppercase tracking-wider text-[#065F46]">
            Core Capabilities
          </p>
          <h2 className="font-display mt-3 text-3xl leading-tight font-bold tracking-tight text-[#111827] sm:text-4xl lg:text-[42px]">
            Built around real workshop owners and artisans
          </h2>
          <p className="mt-4 text-lg leading-relaxed text-[#374151]">
            Every capability eliminates daily paper headaches while keeping
            financial decisions firmly in human hands.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-2">
          {FEATURES.map((feature) => {
            const Icon = feature.icon;
            return (
              <article
                key={feature.title}
                className="flex flex-col justify-between rounded-2xl border border-[#E2DFD7] bg-[#F7F6F2] p-7 shadow-xs transition-colors hover:border-[#CFCBC0]"
              >
                <div>
                  <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]">
                    <Icon className="h-6 w-6" />
                  </span>
                  <h3 className="mt-5 text-xl font-bold tracking-tight text-[#111827]">
                    {feature.title}
                  </h3>
                  <p className="mt-3 text-base leading-relaxed text-[#374151]">
                    {feature.description}
                  </p>
                </div>

                <p className="mt-6 border-t border-[#E2DFD7] pt-4 text-sm font-semibold text-[#065F46]">
                  {feature.highlight}
                </p>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
