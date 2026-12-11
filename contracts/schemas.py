"""Single Source of Truth Pydantic v2 contracts for Karkhana Pulse.

Wire Format Rule:
    All Python attributes use snake_case internally and serialize to strict
    camelCase JSON across HTTP, WebSockets, DynamoDB, and TypeScript via
    CamelModel (alias_generator=to_camel, populate_by_name=True).

Security Rule:
    AWS Step Functions taskToken values are NEVER exposed on public
    ApprovalCard models. Only server-side InternalApprovalRecord carries
    task_token, and InternalApprovalRecord.to_public() strips it explicitly.

Hackathon Compliance Rule:
    All workshop datasets are strictly synthetic (is_synthetic_data: Literal[True])
    and phone numbers must match the synthetic test prefix (+92-300-0000XXX).
"""

from __future__ import annotations

from enum import Enum
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

SYNTHETIC_PHONE_PATTERN = r"^\+92-300-0000\d{3}$"


class CamelModel(BaseModel):
    """Base model enforcing camelCase JSON wire serialization."""

    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        use_enum_values=True,
        extra="ignore",
    )


# ---------------------------------------------------------------------------
# Enums
# ---------------------------------------------------------------------------


class ProductionStage(str, Enum):
    CUTTING = "CUTTING"
    STITCHING = "STITCHING"
    QC = "QC"
    DISPATCH = "DISPATCH"


class OrderStatus(str, Enum):
    ON_TRACK = "ON_TRACK"
    AT_RISK = "AT_RISK"
    DELAYED = "DELAYED"
    COMPLETED = "COMPLETED"


class DefectSeverity(str, Enum):
    NONE = "NONE"
    REWORKABLE = "REWORKABLE"
    SCRAP = "SCRAP"


class ApprovalActionType(str, Enum):
    OVERTIME_REASSIGN = "OVERTIME_REASSIGN"
    SUPPLIER_PO = "SUPPLIER_PO"
    BUYER_DELAY_NOTICE = "BUYER_DELAY_NOTICE"
    WORKER_WAGE_REVIEW = "WORKER_WAGE_REVIEW"


class ApprovalStatus(str, Enum):
    PENDING = "PENDING"
    APPROVED = "APPROVED"
    EDITED_APPROVED = "EDITED_APPROVED"
    REJECTED = "REJECTED"


class ApprovalDecision(str, Enum):
    APPROVE = "APPROVE"
    EDIT_APPROVE = "EDIT_APPROVE"
    REJECT = "REJECT"


class WebSocketEventType(str, Enum):
    ORDER_UPDATED = "ORDER_UPDATED"
    APPROVAL_CREATED = "APPROVAL_CREATED"
    APPROVAL_RESOLVED = "APPROVAL_RESOLVED"
    WAGE_UPDATED = "WAGE_UPDATED"
    STOCK_UPDATED = "STOCK_UPDATED"
    FLOOR_EVENT_LOGGED = "FLOOR_EVENT_LOGGED"
    WORKSHOP_RESET = "WORKSHOP_RESET"


# ---------------------------------------------------------------------------
# Core Domain Models
# ---------------------------------------------------------------------------


class Order(CamelModel):
    order_id: str
    order_code: str
    client_name: str
    product_name: str
    total_qty: int = Field(ge=1)
    completed_qty: int = Field(default=0, ge=0)
    defect_qty: int = Field(default=0, ge=0)
    current_stage: ProductionStage
    status: OrderStatus
    deadline_iso: str
    late_penalty_pkr: int = Field(default=0, ge=0)
    unit_price_pkr: int = Field(default=0, ge=0)
    assigned_worker_ids: list[str] = Field(default_factory=list)
    estimated_hours_remaining: float = Field(default=0.0, ge=0.0)
    notes: str = ""


class Worker(CamelModel):
    """Workshop artisan (Karigar)."""

    worker_id: str
    name: str
    role: str
    station: ProductionStage
    piece_rate_pkr: int = Field(ge=0)
    overtime_hourly_pkr: int = Field(ge=0)
    pieces_completed_today: int = Field(default=0, ge=0)
    accrued_wage_pkr: int = Field(default=0, ge=0)
    pending_rework_hold_pkr: int = Field(default=0, ge=0)
    is_available: bool = True
    phone_synthetic: str = Field(pattern=SYNTHETIC_PHONE_PATTERN)
    # Phase 6: Selfie Attendance (AWS Rekognition + GPS) & Cash Advances
    face_enrolled: bool = False
    face_id: str | None = None
    face_ids: list[str] = Field(default_factory=list)
    enrolled_photo_s3_keys: list[str] = Field(default_factory=list)
    enrolled_at_iso: str | None = None
    attendance_status: Literal["CLOCKED_OUT", "CLOCKED_IN"] = "CLOCKED_OUT"
    last_clock_in_iso: str | None = None
    last_clock_out_iso: str | None = None
    hours_worked_today: float = Field(default=0.0, ge=0.0)
    overtime_hours_today: float = Field(default=0.0, ge=0.0)
    shift_wage_pkr: int = Field(default=0, ge=0)
    cash_advances_pkr: int = Field(default=0, ge=0)
    last_gps_verified: bool | None = None
    last_gps_distance_m: float | None = None


