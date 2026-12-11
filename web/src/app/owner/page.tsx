import type { Metadata } from "next";
import { OwnerControlClient } from "@/components/owner/OwnerControlClient";

export const metadata: Metadata = {
  title: "Owner Mission Control — Karkhana Pulse",
  description:
    "Live 4-column Digital Production Twin, Profit Shield alerts, and Human-in-the-Loop approval queue.",
};

export default function OwnerPage() {
  return <OwnerControlClient />;
}
