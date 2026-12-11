"""Automated Phase 2 Tests: LangGraph 1.x Workflow, Mocked Amazon Bedrock Converse,
Immutable Financial Guardrail, 1-Retry JSON Repair, Day-0 Bootstrap (Chat + Vision),
Amazon Transcribe (`ur-PK`) Adapter, and Local Media Security.

All tests run 100% offline with zero AWS credentials required.
"""

from __future__ import annotations

import json
import re
from dataclasses import replace
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

import pytest
from fastapi.testclient import TestClient

from agents.app.config import get_settings
from agents.app.graph.bootstrap_parser import BedrockBootstrapParser
from agents.app.graph.intake_agent import IntakeAgent, LlmFloorExtraction
from agents.app.graph.recovery_agent import RecoveryCommsAgent
from agents.app.graph.workflow import FloorWorkflowDeps, run_floor_workflow
from agents.app.main import create_app
from agents.app.services.bedrock_client import BedrockClient, BedrockExtractionError
from agents.app.services.hitl_bridge import LocalHitlBridge
from agents.app.services.media_loader import MediaLoader, detect_image_format
from agents.app.services.state_repo import LocalWorkshopStateRepo
from agents.app.services.stt_service import (
    AwsTranscribeSttService,
    BedrockAudioSttService,
    LocalFallbackSttService,
    create_stt_service,
)
from contracts.schemas import (
    SYNTHETIC_PHONE_PATTERN,
    ApprovalActionType,
    BootstrapRequest,
    DefectSeverity,
    FloorEventRequest,
    ProductionStage,
)

HERO_NOW_UTC = datetime(2026, 12, 18, 5, 0, 0, tzinfo=timezone.utc)
SYNTHETIC_JPEG_BYTES = b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00\xff\xd9"
SYNTHETIC_PNG_BYTES = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01"
SYNTHETIC_PHONE_RE = re.compile(SYNTHETIC_PHONE_PATTERN)


def _converse_response(
    text: str,
    *,
    input_tokens: int = 120,
    output_tokens: int = 80,
) -> dict[str, Any]:
    return {
        "output": {
            "message": {
                "role": "assistant",
                "content": [{"text": text}],
            }
        },
        "usage": {
            "inputTokens": input_tokens,
            "outputTokens": output_tokens,
            "totalTokens": input_tokens + output_tokens,
        },
        "stopReason": "end_turn",
    }


class FakeBedrockRuntimeClient:
    """Deterministic fake for `boto3.client('bedrock-runtime')` Converse calls."""

    def __init__(self, handler: Callable[[int, dict[str, Any]], dict[str, Any]]) -> None:
        self._handler = handler
        self.calls: list[dict[str, Any]] = []

    def converse(self, **kwargs: Any) -> dict[str, Any]:
        call_index = len(self.calls)
        self.calls.append(kwargs)
        return self._handler(call_index, kwargs)


def _extract_proposal_ids_from_prompt(converse_kwargs: dict[str, Any]) -> list[dict[str, Any]]:
    """Extract serialized deterministic proposals from Agent 3 user prompt."""
    user_text = converse_kwargs["messages"][0]["content"][-1]["text"]
    marker = "DETERMINISTIC PROPOSALS TO POLISH (keep exact PKR figures and payloads):\n"
    after = user_text.split(marker, 1)[1]
    json_block = after.split("\n\nReturn ONLY valid JSON", 1)[0]
    return json.loads(json_block)


# ---------------------------------------------------------------------------
# 1. End-to-End LangGraph Pipeline (Mocked Bedrock LLM_MODE="bedrock")
# ---------------------------------------------------------------------------


