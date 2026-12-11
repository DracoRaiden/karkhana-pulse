/**
 * Karkhana Pulse — Shared TypeScript Wire Contracts
 *
 * 1-to-1 mirror of `contracts/schemas.py` serialized with `by_alias=True`
 * (strict `camelCase` JSON).
 *
 * Security Note:
 *   `ApprovalCard` intentionally omits AWS Step Functions `taskToken`.
 *   Raw task tokens exist exclusively on server-side `InternalApprovalRecord`.
 */

// ---------------------------------------------------------------------------
// Enums (String Unions)
// ---------------------------------------------------------------------------

export type ProductionStage = "CUTTING" | "STITCHING" | "QC" | "DISPATCH";

export type OrderStatus = "ON_TRACK" | "AT_RISK" | "DELAYED" | "COMPLETED";

export type DefectSeverity = "NONE" | "REWORKABLE" | "SCRAP";

export type ApprovalActionType =
  | "OVERTIME_REASSIGN"
  | "SUPPLIER_PO"
  | "BUYER_DELAY_NOTICE"
  | "WORKER_WAGE_REVIEW";

export type ApprovalStatus =
  | "PENDING"
  | "APPROVED"
  | "EDITED_APPROVED"
  | "REJECTED";

export type ApprovalDecision = "APPROVE" | "EDIT_APPROVE" | "REJECT";

export type WebSocketEventType =
  | "ORDER_UPDATED"
  | "APPROVAL_CREATED"
  | "APPROVAL_RESOLVED"
  | "WAGE_UPDATED"
  | "STOCK_UPDATED"
  | "FLOOR_EVENT_LOGGED"
  | "WORKSHOP_RESET";

export type UploadMediaType = "audio" | "image" | "chat_export";

// ---------------------------------------------------------------------------
// Core Domain Interfaces
// ---------------------------------------------------------------------------

export interface Order {
  orderId: string;
  orderCode: string;
  clientName: string;
  productName: string;
  totalQty: number;
  completedQty: number;
  defectQty: number;
  currentStage: ProductionStage;
  status: OrderStatus;
  deadlineIso: string;
  latePenaltyPkr: number;
  unitPricePkr: number;
  assignedWorkerIds: string[];
  estimatedHoursRemaining: number;
  notes: string;
}

export interface Worker {
  workerId: string;
  name: string;
  role: string;
  station: ProductionStage;
  pieceRatePkr: number;
  overtimeHourlyPkr: number;
  piecesCompletedToday: number;
  accruedWagePkr: number;
  pendingReworkHoldPkr: number;
  isAvailable: boolean;
  phoneSynthetic: string;
}

export interface MaterialStock {
  sku: string;
  name: string;
  unit: string;
  currentQty: number;
  reorderThreshold: number;
  unitCostPkr: number;
  supplierName: string;
  supplierPhoneSynthetic: string;
}

export interface DefectAssessment {
  severity: DefectSeverity;
  defectQty: number;
  defectType: string | null;
  extraMaterialSku: string | null;
  extraMaterialQty: number;
  imageS3Key: string | null;
  imagePreviewUrl: string | null;
  confidence: number;
  notes: string;
}

export interface FloorEventParsed {
  eventId: string;
  rawText: string | null;
  transcript: string | null;
  station: ProductionStage;
  submittedBy: string;
  orderCode: string | null;
  stageFrom: ProductionStage | null;
  stageTo: ProductionStage | null;
  goodQty: number;
  defectAssessment: DefectAssessment | null;
  workerName: string | null;
  machineDown: boolean;
  workerAbsent: boolean;
  createdAt: string;
}

export interface RippleImpact {
  primaryOrderCode: string;
  bottleneckStation: ProductionStage;
  delayHours: number;
  cutoffBreached: boolean;
  cascadedOrderCodes: string[];
  penaltyAtRiskPkr: number;
  scrapMaterialCostPkr: number;
  totalPkrAtRisk: number;
  summary: string;
}

export interface AuditEntry {
  timestamp: string;
  actor: string;
  action: string;
  details: string;
}

/**
 * Public/frontend-safe HITL approval card.
 * Never contains AWS Step Functions `taskToken`.
 */
export interface ApprovalCard {
  approvalId: string;
  actionType: ApprovalActionType;
  status: ApprovalStatus;
  stepFunctionExecutionArn: string | null;
  orderCode: string | null;
  title: string;
  contextSummary: string;
  fixCostPkr: number;
  pkrProtected: number;
  netPkrSaved: number;
  draftMessageEn: string;
  draftMessageRomanUrdu: string;
  proposedPayload: Record<string, unknown>;
  imagePreviewUrl: string | null;
  createdAt: string;
  resolvedAt: string | null;
  auditTrail: AuditEntry[];
}

// ---------------------------------------------------------------------------
// API Request / Response & WebSocket Interfaces
// ---------------------------------------------------------------------------

export interface UploadUrlRequest {
  filename: string;
  contentType: string;
  mediaType: UploadMediaType;
}

export interface UploadUrlResponse {
  uploadUrl: string;
  s3Key: string;
  expiresInSeconds: number;
}

export interface WorkshopStateSnapshot {
  workshopName: string;
  isSyntheticData: true;
  orders: Order[];
  workers: Worker[];
  stock: MaterialStock[];
  pendingApprovals: ApprovalCard[];
  resolvedApprovals: ApprovalCard[];
  floorEvents: FloorEventParsed[];
  pkrSavedToday: number;
  pkrAtRisk: number;
  lastUpdated: string;
}

export interface BootstrapRequest {
  chatText?: string | null;
  imageS3Key?: string | null;
  useSampleFixture?: boolean;
}

export interface BootstrapResponse {
  ordersSeeded: number;
  workersSeeded: number;
  stockSeeded: number;
  state: WorkshopStateSnapshot;
}

export interface FloorEventRequest {
  text?: string | null;
  audioS3Key?: string | null;
  imageS3Key?: string | null;
  station: ProductionStage;
  submittedBy: string;
}

export interface FloorEventResponse {
  parsedEvent: FloorEventParsed;
  rippleImpact: RippleImpact | null;
  createdApprovals: ApprovalCard[];
  updatedState: WorkshopStateSnapshot;
}

export interface ApprovalDecisionRequest {
  decision: ApprovalDecision;
  editedMessage?: string | null;
  editedPayload?: Record<string, unknown> | null;
  ownerNote?: string | null;
}

export interface ApprovalDecisionResponse {
  approval: ApprovalCard;
  updatedState: WorkshopStateSnapshot;
}

export interface WebSocketDelta {
  type: WebSocketEventType;
  timestamp: string;
  payload: Record<string, unknown>;
}
