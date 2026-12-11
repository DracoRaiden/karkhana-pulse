import type { Metadata } from "next";
import { FloorMasterClient } from "@/components/floor/FloorMasterClient";

export const metadata: Metadata = {
  title: "Floor Master Intake — Karkhana Pulse",
  description:
    "Mobile-first WhatsApp-style floor supervisor intake for voice notes, defect photos, and Roman Urdu updates.",
};

export default function FloorPage() {
  return <FloorMasterClient />;
}