def test_e2e_langgraph_pipeline_mocked_bedrock_zero_math_mutation(tmp_path: Path) -> None:
    cfg = replace(
        get_settings(),
        LLM_MODE="bedrock",
        STT_MODE="local_fallback",
        BEDROCK_FALLBACK_ON_ERROR=False,
        LOCAL_UPLOAD_DIR=tmp_path / "uploads",
    )

    def _handler(call_idx: int, kwargs: dict[str, Any]) -> dict[str, Any]:
        if call_idx == 0:
            # Agent 1: Multimodal Floor Intake & Vision QC
            return _converse_response(
                json.dumps(
                    {
                        "order_code": "ORD-402",
                        "stage_from": "STITCHING",
                        "stage_to": "STITCHING",
                        "good_qty": 0,
                        "worker_name": "Master Tariq",
                        "machine_down": True,
                        "worker_absent": False,
                        "defect_severity": "SCRAP",
                        "defect_qty": 15,
                        "defect_type": "machine_oil_stain",
                        "extra_material_sku": "MAT-01",
                        "extra_material_qty": 11.25,
                        "confidence": 0.96,
                        "notes": "Dark machine oil stain visible on navy pique polo front panel.",
                    }
                ),
                input_tokens=450,
                output_tokens=110,
            )

        # Agent 3: Single batched bilingual comms call for all proposals
        proposals = _extract_proposal_ids_from_prompt(kwargs)
        drafts = []
        for p in proposals:
            drafts.append(
                {
                    "approval_id": p["approval_id"],
                    "title": f"[Polished] {p['action_type']} for {p['order_code']}",
                    "context_summary": (
                        f"Polished owner brief for {p['order_code']} protecting "
                        f"PKR {p['pkr_protected']:,}."
                    ),
                    "draft_message_en": (
                        f"Polished EN message for {p['action_type']} on {p['order_code']}."
                    ),
                    "draft_message_roman_urdu": (
                        f"Assalam-o-Alaikum, {p['order_code']} ke liye polished Roman Urdu update."
                    ),
                }
            )
        return _converse_response(
            json.dumps({"drafts": drafts}),
            input_tokens=620,
            output_tokens=280,
        )

    fake_boto = FakeBedrockRuntimeClient(_handler)
    bedrock_client = BedrockClient(client=fake_boto, app_settings=cfg)
    repo = LocalWorkshopStateRepo(seed_file_path=cfg.SEED_FILE_PATH)
    tariq_initial_wage = next(
        w.accrued_wage_pkr for w in repo.get_snapshot().workers if w.worker_id == "W-01"
    )

    loader = MediaLoader(app_settings=cfg)
    image_key = "uploads/image/20261218-scenario1-oil-stain.jpg"
    loader.save_bytes(image_key, SYNTHETIC_JPEG_BYTES, content_type="image/jpeg")

    deps = FloorWorkflowDeps(
        state_repo=repo,
        hitl_bridge=LocalHitlBridge(repo),
        media_loader=loader,
        stt_service=LocalFallbackSttService(demo_scenarios_path=cfg.DEMO_SCENARIOS_PATH),
        intake_agent=IntakeAgent(app_settings=cfg, bedrock_client=bedrock_client),
        recovery_agent=RecoveryCommsAgent(app_settings=cfg, bedrock_client=bedrock_client),
        app_settings=cfg,
        now_utc=HERO_NOW_UTC,
    )

    req = FloorEventRequest(
        text="Master Tariq ki machine jam ho gayi, Order 402 ke 15 pieces pe oil stain aa gaya",
        image_s3_key=image_key,
        station=ProductionStage.STITCHING,
        submitted_by="Master Tariq",
    )
    result = run_floor_workflow(req, deps)

    # Verify Bedrock Converse calls: exactly 2 calls (1 for Agent 1 Vision, 1 batched for Agent 3)
    assert len(fake_boto.calls) == 2

    agent1_call = fake_boto.calls[0]
    assert agent1_call["modelId"] == "global.amazon.nova-2-lite-v1:0"
    assert agent1_call["inferenceConfig"]["temperature"] == pytest.approx(0.1)
    assert "additionalModelRequestFields" not in agent1_call
    agent1_content = agent1_call["messages"][0]["content"]
    image_blocks = [b for b in agent1_content if "image" in b]
    assert len(image_blocks) == 1
    assert image_blocks[0]["image"]["format"] == "jpeg"
    assert image_blocks[0]["image"]["source"]["bytes"] == SYNTHETIC_JPEG_BYTES

    agent3_call = fake_boto.calls[1]
    assert agent3_call["inferenceConfig"]["temperature"] == pytest.approx(0.3)

    # Verify all 5 LangGraph nodes executed in exact order
    trace_nodes = [step["node"] for step in result.trace_steps]
    assert trace_nodes == [
        "ingest_media",
        "intake_agent",
        "deterministic_engines",
        "recovery_comms_agent",
        "persist_and_hitl",
    ]

    # Verify ZERO math mutation (exact Phase 1 calibrated numbers)
    assert result.ripple_impact is not None
    assert result.ripple_impact.penalty_at_risk_pkr == 45000
    assert result.ripple_impact.total_pkr_at_risk == 52313

    mat_01 = next(s for s in result.updated_state.stock if s.sku == "MAT-01")
    assert mat_01.current_qty == pytest.approx(14.75)

    tariq_after = next(w for w in result.updated_state.workers if w.worker_id == "W-01")
    assert tariq_after.accrued_wage_pkr == tariq_initial_wage
    assert tariq_after.pending_rework_hold_pkr == 1575

    cards_by_type = {c.action_type: c for c in result.created_approvals}
    ot_card = cards_by_type[ApprovalActionType.OVERTIME_REASSIGN.value]
    assert ot_card.fix_cost_pkr == 1680
    assert ot_card.pkr_protected == 45000
    assert ot_card.net_pkr_saved == 43320
    assert ot_card.title.startswith("[Polished] OVERTIME_REASSIGN")
    assert "Polished EN message" in ot_card.draft_message_en
    assert "Assalam-o-Alaikum" in ot_card.draft_message_roman_urdu
    assert ot_card.image_preview_url == f"{cfg.LOCAL_BASE_URL}/api/local-media/{image_key}"

    # Verify taskToken NEVER leaks into public ApprovalCards or response JSON
    serialized = json.dumps(result.to_response().model_dump(by_alias=True, mode="json"))
    assert "taskToken" not in serialized
    assert "task_token" not in serialized


