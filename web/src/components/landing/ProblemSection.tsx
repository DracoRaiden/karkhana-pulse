"use client";

import React from "react";
import { AlertTriangle, Layers, Wallet } from "lucide-react";
import { SafeWorkshopImage } from "@/components/shared/SafeWorkshopImage";

const PROBLEMS = [
  {
    title: "Late Crisis Discovery",
    description:
      "Machine jams and oil-stained batches surface hours too late—missing DHL and export air-cargo cutoffs and triggering PKR 45,000+ buyer penalties.",
    metric: "PKR 45,000+ per missed export cutoff",
    image: "/images/problem-floor.jpg",
    imageAlt: "Industrial sewing machine stitching patterned cloth in a workshop",
    icon: AlertTriangle,
    accentClass: "text-[#BE123C] bg-[#FFF1F2] border-[#FECDD3]",
  },
  {
    title: "Silent Fabric & Stock Leakage",
    description:
      "Scrapped pieces quietly drain navy pique fabric rolls without updating stock registers—so stitching stalls mid-order waiting for emergency rolls.",
    metric: "Unplanned fabric shortages mid-shift",
    image: "/images/fabric-rolls.jpg",
    imageAlt: "Folded navy and striped woven textile fabric bolts",
    icon: Layers,
    accentClass: "text-[#B45309] bg-[#FEF3C7] border-[#FDE68A]",
  },
  {
    title: "Saturday Wage Disputes",
    description:
      "Paper piece-count slips go missing and arbitrary rework deductions erode trust between workshop owners and skilled piece-rate karigars.",
    metric: "Weekly ledger friction & artisan churn",
    image: "/images/quality-check.jpg",
    imageAlt: "Master artisan threading and inspecting an industrial stitching needle",
    icon: Wallet,
    accentClass: "text-[#065F46] bg-[#ECFDF5] border-[#A7F3D0]",
  },
] as const;

export function ProblemSection() {
  return (
    <section
      id="problem"
      className="border-b border-[#E2DFD7] bg-white py-20 sm:py-24"
    >
      <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          <p className="text-sm font-bold uppercase tracking-wider text-[#065F46]">
            The Workshop Reality
          </p>
          <h2 className="font-display mt-3 text-3xl leading-tight font-bold tracking-tight text-[#111827] sm:text-4xl lg:text-[42px]">
            Why Pakistani Workshops Leak Money Daily
          </h2>
          <p className="mt-4 text-lg leading-relaxed text-[#374151]">
            Manufacturing SMEs drive roughly <strong>30% of Pakistan&apos;s exports</strong>,
            yet floor teams will never fill out English ERP forms. Orders live on
            clipboards, memory, and chaotic WhatsApp groups—until an avoidable
            delay wipes out the week&apos;s profit.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-7 md:grid-cols-3">
          {PROBLEMS.map((item) => {
            const Icon = item.icon;
            return (
              <article
                key={item.title}
                className="flex flex-col overflow-hidden rounded-2xl border border-[#E2DFD7] bg-[#F7F6F2] shadow-xs transition-shadow hover:shadow-md"
              >
                <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#EFECE4]">
                  <SafeWorkshopImage
                    src={item.image}
                    alt={item.imageAlt}
                    className="h-full w-full object-cover"
                    fallbackLabel={item.title}
                  />
                </div>

                <div className="flex flex-1 flex-col justify-between p-6">
                  <div>
                    <span
                      className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border ${item.accentClass}`}
                    >
                      <Icon className="h-5 w-5" />
                    </span>

                    <h3 className="mt-4 text-xl font-bold tracking-tight text-[#111827]">
                      {item.title}
                    </h3>

                    <p className="mt-2.5 text-base leading-relaxed text-[#374151]">
                      {item.description}
                    </p>
                  </div>

                  <p className="mt-5 border-t border-[#E2DFD7] pt-4 text-sm font-semibold text-[#111827]">
                    {item.metric}
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
