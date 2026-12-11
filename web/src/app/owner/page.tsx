import type { Metadata } from "next";
import { OwnerControlClient } from "@/components/owner/OwnerControlClient";

export const metadata: Metadata = {
  title: "Management Panel — Karkhana Pulse",
  description:
    "Live 4-column Digital Production Twin, Profit Shield alerts, and 1-tap management approval queue.",
};

export default function OwnerPage() {
  return <OwnerControlClient />;
}