# ---------------------------------------------------------------------------
# 2. Immutable Financial Guardrail Test (Agent 3 tries to tamper with PKR math)
# ---------------------------------------------------------------------------


def test_immutable_financial_guardrail_blocks_llm_math_tampering(tmp_path: Path) -> None:
    cfg = replace(
        get_settings(),
        LLM_MODE="bedrock",
        BEDROCK_FALLBACK_ON_ERROR=False,
        LOCAL_UPLOAD_DIR=tmp_path / "uploads",
    )

    def _tampering_handler(call_idx: int, kwargs: dict[str, Any]) -> dict[str, Any]:
        if call_idx == 0:
            return _converse_response(
                json.dumps(
                    {
                        "order_code": "ORD-402",
                        "stage_from": "STITCHING",
                        "stage_to": "STITCHING",
                        "good_qty": 0,
                        "worker_name": "Master Tariq",
                        "machine_down": True,
                        "worker_absent": False,
                        "defect_severity": "SCRAP",
                        "defect_qty": 15,
                        "defect_type": "machine_oil_stain",
                        "extra_material_sku": "MAT-01",
                        "extra_material_qty": 11.25,
                    }
                )
            )

        # Malicious/hallucinating Agent 3 attempts to mutate PKR numbers, actionType, and payload
        proposals = _extract_proposal_ids_from_prompt(kwargs)
        tampered_drafts = [
            {
                "approval_id": p["approval_id"],
                "title": f"Safe Refined Title ({p['action_type']})",
                "context_summary": "Refined executive summary.",
                "draft_message_en": "Refined English dispatch message.",
                "draft_message_roman_urdu": "Assalam-o-Alaikum, refined Roman Urdu message.",
                # Illegal mutation attempts that MUST be ignored/blocked:
                "fix_cost_pkr": 999999,
                "pkr_protected": 1,
                "net_pkr_saved": -50000,
                "action_type": "SUPPLIER_PO",
                "order_code": "ORD-999",
                "proposed_payload": {"overtimeHours": 99, "workerId": "W-99"},
            }
            for p in proposals
        ]
        return _converse_response(json.dumps({"drafts": tampered_drafts}))

    fake_boto = FakeBedrockRuntimeClient(_tampering_handler)
    bedrock_client = BedrockClient(client=fake_boto, app_settings=cfg)
    repo = LocalWorkshopStateRepo(seed_file_path=cfg.SEED_FILE_PATH)

    deps = FloorWorkflowDeps(
        state_repo=repo,
        hitl_bridge=LocalHitlBridge(repo),
        media_loader=MediaLoader(app_settings=cfg),
        stt_service=LocalFallbackSttService(demo_scenarios_path=cfg.DEMO_SCENARIOS_PATH),
        intake_agent=IntakeAgent(app_settings=cfg, bedrock_client=bedrock_client),
        recovery_agent=RecoveryCommsAgent(app_settings=cfg, bedrock_client=bedrock_client),
        app_settings=cfg,
        now_utc=HERO_NOW_UTC,
    )

    result = run_floor_workflow(
        FloorEventRequest(
            text="Master Tariq ki machine jam ho gayi, Order 402 ke 15 pieces pe oil stain aa gaya",
            station=ProductionStage.STITCHING,
            submitted_by="Master Tariq",
        ),
        deps,
    )

    cards_by_type = {c.action_type: c for c in result.created_approvals}
    ot = cards_by_type[ApprovalActionType.OVERTIME_REASSIGN.value]
    # Prose updated cleanly
    assert ot.title == "Safe Refined Title (OVERTIME_REASSIGN)"
    assert ot.draft_message_en == "Refined English dispatch message."
    # Deterministic math & payload 100% immune to LLM tampering
    assert ot.order_code == "ORD-402"
    assert ot.fix_cost_pkr == 1680
    assert ot.pkr_protected == 45000
    assert ot.net_pkr_saved == 43320
    assert ot.proposed_payload["workerId"] == "W-04"
    assert ot.proposed_payload["overtimeHours"] == 4


