"""Karkhana Pulse FastAPI Application — Locked 6-Route Contract + Reset + Health.

Wire Contract:
    - All responses serialize in strict `camelCase` via `response_model_by_alias=True`.
    - `InternalApprovalRecord.task_token` is strictly isolated server-side and never
      appears in HTTP responses or WebSocket broadcasts.
    - `POST /api/floor-event` executes the 5-node LangGraph 1.x workflow while
      keeping Phase 1 pure-Python deterministic engines as the sole math truth.
"""

from __future__ import annotations

import re
from datetime import datetime
from pathlib import Path
from typing import Any
from uuid import uuid4

from fastapi import FastAPI, HTTPException, Request, Response, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from agents.app.config import Settings, settings as default_settings
from agents.app.graph.bootstrap_parser import BedrockBootstrapParser
from agents.app.graph.intake_agent import IntakeAgent
from agents.app.graph.recovery_agent import RecoveryCommsAgent
from agents.app.graph.workflow import (
    FloorWorkflowDeps,
    compile_floor_workflow,
    run_floor_workflow,
)
from agents.app.services.aws_hitl_bridge import StepFunctionsHitlBridge
from agents.app.services.aws_state_repo import DynamoDbWorkshopStateRepo
from agents.app.services.bedrock_client import BedrockClient
from agents.app.services.cash_advance_service import record_cash_advance
from agents.app.services.daily_chat_service import (
    commit_daily_chat_entry,
    parse_daily_chat_message,
)
from agents.app.services.fallback_parser import (
    BootstrapParser,
    DeterministicLocalParser,
    FloorEventParser,
)
from agents.app.services.hitl_bridge import (
    ApprovalAlreadyResolvedError,
    ApprovalNotFoundError,
    ApprovalTokenMissingError,
    HitlBridge,
    LocalHitlBridge,
)
from agents.app.services.media_loader import (
    InvalidMediaKeyError,
    MediaLoader,
    guess_content_type,
    sanitize_s3_key,
)
from agents.app.services.rekognition_attendance import (
    clock_worker_with_selfie,
    enroll_employee_with_photos,
    enroll_worker_face,
)
from agents.app.services.state_repo import (
    LocalWorkshopStateRepo,
    PKT,
    WorkshopStateRepo,
)
from agents.app.services.stt_service import (
    SpeechToTextService,
    create_stt_service,
)
from agents.app.services.supplier_bill_service import process_supplier_bill
from agents.app.services.ws_manager import ConnectionManager
from contracts.schemas import (
    ApprovalDecisionRequest,
    ApprovalDecisionResponse,
    AttendanceClockRequest,
    AttendanceClockResponse,
    AttendanceEnrollRequest,
    AttendanceEnrollResponse,
    BootstrapRequest,
    BootstrapResponse,
    CashAdvanceRequest,
    CashAdvanceResponse,
    DailyChatCommitRequest,
    DailyChatCommitResponse,
    DailyChatParseRequest,
    DailyChatParseResponse,
    FloorEventRequest,
    FloorEventResponse,
    SupplierBillRequest,
    SupplierBillResponse,
    UploadUrlRequest,
    UploadUrlResponse,
    WebSocketEventType,
    WorkshopStateSnapshot,
)

SAFE_FILENAME_RE = re.compile(r"[^a-zA-Z0-9._-]+")


def _sanitize_filename(filename: str) -> str:
    base = Path(filename).name
    cleaned = SAFE_FILENAME_RE.sub("_", base).strip("._")
    return cleaned or "upload.bin"


def is_aws_storage_ready(cfg: Settings) -> bool:
    """Return True when all required AWS Storage & Step Functions env vars are populated."""
    required = (
        cfg.S3_MEDIA_BUCKET,
        cfg.DDB_ORDERS_TABLE,
        cfg.DDB_WORKERS_STOCK_TABLE,
        cfg.DDB_FLOOR_EVENTS_TABLE,
        cfg.DDB_APPROVALS_TABLE,
        cfg.STEP_FUNCTIONS_HITL_ARN,
    )
    return all(bool(val and val.strip()) for val in required)


