/**
 * Calibrated fail-safe demo triggers mirroring `agents/fixtures/demo_scenarios.json`.
 * Each scenario hits the real `POST /api/floor-event` endpoint.
 */

import type { FloorEventRequest, ProductionStage } from "@/types/contracts";

export interface DemoScenarioTrigger {
  id: string;
  badge: string;
  shortTitle: string;
  subtitle: string;
  station: ProductionStage;
  submittedBy: string;
  hasFixturePhoto: boolean;
  samplePhotoPath?: string;
  impactPreview: string;
  request: FloorEventRequest;
}

export const DEMO_SCENARIOS: DemoScenarioTrigger[] = [
  {
    id: "scenario-1-hero-disruption",
    badge: "Scenario 1 · Hero",
    shortTitle: "Machine Jam + 15 Oil-Stained Pieces",
    subtitle: "ORD-402 · Stitching · Uploads sample defect photo",
    station: "STITCHING",
    submittedBy: "Master Tariq",
    hasFixturePhoto: true,
    samplePhotoPath: "/demo/stained-polo-shirt.jpg",
    impactPreview: "PKR 45,000 fine risk · Restock required · Management approvals",
    request: {
      text: "Master Tariq ki machine jam ho gayi, Order 402 ke 15 pieces pe oil stain aa gaya",
      audioS3Key: null,
      imageS3Key: null,
      station: "STITCHING",
      submittedBy: "Master Tariq",
    },
  },
  {
    id: "scenario-2-piece-rate-credit",
    badge: "Scenario 2 · Progress",
    shortTitle: "Bilal Finished 40 Hoodies",
    subtitle: "ORD-401 · Stitching → QC · +PKR 8,800 piece-rate",
    station: "STITCHING",
    submittedBy: "Bilal",
    hasFixturePhoto: false,
    impactPreview: "Moves ORD-401 to Ready for QC & credits Bilal's daily hisaab",
    request: {
      text: "Order 401 ke 40 hoodies ki stitching Bilal ne complete kar di, QC bhej rahe hain",
      audioS3Key: null,
      imageS3Key: null,
      station: "STITCHING",
      submittedBy: "Bilal",
    },
  },
  {
    id: "scenario-3-worker-absence",
    badge: "Scenario 3 · Absence",
    shortTitle: "Kamran Absent with Fever",
    subtitle: "ORD-403 · Cutting · Bottleneck reassignment",
    station: "CUTTING",
    submittedBy: "Farhan",
    hasFixturePhoto: false,
    impactPreview: "Flags cutting slowdown & drafts karigar shift plan for approval",
    request: {
      text: "Kamran ko tez bukhar hai aaj shift pe nahi aaya, cutting line slow ho gayi hai",
      audioS3Key: null,
      imageS3Key: null,
      station: "CUTTING",
      submittedBy: "Farhan",
    },
  },
];