class MaterialStock(CamelModel):
    sku: str
    name: str
    unit: str
    current_qty: float = Field(ge=0.0)
    reorder_threshold: float = Field(ge=0.0)
    unit_cost_pkr: int = Field(ge=0)
    supplier_name: str
    supplier_phone_synthetic: str = Field(pattern=SYNTHETIC_PHONE_PATTERN)
    # Phase 6: Supplier Bill Price-Creep Tracking
    previous_unit_cost_pkr: int | None = None
    last_price_change_pct: float = 0.0
    price_creep_alert: bool = False
    last_bill_vendor: str | None = None
    last_bill_at: str | None = None


class PriceCreepAlert(CamelModel):
    alert_id: str
    sku: str
    item_name: str
    vendor_name: str
    unit: str
    previous_unit_price_pkr: int = Field(ge=0)
    new_unit_price_pkr: int = Field(ge=0)
    price_change_pct: float
    qty_received: float = Field(default=0.0, ge=0.0)
    message: str
    created_at: str


class SupplierBillLineItem(CamelModel):
    name: str
    matched_sku: str | None = None
    qty: float = Field(gt=0.0)
    unit: str = "units"
    unit_price_pkr: int = Field(ge=0)
    previous_unit_price_pkr: int | None = None
    price_change_pct: float = 0.0
    price_creep_triggered: bool = False


class AttendanceLog(CamelModel):
    log_id: str
    worker_id: str
    worker_name: str
    action: Literal["CLOCK_IN", "CLOCK_OUT"]
    timestamp: str
    face_confidence: float = Field(default=0.0, ge=0.0, le=100.0)
    rekognition_verified: bool = False
    gps_verified: bool = False
    gps_distance_m: float | None = None
    latitude: float | None = None
    longitude: float | None = None
    shift_hours: float = Field(default=0.0, ge=0.0)
    overtime_hours: float = Field(default=0.0, ge=0.0)
    wage_earned_pkr: int = Field(default=0, ge=0)
    notes: str = ""


class CashAdvanceRecord(CamelModel):
    advance_id: str
    worker_id: str
    worker_name: str
    amount_pkr: int = Field(gt=0)
    note: str = ""
    created_at: str


class LedgerEntry(CamelModel):
    entry_id: str
    entry_type: Literal[
        "CREDIT_SALE", "CASH_SALE", "EXPENSE", "PAYMENT_RECEIVED", "WORKER_ADVANCE"
    ]
    party_name: str
    amount_pkr: int = Field(gt=0)
    category: str = "General"
    item_summary: str = ""
    order_code: str | None = None
    worker_id: str | None = None
    phone_synthetic: str | None = None
    note: str = ""
    created_at: str


class ClientReceivable(CamelModel):
    client_id: str
    client_name: str
    balance_due_pkr: int = Field(default=0, ge=0)
    phone_synthetic: str = Field(pattern=SYNTHETIC_PHONE_PATTERN)
    last_order_code: str | None = None
    last_updated: str


class WhatsAppActionPayload(CamelModel):
    label: str
    action_type: Literal[
        "INVOICE", "PAYMENT_REMINDER", "PAY_SLIP", "SUPPLIER_PO", "DAILY_SUMMARY"
    ]
    recipient_name: str
    phone_synthetic: str | None = None
    message_text: str


class DailyChatProposal(CamelModel):
    proposal_id: str
    entry_type: Literal[
        "CREDIT_SALE", "CASH_SALE", "EXPENSE", "PAYMENT_RECEIVED", "WORKER_ADVANCE"
    ]
    party_name: str
    amount_pkr: int = Field(gt=0)
    category: str = "General"
    item_summary: str = ""
    order_code: str | None = None
    worker_id: str | None = None
    phone_synthetic: str | None = None
    note: str = ""
    summary_text: str = ""
    impact_preview: str = ""


