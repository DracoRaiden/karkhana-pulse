"use client";

import React, { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";
import { RevealSection } from "@/components/motion/RevealSection";

interface FaqItem {
  id: string;
  question: string;
  answer: React.ReactNode;
}

const FAQ_ITEMS: readonly FaqItem[] = [
  {
    id: "no-app-install",
    question: "Do karigars or floor masters need to install a new app?",
    answer: (
      <>
        <strong className="font-semibold text-[#111827]">
          No—karigars never install or learn a new app.
        </strong>{" "}
        In real workshops, everything runs directly inside WhatsApp: staff keep
        sending normal Urdu voice notes, short texts, and photos to the
        workshop&apos;s WhatsApp number. Our web{" "}
        <strong className="font-semibold text-[#111827]">
          Karigar App (
          <code className="rounded bg-[#F1EFE9] px-1.5 py-0.5 font-mono text-[14px] font-semibold text-[#065F46]">
            /floor
          </code>
          )
        </strong>{" "}
        is simply a zero-login live simulator so anyone—including hackathon
        judges—can test voice notes, defect photos, and scenarios instantly from
        any browser or phone without WhatsApp Business onboarding delays.
      </>
    ),
  },
  {
    id: "anti-fraud-defects",
    question: "What if a worker exaggerates defects to steal fresh fabric?",
    answer: (
      <>
        Our vision model checks how many damaged garments are actually visible
        in the uploaded photo and compares that against the quantity claimed.
        Small claims (1–3 pieces) log normally, while larger claims (4+ pieces)
        automatically trigger a{" "}
        <strong className="font-semibold text-[#111827]">
          Photo Mismatch / Bulk Verification Alert
        </strong>
        —requiring a wide group photo or a physical scrap-bin count and owner
        sign-off before fresh cloth is released or a restock request is sent.
      </>
    ),
  },
  {
    id: "deterministic-math",
    question:
      "How do you prevent AI mistakes on delivery math, penalties, and wages?",
    answer: (
      <>
        AI never performs financial or scheduling math. Models only understand
        messy Urdu voice notes, defect photos, and bilingual message drafts.
        Every delivery delay, cutoff penalty, fabric meter deduction, and
        karigar piece-rate wage is computed by deterministic Python code—keeping
        every rupee accurate and auditable.
      </>
    ),
  },
  {
    id: "human-in-the-loop",
    question:
      "Can the AI spend money, message a buyer, or cut a worker's pay on its own?",
    answer: (
      <>
        <strong className="font-semibold text-[#111827]">No.</strong> Every
        high-impact action—approving overtime spend, requesting fabric restock,
        notifying an export buyer, or reviewing a defect wage hold—pauses inside
        an{" "}
        <strong className="font-semibold text-[#111827]">
          AWS Step Functions
        </strong>{" "}
        human-in-the-loop workflow (
        <code className="rounded bg-[#F1EFE9] px-1.5 py-0.5 font-mono text-[14px] font-medium text-[#111827]">
          waitForTaskToken
        </code>
        ). Nothing executes until the owner taps{" "}
        <strong className="font-semibold text-[#111827]">Approve</strong> (or
        edits and approves), and earned karigar wages are never automatically
        deducted.
      </>
    ),
  },
  {
    id: "day-zero-bootstrap",
    question:
      "How does a workshop get started without typing months of old registers?",
    answer: (
      <>
        Zero manual data entry. On Day 0, the owner simply uploads an existing
        WhatsApp group chat export (
        <code className="rounded bg-[#F1EFE9] px-1.5 py-0.5 font-mono text-[14px] font-medium text-[#111827]">
          .txt
        </code>
        ) or snaps a photo of a handwritten paper register (<em>parchi</em>),
        and Karkhana Pulse automatically extracts active orders, karigars, and
        cloth stock into the Management Board in seconds.
      </>
    ),
  },
  {
    id: "pakistani-urdu-multimodal",
    question:
      "How does it handle real Pakistani Urdu, Roman Urdu, and noisy factory floors?",
    answer: (
      <>
        Pakistani workshops naturally mix Urdu speech, Roman Urdu typos, and
        English order codes (
        <em>
          &ldquo;Order 402 ke 15 pieces pe oil stain lag gaya&rdquo;
        </em>
        ). Our multimodal pipeline grounds fuzzy names, order codes, and fabric
        items directly against the live workshop database, and every drafted
        follow-up message can be previewed or edited in English or Roman Urdu
        before sending.
      </>
    ),
  },
  {
    id: "aws-serverless-cost",
    question:
      "Which AWS services power this, and can a small Pakistani workshop afford it?",
    answer: (
      <>
        Karkhana Pulse runs on an event-driven serverless AWS architecture:{" "}
        <strong className="font-semibold text-[#111827]">Amazon Bedrock</strong>{" "}
        (multimodal vision, extraction, and Urdu audio),{" "}
        <strong className="font-semibold text-[#111827]">
          AWS Step Functions
        </strong>{" "}
        (human-in-the-loop approvals),{" "}
        <strong className="font-semibold text-[#111827]">
          Amazon DynamoDB &amp; Streams
        </strong>{" "}
        (live state sync),{" "}
        <strong className="font-semibold text-[#111827]">Amazon S3</strong>{" "}
        (media storage),{" "}
        <strong className="font-semibold text-[#111827]">
          API Gateway WebSockets
        </strong>
        , and{" "}
        <strong className="font-semibold text-[#111827]">
          AWS Lambda / Amplify
        </strong>
        . Because it is serverless pay-per-use with zero idle servers, monthly
        cloud costs for a small workshop stay just a few hundred rupees.
      </>
    ),
  },
  {
    id: "synthetic-data-disclosure",
    question: "Is the workshop data shown in this demo real customer data?",
    answer: (
      <>
        <strong className="font-semibold text-[#111827]">No.</strong> All
        orders, worker names, synthetic phone numbers (
        <code className="rounded bg-[#F1EFE9] px-1.5 py-0.5 font-mono text-[14px] font-medium text-[#111827]">
          +92-300-0000xxx
        </code>
        ), and sample WhatsApp chats belong to{" "}
        <strong className="font-semibold text-[#111827]">
          Al-Faisal Stitching &amp; Export Workshop (Synthetic Data)
        </strong>
        —100% fictional and clearly labeled throughout the app with zero real
        personal information.
      </>
    ),
  },
];

export function FaqSection() {
  const prefersReducedMotion = useReducedMotion();
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  const toggleItem = (index: number) => {
    setOpenIndex((prev) => (prev === index ? null : index));
  };

  return (
    <section
      id="faq"
      aria-labelledby="faq-heading"
      className="relative scroll-mt-20 overflow-x-clip bg-[#F7F6F2]/70"
    >
      <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:py-24">
        <RevealSection className="mb-10 text-center sm:mb-12">
          <h2
            id="faq-heading"
            className="text-[30px] leading-tight font-extrabold tracking-tight text-[#111827] sm:text-[38px] lg:text-[42px]"
          >
            Common questions, clear answers.
          </h2>
          <p className="mx-auto mt-3.5 max-w-2xl text-base leading-relaxed text-[#374151] sm:text-lg">
            Everything workshop owners and technical judges ask about how
            Karkhana Pulse works in real factories.
          </p>
        </RevealSection>

        <RevealSection delay={0.08}>
          <div className="space-y-3">
            {FAQ_ITEMS.map((item, index) => {
              const isOpen = openIndex === index;
              const buttonId = `faq-trigger-${item.id}`;
              const panelId = `faq-panel-${item.id}`;

              return (
                <div
                  key={item.id}
                  className={cn(
                    "overflow-hidden rounded-2xl border bg-white transition-[border-color,box-shadow] duration-200",
                    isOpen
                      ? "border-[#065F46]/40 shadow-[0_10px_28px_-14px_rgba(6,95,70,0.16)]"
                      : "border-[#E2DFD7] shadow-[0_1px_2px_rgba(17,24,39,0.03)] hover:border-[#CFCBC0]",
                  )}
                >
                  <h3 className="m-0">
                    <button
                      id={buttonId}
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      onClick={() => toggleItem(index)}
                      className="flex min-h-12 w-full items-center justify-between gap-4 p-5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#065F46] cursor-pointer sm:p-6"
                    >
                      <span className="text-base leading-snug font-semibold text-[#111827] sm:text-lg">
                        {item.question}
                      </span>
                      <motion.span
                        aria-hidden="true"
                        animate={{ rotate: isOpen ? 180 : 0 }}
                        transition={
                          prefersReducedMotion
                            ? { duration: 0.01 }
                            : { duration: 0.22, ease: [0.22, 1, 0.36, 1] }
                        }
                        className={cn(
                          "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors",
                          isOpen
                            ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]"
                            : "border-[#E2DFD7] bg-[#F7F6F2] text-[#374151]",
                        )}
                      >
                        <ChevronDown className="h-5 w-5" />
                      </motion.span>
                    </button>
                  </h3>

                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        id={panelId}
                        role="region"
                        aria-labelledby={buttonId}
                        key="content"
                        initial={
                          prefersReducedMotion
                            ? { opacity: 1 }
                            : { height: 0, opacity: 0 }
                        }
                        animate={
                          prefersReducedMotion
                            ? { opacity: 1 }
                            : { height: "auto", opacity: 1 }
                        }
                        exit={
                          prefersReducedMotion
                            ? { opacity: 0 }
                            : { height: 0, opacity: 0 }
                        }
                        transition={
                          prefersReducedMotion
                            ? { duration: 0.01 }
                            : { duration: 0.24, ease: [0.22, 1, 0.36, 1] }
                        }
                        className="overflow-hidden"
                      >
                        <div className="border-t border-[#EFECE4] px-5 pt-4 pb-5 text-base leading-relaxed text-[#374151] sm:px-6 sm:pt-4 sm:pb-6">
                          {item.answer}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </RevealSection>
      </div>
    </section>
  );
}
