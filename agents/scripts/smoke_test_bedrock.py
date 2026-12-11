"""Live Amazon Bedrock Converse (`us.amazon.nova-2-lite-v1:0`) Smoke Test.

Run from the repository root once AWS credentials are configured:
    python -m agents.scripts.smoke_test_bedrock
"""

from __future__ import annotations

import json
import sys
from dataclasses import replace

from agents.app.config import REPO_ROOT, get_settings
from agents.app.graph.bootstrap_parser import BedrockBootstrapParser
from agents.app.graph.intake_agent import IntakeAgent
from agents.app.services.bedrock_client import BedrockClient
from agents.app.services.media_loader import MediaLoader, detect_image_format
from agents.app.services.state_repo import LocalWorkshopStateRepo
from agents.app.services.stt_service import BedrockAudioSttService
from contracts.schemas import BootstrapRequest, FloorEventRequest, ProductionStage


def _print_header(title: str) -> None:
    print("\n" + "=" * 72)
    print(title)
    print("=" * 72)


def main() -> int:
    base_cfg = get_settings()
    live_cfg = replace(
        base_cfg,
        LLM_MODE="bedrock",
        STT_MODE="bedrock_audio",
        BEDROCK_FALLBACK_ON_ERROR=False,
    )

    print(f"Region:         {live_cfg.AWS_REGION}")
    print(f"Model ID:       {live_cfg.BEDROCK_MODEL_ID}")
    print(f"Audio Model ID: {live_cfg.BEDROCK_AUDIO_MODEL_ID}")

    repo = LocalWorkshopStateRepo(seed_file_path=live_cfg.SEED_FILE_PATH)
    seed_state = repo.get_snapshot()
    bedrock = BedrockClient(app_settings=live_cfg)
    intake = IntakeAgent(app_settings=live_cfg, bedrock_client=bedrock)
    loader = MediaLoader(app_settings=live_cfg)
    bootstrap_parser = BedrockBootstrapParser(
        app_settings=live_cfg,
        bedrock_client=bedrock,
        media_loader=loader,
    )

    failures = 0

    # ------------------------------------------------------------------
    # 1. Text Extraction: Scenario 1 Roman Urdu
    # ------------------------------------------------------------------
    _print_header("TEST 1: Bedrock Converse Text Extraction (Scenario 1 Roman Urdu)")
    try:
        scenarios = json.loads(
            live_cfg.DEMO_SCENARIOS_PATH.read_text(encoding="utf-8")
        )["scenarios"]
        s1_req = FloorEventRequest.model_validate(
            {**scenarios[0]["request"], "imageS3Key": None}
        )
        parsed_text, trace_text = intake.run(s1_req, seed_state)
        print(
            f"PASS | latency={trace_text.get('latencyMs')}ms | "
            f"tokens(in={trace_text.get('inputTokens')}, out={trace_text.get('outputTokens')}) | "
            f"attempts={trace_text.get('attempts')}"
        )
        print(json.dumps(parsed_text.model_dump(by_alias=True, mode="json"), indent=2))
    except Exception as exc:
        failures += 1
        print(f"FAIL | {exc}")

    # ------------------------------------------------------------------
    # 2. Vision QC: oil_stain_polo.jpg or oil_stain_polo.png
    # ------------------------------------------------------------------
    _print_header("TEST 2: Bedrock Converse Vision QC (oil_stain_polo)")
    fixture_jpg = REPO_ROOT / "agents" / "fixtures" / "media" / "oil_stain_polo.jpg"
    fixture_png = REPO_ROOT / "agents" / "fixtures" / "media" / "oil_stain_polo.png"
    fixture_img = fixture_jpg if fixture_jpg.is_file() else fixture_png
    if not fixture_img.is_file():
        print(
            "SKIP | Neither oil_stain_polo.jpg nor oil_stain_polo.png found in agents/fixtures/media/."
        )
    else:
        try:
            raw_img = fixture_img.read_bytes()
            img_fmt = detect_image_format(str(fixture_img), raw_img)
            rel_key = f"fixtures/media/{fixture_img.name}"
            vision_req = FloorEventRequest(
                text="Order 402 polo shirts par oil stain lag gaya, kitni damage hai check karein",
                image_s3_key=rel_key,
                station=ProductionStage.STITCHING,
                submitted_by="Master Tariq",
            )
            parsed_vis, trace_vis = intake.run(
                vision_req,
                seed_state,
                image_bytes=raw_img,
                image_format=img_fmt,
                image_preview_url=loader.get_preview_url(rel_key),
            )
            print(
                f"PASS | file={fixture_img.name} | latency={trace_vis.get('latencyMs')}ms | "
                f"tokens(in={trace_vis.get('inputTokens')}, out={trace_vis.get('outputTokens')}) | "
                f"format={img_fmt}"
            )
            print(json.dumps(parsed_vis.model_dump(by_alias=True, mode="json"), indent=2))
        except Exception as exc:
            failures += 1
            print(f"FAIL | {exc}")

    # ------------------------------------------------------------------
    # 3. Day-0 Bootstrap: al_faisal_chat_export.txt
    # ------------------------------------------------------------------
    _print_header("TEST 3: Day-0 Bootstrap (al_faisal_chat_export.txt)")
    try:
        boot_req = BootstrapRequest(use_sample_fixture=True)
        boot_snapshot = bootstrap_parser.parse(boot_req, seed_state)
        trace_boot = bootstrap_parser.last_trace or {}
        print(
            f"PASS | latency={trace_boot.get('latencyMs')}ms | "
            f"tokens(in={trace_boot.get('inputTokens')}, out={trace_boot.get('outputTokens')}) | "
            f"orders={len(boot_snapshot.orders)}, workers={len(boot_snapshot.workers)}, "
            f"stock={len(boot_snapshot.stock)}"
        )
        print(
            json.dumps(
                {
                    "workshopName": boot_snapshot.workshop_name,
                    "isSyntheticData": boot_snapshot.is_synthetic_data,
                    "orderCodes": [o.order_code for o in boot_snapshot.orders],
                    "workerNames": [w.name for w in boot_snapshot.workers],
                    "stockSkus": [s.sku for s in boot_snapshot.stock],
                },
                indent=2,
            )
        )
    except Exception as exc:
        failures += 1
        print(f"FAIL | {exc}")

    # ------------------------------------------------------------------
    # 4. Bedrock Converse Audio STT (mistral.voxtral-small-24b-2507)
    # ------------------------------------------------------------------
    _print_header(
        f"TEST 4: Bedrock Converse Audio STT ({live_cfg.BEDROCK_AUDIO_MODEL_ID})"
    )
    media_dir = REPO_ROOT / "agents" / "fixtures" / "media"
    audio_candidates = [
        media_dir / name
        for name in (
            "scenario1_stain.webm",
            "scenario1_stain.m4a",
            "scenario1_stain.mp3",
            "scenario1_stain.wav",
            "scenario1_stain.ogg",
        )
    ]
    fixture_audio = next((p for p in audio_candidates if p.is_file()), None)
    if fixture_audio is None:
        print(
            "SKIP | No scenario1_stain.{webm,m4a,mp3,wav,ogg} found in agents/fixtures/media/ yet.\n"
            "       Add a 4-8s Roman Urdu voice note at that path and re-run to verify live Voxtral STT."
        )
    else:
        try:
            audio_stt = BedrockAudioSttService(app_settings=live_cfg, media_loader=loader)
            transcript = audio_stt.transcribe(f"fixtures/media/{fixture_audio.name}")
            print(f"PASS | file={fixture_audio.name} | transcript={transcript!r}")
        except Exception as exc:
            failures += 1
            print(f"FAIL | {exc}")

    print("\n" + "-" * 72)
    if failures == 0:
        print("ALL LIVE BEDROCK SMOKE TESTS PASSED.")
        return 0
    print(f"SMOKE TEST COMPLETED WITH {failures} FAILURE(S).")
    return 1


if __name__ == "__main__":
    sys.exit(main())
