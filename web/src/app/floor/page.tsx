import type { Metadata } from "next";
import { FloorMasterClient } from "@/components/floor/FloorMasterClient";

export const metadata: Metadata = {
  title: "Karigar App — Karkhana Pulse",
  description:
    "Mobile-first WhatsApp-style karigar intake for Urdu voice notes, defect photos, and Roman Urdu updates.",
};

export default function FloorPage() {
  return <FloorMasterClient />;
}