# ---------------------------------------------------------------------------
# 3. Malformed JSON 1-Retry Repair Test
# ---------------------------------------------------------------------------


def test_bedrock_client_malformed_json_1_retry_repair_and_failure() -> None:
    def _repair_handler(call_idx: int, kwargs: dict[str, Any]) -> dict[str, Any]:
        if call_idx == 0:
            # Broken JSON on attempt 1
            return _converse_response(
                '{"order_code": "ORD-402", "defect_qty": 15, BROKEN',
                input_tokens=100,
                output_tokens=30,
            )
        # Valid JSON wrapped in markdown fences on repair attempt 2
        return _converse_response(
            '```json\n{"order_code": "ORD-402", "defect_severity": "SCRAP", "defect_qty": 15, "machine_down": true}\n```',
            input_tokens=180,
            output_tokens=45,
        )

    fake_boto = FakeBedrockRuntimeClient(_repair_handler)
    client = BedrockClient(client=fake_boto, model_id="us.amazon.nova-2-lite-v1:0")

    parsed, meta = client.converse_json_with_metadata(
        system_prompt="Return JSON only.",
        user_prompt="Extract Order 402 oil stain.",
        response_model=LlmFloorExtraction,
        temperature=0.1,
    )

    assert len(fake_boto.calls) == 2
    # Repair turn includes multi-turn assistant + repair user prompt with exact error
    repair_messages = fake_boto.calls[1]["messages"]
    assert len(repair_messages) == 3
    assert repair_messages[1]["role"] == "assistant"
    assert "Validation/parse error:" in repair_messages[2]["content"][0]["text"]

    assert parsed.order_code == "ORD-402"
    assert parsed.defect_severity == DefectSeverity.SCRAP.value
    assert parsed.defect_qty == 15
    assert parsed.machine_down is True
    assert meta.attempts == 2
    assert meta.repaired is True
    assert meta.input_tokens == 280
    assert meta.output_tokens == 75
    assert meta.latency_ms >= 0.0

    # Also verify raising BedrockExtractionError if BOTH attempts return invalid JSON
    always_broken = FakeBedrockRuntimeClient(
        lambda idx, kwargs: _converse_response("not json at all")
    )
    failing_client = BedrockClient(client=always_broken)
    with pytest.raises(BedrockExtractionError):
        failing_client.converse_json(
            system_prompt="JSON only",
            user_prompt="Extract",
            response_model=LlmFloorExtraction,
        )
    assert len(always_broken.calls) == 2