class DefectAssessment(CamelModel):
    severity: DefectSeverity = DefectSeverity.NONE
    defect_qty: int = Field(default=0, ge=0)
    defect_type: str | None = None
    extra_material_sku: str | None = None
    extra_material_qty: float = Field(default=0.0, ge=0.0)
    image_s3_key: str | None = None
    image_preview_url: str | None = None
    confidence: float = Field(default=0.0, ge=0.0, le=1.0)
    notes: str = ""


class FloorEventParsed(CamelModel):
    event_id: str
    raw_text: str | None = None
    transcript: str | None = None
    station: ProductionStage
    submitted_by: str
    order_code: str | None = None
    stage_from: ProductionStage | None = None
    stage_to: ProductionStage | None = None
    good_qty: int = Field(default=0, ge=0)
    defect_assessment: DefectAssessment | None = None
    worker_name: str | None = None
    machine_down: bool = False
    worker_absent: bool = False
    created_at: str


class RippleImpact(CamelModel):
    primary_order_code: str
    bottleneck_station: ProductionStage
    delay_hours: float = Field(ge=0.0)
    cutoff_breached: bool
    cascaded_order_codes: list[str] = Field(default_factory=list)
    penalty_at_risk_pkr: int = Field(ge=0)
    scrap_material_cost_pkr: int = Field(ge=0)
    total_pkr_at_risk: int = Field(ge=0)
    summary: str


class AuditEntry(CamelModel):
    timestamp: str
    actor: str
    action: str
    details: str


class ApprovalCard(CamelModel):
    """Public/frontend-safe HITL approval card. Never includes Step Functions taskToken."""

    approval_id: str
    action_type: ApprovalActionType
    status: ApprovalStatus = ApprovalStatus.PENDING
    step_function_execution_arn: str | None = None
    order_code: str | None = None
    title: str
    context_summary: str
    fix_cost_pkr: int = Field(default=0, ge=0)
    pkr_protected: int = Field(default=0, ge=0)
    net_pkr_saved: int = 0
    draft_message_en: str
    draft_message_roman_urdu: str
    proposed_payload: dict[str, Any] = Field(default_factory=dict)
    image_preview_url: str | None = None
    created_at: str
    resolved_at: str | None = None
    audit_trail: list[AuditEntry] = Field(default_factory=list)


class InternalApprovalRecord(ApprovalCard):
    """Server-side-only approval record holding the Step Functions waitForTaskToken secret."""

    task_token: str | None = None

    def to_public(self) -> ApprovalCard:
        """Project to a frontend-safe ApprovalCard with task_token stripped."""
        data = self.model_dump(exclude={"task_token"})
        return ApprovalCard.model_validate(data)


# ---------------------------------------------------------------------------
# API Request / Response & WebSocket Models (Locked 6-Route Contract + Reset)
# ---------------------------------------------------------------------------


class UploadUrlRequest(CamelModel):
    filename: str
    content_type: str
    media_type: Literal["audio", "image", "chat_export"]


class UploadUrlResponse(CamelModel):
    upload_url: str
    s3_key: str
    expires_in_seconds: int = Field(default=300, gt=0)


class WorkshopStateSnapshot(CamelModel):
    workshop_name: str
    is_synthetic_data: Literal[True] = True
    orders: list[Order] = Field(default_factory=list)
    workers: list[Worker] = Field(default_factory=list)
    stock: list[MaterialStock] = Field(default_factory=list)
    pending_approvals: list[ApprovalCard] = Field(default_factory=list)
    resolved_approvals: list[ApprovalCard] = Field(default_factory=list)
    floor_events: list[FloorEventParsed] = Field(default_factory=list)
    price_creep_alerts: list[PriceCreepAlert] = Field(default_factory=list)
    attendance_logs: list[AttendanceLog] = Field(default_factory=list)
    cash_advances: list[CashAdvanceRecord] = Field(default_factory=list)
    ledger_entries: list[LedgerEntry] = Field(default_factory=list)
    client_receivables: list[ClientReceivable] = Field(default_factory=list)
    pkr_saved_today: int = Field(default=0, ge=0)
    pkr_at_risk: int = Field(default=0, ge=0)
    last_updated: str


class SupplierBillRequest(CamelModel):
    image_s3_key: str | None = None
    bill_text: str | None = None


class SupplierBillResponse(CamelModel):
    vendor_name: str
    items_processed: list[SupplierBillLineItem] = Field(default_factory=list)
    price_creep_alerts: list[PriceCreepAlert] = Field(default_factory=list)
    updated_state: WorkshopStateSnapshot


