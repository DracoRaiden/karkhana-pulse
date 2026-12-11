"""Karkhana Pulse FastAPI Application — Locked 6-Route Contract + Reset + Health.

Wire Contract:
    - All responses serialize in strict `camelCase` via `response_model_by_alias=True`.
    - `InternalApprovalRecord.task_token` is strictly isolated server-side and never
      appears in HTTP responses or WebSocket broadcasts.
"""

from __future__ import annotations

import re
from datetime import datetime
from pathlib import Path
from typing import Any
from uuid import uuid4

from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from agents.app.config import Settings, settings as default_settings
from agents.app.engines.profit_shield import generate_recovery_proposals
from agents.app.engines.ripple_engine import (
    apply_ripple_impact,
    calculate_ripple_impact,
)
from agents.app.engines.wage_stock_engine import (
    apply_defect_and_stock_deduction,
    apply_production_progress,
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
    LocalHitlBridge,
)
from agents.app.services.state_repo import (
    LocalWorkshopStateRepo,
    PKT,
    WorkshopStateRepo,
    now_pkt_iso,
)
from agents.app.services.ws_manager import ConnectionManager
from contracts.schemas import (
    ApprovalCard,
    ApprovalDecisionRequest,
    ApprovalDecisionResponse,
    BootstrapRequest,
    BootstrapResponse,
    FloorEventRequest,
    FloorEventResponse,
    RippleImpact,
    UploadUrlRequest,
    UploadUrlResponse,
    WebSocketEventType,
    WorkshopStateSnapshot,
)

SAFE_FILENAME_RE = re.compile(r"[^a-zA-Z0-9._-]+")
MAX_LOCAL_UPLOADS = 100


def _sanitize_filename(filename: str) -> str:
    base = Path(filename).name
    cleaned = SAFE_FILENAME_RE.sub("_", base).strip("._")
    return cleaned or "upload.bin"