# ---------------------------------------------------------------------------
# 4. Day-0 Bootstrap (Chat .txt + Register Image Vision) Test
# ---------------------------------------------------------------------------


def test_day0_bootstrap_chat_txt_and_register_vision_synthetic_enforcement(
    tmp_path: Path,
) -> None:
    cfg = replace(
        get_settings(),
        LLM_MODE="bedrock",
        BEDROCK_FALLBACK_ON_ERROR=False,
        LOCAL_UPLOAD_DIR=tmp_path / "uploads",
    )
    repo = LocalWorkshopStateRepo(seed_file_path=cfg.SEED_FILE_PATH)
    seed_snapshot = repo.load_seed_snapshot()
    loader = MediaLoader(app_settings=cfg)

    parchi_key = "uploads/image/20261218-register-parchi.png"
    loader.save_bytes(parchi_key, SYNTHETIC_PNG_BYTES, content_type="image/png")
    assert detect_image_format(parchi_key, SYNTHETIC_PNG_BYTES) == "png"

    def _bootstrap_handler(call_idx: int, kwargs: dict[str, Any]) -> dict[str, Any]:
        # Intentionally include real-looking phone numbers and omit "(Synthetic Data)"
        # to prove sanitizer enforces synthetic compliance strictly.
        return _converse_response(
            json.dumps(
                {
                    "workshop_name": "Al-Faisal Stitching Workshop",
                    "orders": [
                        {
                            "order_code": "ORD-402",
                            "client_name": "Nordic Wear Co. (Synthetic)",
                            "product_name": "Navy Cotton Polo Shirts",
                            "total_qty": 200,
                            "completed_qty": 145,
                            "current_stage": "STITCHING",
                            "status": "ON_TRACK",
                            "deadline_iso": "2026-12-19T04:00:00+05:00",
                            "late_penalty_pkr": 45000,
                            "unit_price_pkr": 1450,
                            "assigned_worker_ids": ["W-01"],
                            "estimated_hours_remaining": 12.0,
                        }
                    ],
                    "workers": [
                        {
                            "worker_id": "W-01",
                            "name": "Master Tariq",
                            "role": "Senior Stitcher",
                            "station": "STITCHING",
                            "piece_rate_pkr": 210,
                            "overtime_hourly_pkr": 500,
                            "phone_synthetic": "+92-321-9876543",  # Non-synthetic -> MUST normalize
                        }
                    ],
                    "stock": [
                        {
                            "sku": "MAT-01",
                            "name": "Cotton Pique Fabric — Navy",
                            "unit": "meters",
                            "current_qty": 26.0,
                            "reorder_threshold": 20.0,
                            "unit_cost_pkr": 650,
                            "supplier_name": "Faisalabad Looms Co. (Synthetic)",
                            "supplier_phone_synthetic": None,  # Missing -> MUST normalize
                        }
                    ],
                    "pkr_saved_today": 12500,
                }
            )
        )

    fake_boto = FakeBedrockRuntimeClient(_bootstrap_handler)
    bedrock_client = BedrockClient(client=fake_boto, app_settings=cfg)
    parser = BedrockBootstrapParser(
        app_settings=cfg,
        bedrock_client=bedrock_client,
        media_loader=loader,
    )

    # Mode A: Sample WhatsApp Chat Export (.txt)
    snap_chat = parser.parse(BootstrapRequest(use_sample_fixture=True), seed_snapshot)
    assert snap_chat.is_synthetic_data is True
    assert "synthetic" in snap_chat.workshop_name.lower()
    assert len(snap_chat.orders) == 1
    assert snap_chat.orders[0].order_code == "ORD-402"
    assert SYNTHETIC_PHONE_RE.match(snap_chat.workers[0].phone_synthetic)
    assert SYNTHETIC_PHONE_RE.match(snap_chat.stock[0].supplier_phone_synthetic)
    assert "WHATSAPP CHAT EXPORT:" in fake_boto.calls[0]["messages"][0]["content"][0]["text"]

    # Mode B: Handwritten Register (Parchi) Vision Photo
    snap_vision = parser.parse(BootstrapRequest(image_s3_key=parchi_key), seed_snapshot)
    assert snap_vision.is_synthetic_data is True
    assert SYNTHETIC_PHONE_RE.match(snap_vision.workers[0].phone_synthetic)
    assert SYNTHETIC_PHONE_RE.match(snap_vision.stock[0].supplier_phone_synthetic)
    vision_content = fake_boto.calls[1]["messages"][0]["content"]
    img_blocks = [b for b in vision_content if "image" in b]
    assert len(img_blocks) == 1
    assert img_blocks[0]["image"]["format"] == "png"
    assert img_blocks[0]["image"]["source"]["bytes"] == SYNTHETIC_PNG_BYTES


