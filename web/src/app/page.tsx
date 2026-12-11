import type { WorkshopStateSnapshot } from "@/types/contracts";

// Phase 0 minimal placeholder — Phase 3 will build the Control Tower & Floor PWA views.
const PLACEHOLDER_TITLE: WorkshopStateSnapshot["workshopName"] =
  "Karkhana Pulse — Phase 0 Skeleton (Synthetic Data)";

export default function HomePage() {
  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <div className="max-w-md text-center space-y-2">
        <h1 className="text-2xl font-semibold">{PLACEHOLDER_TITLE}</h1>
        <p className="text-sm text-neutral-600">
          Shared TypeScript contracts wired cleanly. Ready for Phase 3 UI build.
        </p>
      </div>
    </main>
  );
}