def create_app(
    app_settings: Settings | None = None,
    state_repo: WorkshopStateRepo | None = None,
    floor_parser: FloorEventParser | None = None,
    bootstrap_parser: BootstrapParser | None = None,
) -> FastAPI:
    """Create and configure the Karkhana Pulse FastAPI application."""
    cfg = app_settings or default_settings
    repo = state_repo or LocalWorkshopStateRepo(seed_file_path=cfg.SEED_FILE_PATH)
    default_parser = DeterministicLocalParser()
    f_parser: FloorEventParser = floor_parser or default_parser
    b_parser: BootstrapParser = bootstrap_parser or default_parser
    hitl_bridge = LocalHitlBridge(repo)
    ws_manager = ConnectionManager()
    local_uploads: dict[str, bytes] = {}

    api = FastAPI(
        title="Karkhana Pulse API",
        version="1.0.0-phase1",
        description=(
            "WhatsApp-native Digital Production Twin & AI Floor Manager "
            "(Phase 1 Deterministic Engines & Local HITL Harness)"
        ),
    )

    api.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # Expose components on app.state for clean testability and Phase 2 DI
    api.state.settings = cfg
    api.state.repo = repo
    api.state.hitl_bridge = hitl_bridge
    api.state.ws_manager = ws_manager
    api.state.floor_parser = f_parser
    api.state.bootstrap_parser = b_parser
    api.state.local_uploads = local_uploads

    # -----------------------------------------------------------------------
    # 1. Health Check
    # -----------------------------------------------------------------------
    @api.get("/health")
    async def health_check() -> dict[str, Any]:
        return {
            "status": "ok",
            "storageMode": cfg.STORAGE_MODE,
            "isSyntheticData": True,
        }

    # -----------------------------------------------------------------------
    # 2. Pre-Signed Upload URL (+ Local Dev Upload Receiver)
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
        upload_url = f"{cfg.LOCAL_BASE_URL}/api/local-upload/{s3_key}"
        return UploadUrlResponse(
            upload_url=upload_url,
            s3_key=s3_key,
            expires_in_seconds=300,
        )

    @api.put("/api/local-upload/{s3_key:path}")
    async def receive_local_upload(s3_key: str, request: Request) -> JSONResponse:
        if ".." in s3_key or s3_key.startswith("/"):
            raise HTTPException(status_code=400, detail="Invalid upload s3Key.")
        body = await request.body()
        if len(local_uploads) >= MAX_LOCAL_UPLOADS:
            oldest_key = next(iter(local_uploads))
            local_uploads.pop(oldest_key, None)
        local_uploads[s3_key] = body
        return JSONResponse(
            status_code=200,
            content={
                "status": "uploaded",
                "s3Key": s3_key,
                "sizeBytes": len(body),
            },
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
        if isinstance(repo, LocalWorkshopStateRepo):
            base_seed = repo.load_seed_snapshot()
        else:
            base_seed = repo.reset_to_seed()

        bootstrapped = b_parser.parse(req, base_seed)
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
    # 4. Floor Event Ingestion (Parser -> Engines -> Profit Shield -> HITL)
    # -----------------------------------------------------------------------
    @api.post(
        "/api/floor-event",
        response_model=FloorEventResponse,
        response_model_by_alias=True,
    )
    async def ingest_floor_event(req: FloorEventRequest) -> FloorEventResponse:
        has_text = bool(req.text and req.text.strip())
        if not has_text and not req.audio_s3_key and not req.image_s3_key:
            raise HTTPException(
                status_code=400,
                detail="Provide at least one of text, audioS3Key, or imageS3Key.",
            )

        state = repo.get_snapshot()
        parsed_event = f_parser.parse(req, state)

        # Deterministic pure-Python engines
        progress_res = apply_production_progress(state, parsed_event)
        stock_res = apply_defect_and_stock_deduction(state, parsed_event)

        computed_ripple = calculate_ripple_impact(
            state,
            parsed_event,
            extra_scrap_cost_pkr=float(stock_res.scrap_material_cost_pkr),
        )

        has_disruption = (
            parsed_event.machine_down
            or parsed_event.worker_absent
            or parsed_event.defect_assessment is not None
            or computed_ripple.delay_hours > 0.0
        )
        ripple_impact: RippleImpact | None = computed_ripple if has_disruption else None
        mutated_order_codes: set[str] = set()
        if progress_res.credited_qty > 0 and progress_res.order_code:
            mutated_order_codes.add(progress_res.order_code)
        if stock_res.order_code and parsed_event.defect_assessment is not None:
            mutated_order_codes.add(stock_res.order_code)
        if ripple_impact is not None:
            mutated_order_codes.update(apply_ripple_impact(state, ripple_impact))

        # Generate HITL proposals for risky actions
        proposals = generate_recovery_proposals(
            state=state,
            event=parsed_event,
            ripple_impact=ripple_impact,
            stock_result=stock_res,
        )

        # Persist event + mutated workshop snapshot
        state.floor_events.append(parsed_event)
        state.last_updated = now_pkt_iso()
        repo.save_snapshot(state)

        # Pause each risky proposal inside HITL bridge (server-only taskToken)
        created_public_cards: list[ApprovalCard] = []
        for proposal in proposals:
            started = hitl_bridge.start_approval_workflow(proposal)
            created_public_cards.append(started.to_public())

        updated_state = repo.recompute_summary_metrics()

        # Broadcast real-time camelCase WebSocket deltas
        await ws_manager.broadcast(
            WebSocketEventType.FLOOR_EVENT_LOGGED,
            parsed_event.model_dump(by_alias=True, mode="json"),
        )

        orders_by_code = {o.order_code: o for o in updated_state.orders}
        for code in sorted(mutated_order_codes):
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

        mutated_worker_ids: set[str] = set()
        if progress_res.worker_id and (
            progress_res.wage_delta_pkr > 0 or progress_res.worker_marked_absent
        ):
            mutated_worker_ids.add(progress_res.worker_id)
        if stock_res.worker_id and stock_res.rework_hold_pkr > 0:
            mutated_worker_ids.add(stock_res.worker_id)

        workers_by_id = {w.worker_id: w for w in updated_state.workers}
        for wid in sorted(mutated_worker_ids):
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

        return FloorEventResponse(
            parsed_event=parsed_event,
            ripple_impact=ripple_impact,
            created_approvals=created_public_cards,
            updated_state=updated_state,
        )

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
            public_card, updated_state, exec_res = hitl_bridge.resolve_approval_detailed(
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