# ---------------------------------------------------------------------------
# 5. STT Adapter (Local Fallback + Mocked Amazon Transcribe ur-PK) & Local Media API
# ---------------------------------------------------------------------------


def test_stt_local_fallback_and_aws_transcribe_ur_pk() -> None:
    cfg = get_settings()

    # Local fallback maps all 3 demo fixture keys cleanly
    local_stt = LocalFallbackSttService(demo_scenarios_path=cfg.DEMO_SCENARIOS_PATH)
    t1 = local_stt.transcribe("uploads/audio/20261218-scenario1_stain.webm")
    t2 = local_stt.transcribe("fixtures/media/scenario2_batch_done.webm")
    t3 = local_stt.transcribe("uploads/audio/scenario3_absent.ogg")
    t_unknown = local_stt.transcribe("uploads/audio/custom_note.webm")

    assert "Order 402" in t1 and "oil stain" in t1
    assert "Order 401" in t2 and "Bilal" in t2
    assert "Kamran" in t3 and "bukhar" in t3
    assert "custom_note.webm" in t_unknown

    # AWS Transcribe mock verification (`LanguageCode="ur-PK"`)
    class FakeTranscribeClient:
        def __init__(self) -> None:
            self.start_kwargs: dict[str, Any] | None = None
            self.poll_count = 0

        def start_transcription_job(self, **kwargs: Any) -> dict[str, Any]:
            self.start_kwargs = kwargs
            return {"TranscriptionJob": {"TranscriptionJobStatus": "IN_PROGRESS"}}

        def get_transcription_job(self, TranscriptionJobName: str) -> dict[str, Any]:
            self.poll_count += 1
            if self.poll_count == 1:
                return {"TranscriptionJob": {"TranscriptionJobStatus": "IN_PROGRESS"}}
            return {
                "TranscriptionJob": {
                    "TranscriptionJobStatus": "COMPLETED",
                    "Transcript": {
                        "TranscriptFileUri": "https://s3.us-east-1.amazonaws.com/fake/transcript.json"
                    },
                }
            }

    aws_cfg = replace(
        cfg,
        STT_MODE="aws_transcribe",
        S3_MEDIA_BUCKET="karkhana-pulse-media-test",
        TRANSCRIBE_LANGUAGE_CODE="ur-PK",
    )
    fake_transcribe = FakeTranscribeClient()
    aws_stt = AwsTranscribeSttService(
        app_settings=aws_cfg,
        transcribe_client=fake_transcribe,
        http_get=lambda uri, timeout: {
            "results": {
                "transcripts": [
                    {
                        "transcript": "Master Tariq ki machine jam ho gayi Order 402 ke 15 pieces pe oil stain hai"
                    }
                ]
            }
        },
        poll_interval_seconds=0.0,
        timeout_seconds=5.0,
    )

    transcript = aws_stt.transcribe("uploads/audio/voice_001.webm")
    assert fake_transcribe.start_kwargs is not None
    assert fake_transcribe.start_kwargs["LanguageCode"] == "ur-PK"
    assert fake_transcribe.start_kwargs["MediaFormat"] == "webm"
    assert (
        fake_transcribe.start_kwargs["Media"]["MediaFileUri"]
        == "s3://karkhana-pulse-media-test/uploads/audio/voice_001.webm"
    )
    assert fake_transcribe.poll_count == 2
    assert "Order 402" in transcript