def create_app(
    app_settings: Settings | None = None,
    state_repo: WorkshopStateRepo | None = None,
    floor_parser: FloorEventParser | None = None,
    bootstrap_parser: BootstrapParser | None = None,
    media_loader: MediaLoader | None = None,
    stt_service: SpeechToTextService | None = None,
    bedrock_client: BedrockClient | None = None,
    intake_agent: IntakeAgent | None = None,
    recovery_agent: RecoveryCommsAgent | None = None,
    hitl_bridge: HitlBridge | None = None,
    dynamodb_resource: Any | None = None,
    sfn_client: Any | None = None,
) -> FastAPI:
    """Create and configure the Karkhana Pulse FastAPI application."""
    cfg = app_settings or default_settings
    if state_repo is not None:
        repo: WorkshopStateRepo = state_repo
    elif cfg.STORAGE_MODE == "aws":
        repo = DynamoDbWorkshopStateRepo(
            app_settings=cfg,
            dynamodb_resource=dynamodb_resource,
            seed_file_path=cfg.SEED_FILE_PATH,
        )
    else:
        repo = LocalWorkshopStateRepo(seed_file_path=cfg.SEED_FILE_PATH)

    default_local_parser = DeterministicLocalParser()
    f_parser: FloorEventParser = floor_parser or default_local_parser
    loader = media_loader or MediaLoader(app_settings=cfg)
    stt = stt_service or create_stt_service(app_settings=cfg, media_loader=loader)
    bedrock = bedrock_client or BedrockClient(app_settings=cfg)

    intake = intake_agent or IntakeAgent(
        app_settings=cfg,
        bedrock_client=bedrock,
        fallback_parser=f_parser,
    )
    recovery = recovery_agent or RecoveryCommsAgent(
        app_settings=cfg,
        bedrock_client=bedrock,
    )
    b_parser: BootstrapParser = bootstrap_parser or BedrockBootstrapParser(
        app_settings=cfg,
        bedrock_client=bedrock,
        media_loader=loader,
        fallback_parser=default_local_parser,
    )

    if hitl_bridge is not None:
        bridge: HitlBridge = hitl_bridge
    elif cfg.STORAGE_MODE == "aws":
        bridge = StepFunctionsHitlBridge(
            state_repo=repo,
            app_settings=cfg,
            sfn_client=sfn_client,
        )
    else:
        bridge = LocalHitlBridge(repo)
    ws_manager = ConnectionManager()

    workflow_deps = FloorWorkflowDeps(
        state_repo=repo,
        hitl_bridge=bridge,
        media_loader=loader,
        stt_service=stt,
        intake_agent=intake,
        recovery_agent=recovery,
        app_settings=cfg,
    )
    compiled_floor_graph = compile_floor_workflow(workflow_deps)

    api = FastAPI(
        title="Karkhana Pulse API",
        version="2.0.0-phase2",
        description=(
            "WhatsApp-native Digital Production Twin & AI Floor Manager "
            "(Phase 2 LangGraph 1.x Multi-Agent Workflow + Bedrock Nova 2 Lite)"
        ),
    )

    api.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # Expose components on app.state for clean testability and DI
    api.state.settings = cfg
    api.state.repo = repo
    api.state.hitl_bridge = bridge
    api.state.ws_manager = ws_manager
    api.state.media_loader = loader
    api.state.stt_service = stt
    api.state.bedrock_client = bedrock
    api.state.floor_parser = f_parser
    api.state.intake_agent = intake
    api.state.recovery_agent = recovery
    api.state.bootstrap_parser = b_parser
    api.state.workflow_deps = workflow_deps
    api.state.compiled_floor_graph = compiled_floor_graph

    # -----------------------------------------------------------------------
    # 1. Health Check
    # -----------------------------------------------------------------------
    @api.get("/health")
    async def health_check() -> dict[str, Any]:
        return {
            "status": "ok",
            "storageMode": cfg.STORAGE_MODE,
            "llmMode": cfg.LLM_MODE,
            "sttMode": cfg.STT_MODE,
            "awsRegion": cfg.AWS_REGION,
            "bedrockModelId": cfg.BEDROCK_MODEL_ID,
            "bedrockAudioModelId": cfg.BEDROCK_AUDIO_MODEL_ID,
            "awsReady": is_aws_storage_ready(cfg),
            "isSyntheticData": True,
        }

    # -----------------------------------------------------------------------
    # 2. Pre-Signed Upload URL (+ Local Dev Upload Receiver & Preview)
    # -----------------------------------------------------------------------
    @api.post(
        "/api/upload-url",
        response_model=UploadUrlResponse,
        response_model_by_alias=True,
    )
    async def create_upload_url(req: UploadUrlRequest) -> UploadUrlResponse:
        safe_name = _sanitize_filename(req.filename)
        date_stamp = datetime.now(PKT).strftime("%Y%m%d")
        s3_key = f"uploads/{req.media_type}/{date_stamp}-{uuid4().hex[:8]}-{safe_name}"
        upload_url = loader.create_presigned_put_url(
            s3_key=s3_key,
            content_type=req.content_type,
            expires_in_seconds=300,
        )
        return UploadUrlResponse(
            upload_url=upload_url,
            s3_key=s3_key,
            expires_in_seconds=300,
        )

    @api.put("/api/local-upload/{s3_key:path}")
    async def receive_local_upload(s3_key: str, request: Request) -> JSONResponse:
        try:
            safe_key = sanitize_s3_key(s3_key)
        except InvalidMediaKeyError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        body = await request.body()
        content_type = request.headers.get("content-type")
        loader.save_bytes(safe_key, body, content_type=content_type)
        preview_url = loader.get_preview_url(safe_key)
        return JSONResponse(
            status_code=200,
            content={
                "status": "uploaded",
                "s3Key": safe_key,
                "sizeBytes": len(body),
                "previewUrl": preview_url,
            },
        )

    @api.get("/api/local-media/{s3_key:path}")
    async def serve_local_media(s3_key: str) -> Response:
        try:
            safe_key = sanitize_s3_key(s3_key)
        except InvalidMediaKeyError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        raw_bytes = loader.load_bytes(safe_key)
        if raw_bytes is None:
            raise HTTPException(status_code=404, detail="Media asset not found.")
        return Response(
            content=raw_bytes,
            media_type=guess_content_type(safe_key, raw_bytes),
        )

    # -----------------------------------------------------------------------
    # 3. Day-0 Digital Twin Bootstrap
    # -----------------------------------------------------------------------
    @api.post(
        "/api/bootstrap",
        response_model=BootstrapResponse,
        response_model_by_alias=True,
    )
    async def bootstrap_workshop(req: BootstrapRequest) -> BootstrapResponse:
        if isinstance(repo, (LocalWorkshopStateRepo, DynamoDbWorkshopStateRepo)):
            base_seed = repo.load_seed_snapshot()
        else:
            base_seed = repo.reset_to_seed()

        try:
            bootstrapped = b_parser.parse(req, base_seed)
        except InvalidMediaKeyError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        saved_state = repo.save_snapshot(bootstrapped)

        await ws_manager.broadcast(
            WebSocketEventType.WORKSHOP_RESET,
            {
                "reason": "bootstrap",
                "ordersSeeded": len(saved_state.orders),
                "workersSeeded": len(saved_state.workers),
                "stockSeeded": len(saved_state.stock),
            },
        )

        return BootstrapResponse(
            orders_seeded=len(saved_state.orders),
            workers_seeded=len(saved_state.workers),
            stock_seeded=len(saved_state.stock),
            state=saved_state,
        )

    # -----------------------------------------------------------------------
    # 4. Floor Event Ingestion (5-Node LangGraph Workflow)
    # -----------------------------------------------------------------------
    @api.post(
        "/api/floor-event",
        response_model=FloorEventResponse,
        response_model_by_alias=True,
    )
    async def ingest_floor_event(req: FloorEventRequest) -> FloorEventResponse:
        has_text = bool(req.text and req.text.strip())
        has_audio = bool(req.audio_s3_key and req.audio_s3_key.strip())
        has_image = bool(req.image_s3_key and req.image_s3_key.strip())
        if not has_text and not has_audio and not has_image:
            raise HTTPException(
                status_code=400,
                detail="Floor update cannot be empty. Provide at least one of text, audioS3Key, or imageS3Key.",
            )

        normalized_req = req.model_copy(
            update={
                "audio_s3_key": req.audio_s3_key.strip() if has_audio else None,
                "image_s3_key": req.image_s3_key.strip() if has_image else None,
            }
        )

        try:
            result = run_floor_workflow(
                normalized_req,
                workflow_deps,
                compiled_graph=compiled_floor_graph,
            )
        except InvalidMediaKeyError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        parsed_event = result.parsed_event
        updated_state = result.updated_state
        stock_res = result.stock_result
        created_public_cards = result.created_approvals

        # Broadcast real-time camelCase WebSocket deltas
        await ws_manager.broadcast(
            WebSocketEventType.FLOOR_EVENT_LOGGED,
            parsed_event.model_dump(by_alias=True, mode="json"),
        )

        orders_by_code = {o.order_code: o for o in updated_state.orders}
        for code in result.mutated_order_codes:
            order_obj = orders_by_code.get(code)
            if order_obj is not None:
                await ws_manager.broadcast(
                    WebSocketEventType.ORDER_UPDATED,
                    order_obj.model_dump(by_alias=True, mode="json"),
                )

        if stock_res.sku and stock_res.deducted_qty > 0.0:
            stock_obj = next(
                (s for s in updated_state.stock if s.sku == stock_res.sku),
                None,
            )
            if stock_obj is not None:
                await ws_manager.broadcast(
                    WebSocketEventType.STOCK_UPDATED,
                    stock_obj.model_dump(by_alias=True, mode="json"),
                )

        workers_by_id = {w.worker_id: w for w in updated_state.workers}
        for wid in result.mutated_worker_ids:
            worker_obj = workers_by_id.get(wid)
            if worker_obj is not None:
                await ws_manager.broadcast(
                    WebSocketEventType.WAGE_UPDATED,
                    worker_obj.model_dump(by_alias=True, mode="json"),
                )

        for public_card in created_public_cards:
            await ws_manager.broadcast(
                WebSocketEventType.APPROVAL_CREATED,
                public_card.model_dump(by_alias=True, mode="json"),
            )

        return result.to_response()

    # -----------------------------------------------------------------------
    # 5. Full State Snapshot
    # -----------------------------------------------------------------------
    @api.get(
        "/api/state",
        response_model=WorkshopStateSnapshot,
        response_model_by_alias=True,
    )
    async def get_workshop_state() -> WorkshopStateSnapshot:
        return repo.get_snapshot()

    # -----------------------------------------------------------------------
    # 6. Owner HITL Approval Decision
    # -----------------------------------------------------------------------
    @api.post(
        "/api/approvals/{approval_id}/decision",
        response_model=ApprovalDecisionResponse,
        response_model_by_alias=True,
    )
    async def decide_approval(
        approval_id: str,
        req: ApprovalDecisionRequest,
    ) -> ApprovalDecisionResponse:
        try:
            public_card, updated_state, exec_res = bridge.resolve_approval_detailed(
                approval_id, req
            )
        except ApprovalNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except (ApprovalAlreadyResolvedError, ApprovalTokenMissingError) as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc

        await ws_manager.broadcast(
            WebSocketEventType.APPROVAL_RESOLVED,
            public_card.model_dump(by_alias=True, mode="json"),
        )

        orders_by_code = {o.order_code: o for o in updated_state.orders}
        for code in exec_res.mutated_order_codes:
            order_obj = orders_by_code.get(code)
            if order_obj is not None:
                await ws_manager.broadcast(
                    WebSocketEventType.ORDER_UPDATED,
                    order_obj.model_dump(by_alias=True, mode="json"),
                )

        workers_by_id = {w.worker_id: w for w in updated_state.workers}
        for wid in exec_res.mutated_worker_ids:
            worker_obj = workers_by_id.get(wid)
            if worker_obj is not None:
                await ws_manager.broadcast(
                    WebSocketEventType.WAGE_UPDATED,
                    worker_obj.model_dump(by_alias=True, mode="json"),
                )

        stock_by_sku = {s.sku: s for s in updated_state.stock}
        for sku in exec_res.mutated_skus:
            stock_obj = stock_by_sku.get(sku)
            if stock_obj is not None:
                await ws_manager.broadcast(
                    WebSocketEventType.STOCK_UPDATED,
                    stock_obj.model_dump(by_alias=True, mode="json"),
                )

        return ApprovalDecisionResponse(
            approval=public_card,
            updated_state=updated_state,
        )

    # -----------------------------------------------------------------------
    # 7B. Supplier Bill OCR + Price-Creep Alerts
    # -----------------------------------------------------------------------
    @api.post(
        "/api/supplier-bill",
        response_model=SupplierBillResponse,
        response_model_by_alias=True,
    )
    async def ingest_supplier_bill(req: SupplierBillRequest) -> SupplierBillResponse:
        snapshot = repo.get_snapshot()
        try:
            vendor_name, items_processed, alerts, mutated_skus = process_supplier_bill(
                req=req,
                snapshot=snapshot,
                app_settings=cfg,
                media_loader=loader,
                bedrock_client=bedrock,
            )
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

        updated_state = repo.save_snapshot(snapshot)
        stock_by_sku = {s.sku: s for s in updated_state.stock}
        for sku in mutated_skus:
            if sku in stock_by_sku:
                await ws_manager.broadcast(
                    WebSocketEventType.STOCK_UPDATED,
                    stock_by_sku[sku].model_dump(by_alias=True, mode="json"),
                )
        return SupplierBillResponse(
            vendor_name=vendor_name,
            items_processed=items_processed,
            price_creep_alerts=alerts,
            updated_state=updated_state,
        )

    # -----------------------------------------------------------------------
    # 7C. Selfie Shift Attendance (AWS Rekognition + Browser GPS Geofence)
    # -----------------------------------------------------------------------
    @api.post(
        "/api/attendance/enroll",
        response_model=AttendanceEnrollResponse,
        response_model_by_alias=True,
    )
    async def enroll_attendance_face(req: AttendanceEnrollRequest) -> AttendanceEnrollResponse:
        snapshot = repo.get_snapshot()

        # Gather 1..N photo keys (supports 3-photo registration and legacy single-photo)
        keys = [k for k in (req.image_s3_keys or []) if k and k.strip()]
        if not keys and req.image_s3_key:
            keys = [req.image_s3_key.strip()]
        if not keys:
            raise HTTPException(
                status_code=400,
                detail="Please capture camera photos before enrolling the employee.",
            )

        photo_pairs: list[tuple[str, bytes]] = []
        for idx, s3_key in enumerate(keys, start=1):
            img_bytes = loader.load_bytes(s3_key)
            if not img_bytes:
                raise HTTPException(
                    status_code=400,
                    detail=f"Could not load captured photo {idx} ({s3_key}).",
                )
            photo_pairs.append((s3_key, img_bytes))

        try:
            worker, face_ids, collection_id, metadata_s3_key = enroll_employee_with_photos(
                req=req,
                photo_pairs=photo_pairs,
                snapshot=snapshot,
                app_settings=cfg,
            )
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

        updated_state = repo.save_snapshot(snapshot)
        await ws_manager.broadcast(
            WebSocketEventType.WAGE_UPDATED,
            worker.model_dump(by_alias=True, mode="json"),
        )
        return AttendanceEnrollResponse(
            worker=worker,
            face_id=face_ids[0],
            face_ids=face_ids,
            photos_indexed=len(face_ids),
            metadata_s3_key=metadata_s3_key,
            rekognition_collection=collection_id,
            updated_state=updated_state,
        )

    @api.post(
        "/api/attendance/clock",
        response_model=AttendanceClockResponse,
        response_model_by_alias=True,
    )
    async def clock_attendance_selfie(req: AttendanceClockRequest) -> AttendanceClockResponse:
        image_bytes = loader.load_bytes(req.image_s3_key)
        if not image_bytes:
            raise HTTPException(status_code=400, detail="Could not load uploaded selfie image.")

        snapshot = repo.get_snapshot()
        try:
            log, worker = clock_worker_with_selfie(
                req=req,
                image_bytes=image_bytes,
                snapshot=snapshot,
                app_settings=cfg,
            )
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

        updated_state = repo.save_snapshot(snapshot)
        await ws_manager.broadcast(
            WebSocketEventType.WAGE_UPDATED,
            worker.model_dump(by_alias=True, mode="json"),
        )
        return AttendanceClockResponse(
            log=log,
            worker=worker,
            updated_state=updated_state,
        )

    # -----------------------------------------------------------------------
    # 7D. Chat for Cash Advances (Payroll Deduction)
    # -----------------------------------------------------------------------
    @api.post(
        "/api/payroll/advance",
        response_model=CashAdvanceResponse,
        response_model_by_alias=True,
    )
    async def create_cash_advance(req: CashAdvanceRequest) -> CashAdvanceResponse:
        snapshot = repo.get_snapshot()
        try:
            advance, worker, net_payable = record_cash_advance(req, snapshot)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

        updated_state = repo.save_snapshot(snapshot)
        await ws_manager.broadcast(
            WebSocketEventType.WAGE_UPDATED,
            worker.model_dump(by_alias=True, mode="json"),
        )
        return CashAdvanceResponse(
            advance=advance,
            worker=worker,
            net_payable_pkr=net_payable,
            updated_state=updated_state,
        )

    # -----------------------------------------------------------------------
    # 7E. Daily Chat Co-Pilot (Confirm / Edit / Cancel Ledger + Q&A + WhatsApp)
    # -----------------------------------------------------------------------
    @api.post(
        "/api/daily-chat/parse",
        response_model=DailyChatParseResponse,
        response_model_by_alias=True,
    )
    async def daily_chat_parse(req: DailyChatParseRequest) -> DailyChatParseResponse:
        snapshot = repo.get_snapshot()
        transcript: str | None = None
        effective_text = (req.text or "").strip()

        if req.audio_s3_key:
            try:
                transcript = stt.transcribe(req.audio_s3_key)
                if transcript and not effective_text:
                    effective_text = transcript
            except Exception as exc:
                raise HTTPException(
                    status_code=422,
                    detail=f"Voice transcription failed: {exc}",
                ) from exc

        if not effective_text:
            raise HTTPException(
                status_code=422,
                detail="Please type or record a voice message in English or Roman Urdu.",
            )

        try:
            return parse_daily_chat_message(
                text=effective_text,
                snapshot=snapshot,
                app_settings=cfg,
                bedrock_client=bedrock,
                language=req.language,
                transcript=transcript,
                history=req.history,
            )
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

    @api.post(
        "/api/daily-chat/commit",
        response_model=DailyChatCommitResponse,
        response_model_by_alias=True,
    )
    async def daily_chat_commit(req: DailyChatCommitRequest) -> DailyChatCommitResponse:
        snapshot = repo.get_snapshot()
        try:
            entry, reply_text, wa_actions = commit_daily_chat_entry(req, snapshot)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

        updated_state = repo.save_snapshot(snapshot)
        await ws_manager.broadcast(
            WebSocketEventType.WAGE_UPDATED,
            entry.model_dump(by_alias=True, mode="json"),
        )
        return DailyChatCommitResponse(
            entry=entry,
            reply_text=reply_text,
            whatsapp_actions=wa_actions,
            updated_state=updated_state,
        )

    # -----------------------------------------------------------------------
    # 7. Demo Reset
    # -----------------------------------------------------------------------
    @api.post(
        "/api/reset-demo",
        response_model=WorkshopStateSnapshot,
        response_model_by_alias=True,
    )
    async def reset_demo() -> WorkshopStateSnapshot:
        snapshot = repo.reset_to_seed()
        await ws_manager.broadcast(
            WebSocketEventType.WORKSHOP_RESET,
            {
                "reason": "reset-demo",
                "ordersCount": len(snapshot.orders),
                "pkrSavedToday": snapshot.pkr_saved_today,
                "pkrAtRisk": snapshot.pkr_at_risk,
            },
        )
        return snapshot

    # -----------------------------------------------------------------------
    # 8. Live WebSocket Channel
    # -----------------------------------------------------------------------
    @api.websocket("/ws/live")
    async def websocket_live(websocket: WebSocket) -> None:
        await ws_manager.connect(websocket)
        try:
            while True:
                # Keep connection alive until client disconnects (ignore ping text)
                await websocket.receive_text()
        except WebSocketDisconnect:
            pass
        finally:
            await ws_manager.disconnect(websocket)

    return api


app = create_app()
