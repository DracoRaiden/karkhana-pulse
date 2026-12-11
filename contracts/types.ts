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
  faceEnrolled?: boolean;
  faceId?: string | null;
  faceIds?: string[];
  enrolledPhotoS3Keys?: string[];
  enrolledAtIso?: string | null;
  attendanceStatus?: "CLOCKED_OUT" | "CLOCKED_IN";
  lastClockInIso?: string | null;
  lastClockOutIso?: string | null;
  hoursWorkedToday?: number;
  overtimeHoursToday?: number;
  shiftWagePkr?: number;
  cashAdvancesPkr?: number;
  lastGpsVerified?: boolean | null;
  lastGpsDistanceM?: number | null;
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
  previousUnitCostPkr?: number | null;
  lastPriceChangePct?: number;
  priceCreepAlert?: boolean;
  lastBillVendor?: string | null;
  lastBillAt?: string | null;
}

export interface PriceCreepAlert {
  alertId: string;
  sku: string;
  itemName: string;
  vendorName: string;
  unit: string;
  previousUnitPricePkr: number;
  newUnitPricePkr: number;
  priceChangePct: number;
  qtyReceived: number;
  message: string;
  createdAt: string;
}

export interface SupplierBillLineItem {
  name: string;
  matchedSku: string | null;
  qty: number;
  unit: string;
  unitPricePkr: number;
  previousUnitPricePkr: number | null;
  priceChangePct: number;
  priceCreepTriggered: boolean;
}

export interface AttendanceLog {
  logId: string;
  workerId: string;
  workerName: string;
  action: "CLOCK_IN" | "CLOCK_OUT";
  timestamp: string;
  faceConfidence: number;
  rekognitionVerified: boolean;
  gpsVerified: boolean;
  gpsDistanceM: number | null;
  latitude: number | null;
  longitude: number | null;
  shiftHours: number;
  overtimeHours: number;
  wageEarnedPkr: number;
  notes: string;
}

export interface CashAdvanceRecord {
  advanceId: string;
  workerId: string;
  workerName: string;
  amountPkr: number;
  note: string;
  createdAt: string;
}

export type LedgerEntryType =
  | "CREDIT_SALE"
  | "CASH_SALE"
  | "EXPENSE"
  | "PAYMENT_RECEIVED"
  | "WORKER_ADVANCE";

export interface LedgerEntry {
  entryId: string;
  entryType: LedgerEntryType;
  partyName: string;
  amountPkr: number;
  category: string;
  itemSummary: string;
  orderCode?: string | null;
  workerId?: string | null;
  phoneSynthetic?: string | null;
  note: string;
  createdAt: string;
}

export interface ClientReceivable {
  clientId: string;
  clientName: string;
  balanceDuePkr: number;
  phoneSynthetic: string;
  lastOrderCode?: string | null;
  lastUpdated: string;
}

export interface WhatsAppActionPayload {
  label: string;
  actionType:
    | "INVOICE"
    | "PAYMENT_REMINDER"
    | "PAY_SLIP"
    | "SUPPLIER_PO"
    | "DAILY_SUMMARY";
  recipientName: string;
  phoneSynthetic?: string | null;
  messageText: string;
}

export interface DailyChatProposal {
  proposalId: string;
  entryType: LedgerEntryType;
  partyName: string;
  amountPkr: number;
  category: string;
  itemSummary: string;
  orderCode?: string | null;
  workerId?: string | null;
  phoneSynthetic?: string | null;
  note: string;
  summaryText: string;
  impactPreview: string;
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
  priceCreepAlerts?: PriceCreepAlert[];
  attendanceLogs?: AttendanceLog[];
  cashAdvances?: CashAdvanceRecord[];
  ledgerEntries?: LedgerEntry[];
  clientReceivables?: ClientReceivable[];
  pkrSavedToday: number;
  pkrAtRisk: number;
  lastUpdated: string;
}

export interface SupplierBillRequest {
  imageS3Key?: string | null;
  billText?: string | null;
}

export interface SupplierBillResponse {
  vendorName: string;
  itemsProcessed: SupplierBillLineItem[];
  priceCreepAlerts: PriceCreepAlert[];
  updatedState: WorkshopStateSnapshot;
}

export interface AttendanceEnrollRequest {
  workerId?: string | null;
  name?: string | null;
  role?: string;
  station?: ProductionStage;
  pieceRatePkr?: number;
  overtimeHourlyPkr?: number;
  phoneSynthetic?: string | null;
  imageS3Key?: string | null;
  imageS3Keys?: string[];
}

export interface AttendanceEnrollResponse {
  worker: Worker;
  faceId: string;
  faceIds: string[];
  photosIndexed: number;
  metadataS3Key?: string | null;
  rekognitionCollection: string;
  updatedState: WorkshopStateSnapshot;
}

export interface AttendanceClockRequest {
  imageS3Key: string;
  action?: "AUTO" | "CLOCK_IN" | "CLOCK_OUT";
  latitude?: number | null;
  longitude?: number | null;
  workerIdHint?: string | null;
  simulatedShiftHours?: number | null;
}

export interface AttendanceClockResponse {
  log: AttendanceLog;
  worker: Worker;
  updatedState: WorkshopStateSnapshot;
}

export interface CashAdvanceRequest {
  text?: string | null;
  workerId?: string | null;
  amountPkr?: number | null;
  note?: string | null;
}

export interface CashAdvanceResponse {
  advance: CashAdvanceRecord;
  worker: Worker;
  netPayablePkr: number;
  updatedState: WorkshopStateSnapshot;
}

export interface DailyChatTurn {
  role: "owner" | "copilot";
  text: string;
}

export interface DailyChatParseRequest {
  text?: string | null;
  audioS3Key?: string | null;
  language?: "auto" | "en" | "roman_urdu";
  history?: DailyChatTurn[];
}

export interface DailyChatParseResponse {
  intent: "PROPOSAL" | "QA_ANSWER";
  transcript?: string | null;
  replyText: string;
  spokenText?: string | null;
  modelUsed?: string | null;
  proposal?: DailyChatProposal | null;
  whatsappActions: WhatsAppActionPayload[];
  metrics: Record<string, unknown>;
}

export interface DailyChatCommitRequest {
  entryType: LedgerEntryType;
  partyName: string;
  amountPkr: number;
  category?: string;
  itemSummary?: string;
  orderCode?: string | null;
  workerId?: string | null;
  phoneSynthetic?: string | null;
  note?: string;
}

export interface DailyChatCommitResponse {
  entry: LedgerEntry;
  replyText: string;
  whatsappActions: WhatsAppActionPayload[];
  updatedState: WorkshopStateSnapshot;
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