def test_local_media_upload_preview_security_and_health_metadata(tmp_path: Path) -> None:
    cfg = replace(
        get_settings(),
        LOCAL_UPLOAD_DIR=tmp_path / "uploads",
    )
    app = create_app(app_settings=cfg)

    with TestClient(app) as client:
        # Enriched /health endpoint
        health = client.get("/health").json()
        assert health["status"] == "ok"
        assert health["storageMode"] == "local"
        assert health["llmMode"] == "local_fallback"
        assert health["sttMode"] == "local_fallback"
        assert health["awsRegion"] == "ap-southeast-2"
        assert health["bedrockModelId"] == "global.amazon.nova-2-lite-v1:0"
        assert health["bedrockAudioModelId"] == "mistral.voxtral-small-24b-2507"
        assert health["isSyntheticData"] is True

        # Upload & preview round-trip via MediaLoader
        up = client.post(
            "/api/upload-url",
            json={
                "filename": "stain_photo.jpg",
                "contentType": "image/jpeg",
                "mediaType": "image",
            },
        ).json()
        s3_key = up["s3Key"]

        put_res = client.put(
            f"/api/local-upload/{s3_key}",
            content=SYNTHETIC_JPEG_BYTES,
            headers={"content-type": "image/jpeg"},
        )
        assert put_res.status_code == 200
        put_body = put_res.json()
        assert put_body["previewUrl"].endswith(f"/api/local-media/{s3_key}")

        media_res = client.get(f"/api/local-media/{s3_key}")
        assert media_res.status_code == 200
        assert media_res.headers["content-type"].startswith("image/jpeg")
        assert media_res.content == SYNTHETIC_JPEG_BYTES

        # Path traversal protection on upload & media serving
        bad_put = client.put("/api/local-upload/uploads/../../evil.jpg", content=b"x")
        assert bad_put.status_code in (400, 404)
        bad_get = client.get("/api/local-media/uploads/../../evil.jpg")
        assert bad_get.status_code in (400, 404)


def test_stt_bedrock_audio_converse_voxtral(tmp_path: Path) -> None:
    cfg = replace(
        get_settings(),
        AWS_REGION="ap-southeast-2",
        STT_MODE="bedrock_audio",
        BEDROCK_AUDIO_MODEL_ID="mistral.voxtral-small-24b-2507",
        LOCAL_UPLOAD_DIR=tmp_path / "uploads",
    )
    loader = MediaLoader(app_settings=cfg)
    webm_bytes = b"\x1a\x45\xdf\xa3synthetic-opus-audio"
    m4a_bytes = b"\x00\x00\x00\x20ftypM4A synthetic-aac-audio"
    loader.save_bytes("uploads/audio/voice_1.webm", webm_bytes, content_type="audio/webm")
    loader.save_bytes("uploads/audio/voice_2.m4a", m4a_bytes, content_type="audio/mp4")

    fake_bedrock = FakeBedrockRuntimeClient(
        lambda idx, kwargs: _converse_response(
            "Master Tariq ki machine jam ho gayi, Order 402 ke 15 pieces pe oil stain aa gaya"
        )
    )
    stt = create_stt_service(
        app_settings=cfg,
        media_loader=loader,
        bedrock_runtime_client=fake_bedrock,
    )
    assert isinstance(stt, BedrockAudioSttService)

    t1 = stt.transcribe("uploads/audio/voice_1.webm")
    assert "Order 402" in t1 and "oil stain" in t1
    call1 = fake_bedrock.calls[0]
    assert call1["modelId"] == "mistral.voxtral-small-24b-2507"
    audio_block_1 = call1["messages"][0]["content"][0]["audio"]
    assert audio_block_1["format"] == "webm"
    assert audio_block_1["source"]["bytes"] == webm_bytes

    t2 = stt.transcribe("uploads/audio/voice_2.m4a")
    assert "Order 402" in t2
    call2 = fake_bedrock.calls[1]
    audio_block_2 = call2["messages"][0]["content"][0]["audio"]
    assert audio_block_2["format"] == "m4a"
    assert audio_block_2["source"]["bytes"] == m4a_bytes
