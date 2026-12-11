import type { Metadata } from "next";
import { DemoRoleChooser } from "@/components/demo/DemoRoleChooser";

export const metadata: Metadata = {
  title: "Choose Your Role — Karkhana Pulse Demo",
  description:
    "Try Karkhana Pulse as the Workshop Owner or Floor Master. Both views share the same live factory.",
};

export default function DemoPage() {
  return <DemoRoleChooser />;
}