class AttendanceEnrollRequest(CamelModel):
    worker_id: str | None = None
    name: str | None = None
    role: str = "Karigar"
    station: ProductionStage = ProductionStage.STITCHING
    piece_rate_pkr: int = Field(default=85, ge=0)
    overtime_hourly_pkr: int = Field(default=400, ge=0)
    phone_synthetic: str | None = None
    image_s3_key: str | None = None
    image_s3_keys: list[str] = Field(default_factory=list)


class AttendanceEnrollResponse(CamelModel):
    worker: Worker
    face_id: str
    face_ids: list[str] = Field(default_factory=list)
    photos_indexed: int = Field(default=1, ge=1)
    metadata_s3_key: str | None = None
    rekognition_collection: str
    updated_state: WorkshopStateSnapshot


class AttendanceClockRequest(CamelModel):
    image_s3_key: str
    action: Literal["AUTO", "CLOCK_IN", "CLOCK_OUT"] = "AUTO"
    latitude: float | None = None
    longitude: float | None = None
    worker_id_hint: str | None = None
    simulated_shift_hours: float | None = Field(default=None, ge=0.0, le=24.0)


class AttendanceClockResponse(CamelModel):
    log: AttendanceLog
    worker: Worker
    updated_state: WorkshopStateSnapshot


class CashAdvanceRequest(CamelModel):
    text: str | None = None
    worker_id: str | None = None
    amount_pkr: int | None = Field(default=None, gt=0)
    note: str | None = None


class CashAdvanceResponse(CamelModel):
    advance: CashAdvanceRecord
    worker: Worker
    net_payable_pkr: int = Field(ge=0)
    updated_state: WorkshopStateSnapshot


class DailyChatTurn(CamelModel):
    role: Literal["owner", "copilot"]
    text: str


class DailyChatParseRequest(CamelModel):
    text: str | None = None
    audio_s3_key: str | None = None
    language: Literal["auto", "en", "roman_urdu"] = "auto"
    history: list[DailyChatTurn] = Field(default_factory=list)


class DailyChatParseResponse(CamelModel):
    intent: Literal["PROPOSAL", "QA_ANSWER"]
    transcript: str | None = None
    reply_text: str
    spoken_text: str | None = None
    model_used: str | None = None
    proposal: DailyChatProposal | None = None
    whatsapp_actions: list[WhatsAppActionPayload] = Field(default_factory=list)
    metrics: dict[str, Any] = Field(default_factory=dict)


class DailyChatCommitRequest(CamelModel):
    entry_type: Literal[
        "CREDIT_SALE", "CASH_SALE", "EXPENSE", "PAYMENT_RECEIVED", "WORKER_ADVANCE"
    ]
    party_name: str
    amount_pkr: int = Field(gt=0)
    category: str = "General"
    item_summary: str = ""
    order_code: str | None = None
    worker_id: str | None = None
    phone_synthetic: str | None = None
    note: str = ""


class DailyChatCommitResponse(CamelModel):
    entry: LedgerEntry
    reply_text: str
    whatsapp_actions: list[WhatsAppActionPayload] = Field(default_factory=list)
    updated_state: WorkshopStateSnapshot


class BootstrapRequest(CamelModel):
    chat_text: str | None = None
    image_s3_key: str | None = None
    use_sample_fixture: bool = False


class BootstrapResponse(CamelModel):
    orders_seeded: int = Field(ge=0)
    workers_seeded: int = Field(ge=0)
    stock_seeded: int = Field(ge=0)
    state: WorkshopStateSnapshot


class FloorEventRequest(CamelModel):
    text: str | None = None
    audio_s3_key: str | None = None
    image_s3_key: str | None = None
    station: ProductionStage
    submitted_by: str


class FloorEventResponse(CamelModel):
    parsed_event: FloorEventParsed
    ripple_impact: RippleImpact | None = None
    created_approvals: list[ApprovalCard] = Field(default_factory=list)
    updated_state: WorkshopStateSnapshot


class ApprovalDecisionRequest(CamelModel):
    decision: ApprovalDecision
    edited_message: str | None = None
    edited_payload: dict[str, Any] | None = None
    owner_note: str | None = None


class ApprovalDecisionResponse(CamelModel):
    approval: ApprovalCard
    updated_state: WorkshopStateSnapshot


class WebSocketDelta(CamelModel):
    type: WebSocketEventType
    timestamp: str
    payload: dict[str, Any] = Field(default_factory=dict)
