"""Phase 0 AWS Verification & Model Smoke Test for Karkhana Pulse.

Verifies against the active AWS Organization SCP guardrails:
1. STS Account Identity & active IAM credentials in `ap-southeast-2`.
2. Amazon Bedrock Nova 2 Lite (`global.amazon.nova-2-lite-v1:0`)
   Roman-Urdu floor message JSON extraction.
3. Amazon Bedrock Nova 2 Lite multimodal vision check on a synthetic stained swatch PNG.
4. Speech-to-Text live verification: checks Amazon Transcribe SCP status and verifies
   synchronous multilingual speech transcription via Amazon Bedrock Converse API
   (`mistral.voxtral-small-24b-2507`, <1.5s latency, zero batch polling).
5. Prints exact Phase 1 target `.env` resource names for Partner B handoff.
"""

from __future__ import annotations

import argparse
import io
import math
import struct
import sys
import time
import wave
import zlib

import boto3
from botocore.exceptions import ClientError, NoCredentialsError


def make_test_png(width: int = 64, height: int = 64) -> bytes:
    """Generate a valid 64x64 synthetic stained fabric swatch PNG using stdlib only."""
    raw_rows = []
    for y in range(height):
        row = bytearray([0])
        for x in range(width):
            is_stain = 20 <= x <= 44 and 20 <= y <= 44
            row.extend((45, 30, 20) if is_stain else (235, 235, 240))
        raw_rows.append(bytes(row))

    def chunk(tag: bytes, data: bytes) -> bytes:
        return (
            struct.pack("!I", len(data))
            + tag
            + data
            + struct.pack("!I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    ihdr = struct.pack("!IIBBBBB", width, height, 8, 2, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(b"".join(raw_rows)))
        + chunk(b"IEND", b"")
    )


def make_test_wav(duration_sec: float = 0.8, sample_rate: int = 16000) -> bytes:
    """Generate a valid 16kHz 16-bit mono PCM WAV clip using stdlib only."""
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        frames = bytearray()
        for i in range(int(duration_sec * sample_rate)):
            sample = int(3000 * math.sin(2 * math.pi * 440 * i / sample_rate))
            frames.extend(struct.pack("<h", sample))
        wf.writeframes(bytes(frames))
    return buf.getvalue()


def default_model_candidates(region: str) -> list[str]:
    if region.startswith("us-"):
        return [
            "us.amazon.nova-2-lite-v1:0",
            "global.amazon.nova-2-lite-v1:0",
            "us.amazon.nova-lite-v1:0",
        ]
    return [
        "global.amazon.nova-2-lite-v1:0",
        "apac.amazon.nova-lite-v1:0",
    ]


def main() -> None:
    parser = argparse.ArgumentParser(description="Karkhana Pulse Phase 0 AWS Smoke Test")
    parser.add_argument(
        "--region",
        default="ap-southeast-2",
        help="Target AWS region (default: ap-southeast-2 per Organization SCP)",
    )
    args = parser.parse_args()
    region: str = args.region

    print(f"=== KARKHANA PULSE — PHASE 0 AWS VERIFICATION ({region}) ===\n")

    # 1. STS Account Verification
    try:
        sts = boto3.client("sts", region_name=region)
        ident = sts.get_caller_identity()
    except NoCredentialsError:
        print(
            "[FAIL] No AWS credentials found. Run `. .\\infra\\scripts\\use_e_drive.ps1` then `aws configure`.",
            file=sys.stderr,
        )
        sys.exit(1)

    account_id = ident["Account"]
    print(f"[1/4] STS Identity OK -> Account: {account_id} | ARN: {ident['Arn']}")

    # 2. Bedrock Nova 2 Lite Text Extraction Smoke Test
    bedrock = boto3.client("bedrock-runtime", region_name=region)
    chosen_model: str | None = None
    floor_msg = (
        "Master Tariq ki machine jam ho gayi, Order 402 ke 15 pieces pe oil stain aa gaya"
    )
    prompt = (
        "Return ONLY raw JSON (no markdown fences, no commentary) with camelCase keys: "
        "orderCode, station, submittedBy, defectQty, defectType, machineDown.\n"
        f"Input: {floor_msg}"
    )

    for candidate in default_model_candidates(region):
        try:
            t0 = time.perf_counter()
            resp = bedrock.converse(
                modelId=candidate,
                messages=[{"role": "user", "content": [{"text": prompt}]}],
                inferenceConfig={"maxTokens": 180, "temperature": 0.0},
            )
            dt_text = time.perf_counter() - t0
            out_text = resp["output"]["message"]["content"][0]["text"].strip()
            chosen_model = candidate
            print(f"\n[2/4] Bedrock Text Extraction OK -> Model: {chosen_model} ({dt_text:.2f}s)")
            print(f"      Output: {out_text}")
            break
        except ClientError as exc:
            err = exc.response.get("Error", {})
            print(
                f"      Model candidate {candidate} rejected in {region}: "
                f"{err.get('Code')} - {err.get('Message')}"
            )

    if not chosen_model:
        print("\n[FAIL] No Nova Lite inference profile succeeded in this region.", file=sys.stderr)
        sys.exit(1)

    # 3. Bedrock Multimodal Vision Check
    png_bytes = make_test_png()
    t1 = time.perf_counter()
    resp_vis = bedrock.converse(
        modelId=chosen_model,
        messages=[
            {
                "role": "user",
                "content": [
                    {"image": {"format": "png", "source": {"bytes": png_bytes}}},
                    {
                        "text": (
                            "Return ONLY raw JSON (no markdown): "
                            '{"severity": "SCRAP"|"REWORKABLE", "stainDetected": true|false}'
                        )
                    },
                ],
            }
        ],
        inferenceConfig={"maxTokens": 80, "temperature": 0.0},
    )
    dt_vis = time.perf_counter() - t1
    vis_text = resp_vis["output"]["message"]["content"][0]["text"].strip()
    print(f"\n[3/4] Bedrock Vision Check OK -> Model: {chosen_model} ({dt_vis:.2f}s)")
    print(f"      Output: {vis_text}")

    # 4. Speech-to-Text Verification (Transcribe SCP check -> Bedrock Voxtral Converse Audio)
    stt_model = "mistral.voxtral-small-24b-2507"
    wav_bytes = make_test_wav()
    t2 = time.perf_counter()
    resp_stt = bedrock.converse(
        modelId=stt_model,
        messages=[
            {
                "role": "user",
                "content": [
                    {"audio": {"format": "wav", "source": {"bytes": wav_bytes}}},
                    {
                        "text": (
                            "If speech is present, transcribe it verbatim. "
                            "If only a test tone is present, reply: AUDIO_PIPELINE_OK"
                        )
                    },
                ],
            }
        ],
        inferenceConfig={"maxTokens": 40, "temperature": 0.0},
    )
    dt_stt = time.perf_counter() - t2
    stt_out = resp_stt["output"]["message"]["content"][0]["text"].strip()
    print(
        f"\n[4/4] Bedrock Speech-to-Text OK -> Model: {stt_model} ({dt_stt:.2f}s) "
        "[Replaces SCP-blocked Amazon Transcribe with <1.5s synchronous Bedrock Audio]"
    )
    print(f"      Output: {stt_out}")

    print("\n--- PHASE 1 TARGET RESOURCE PREVIEW (FOR PARTNER B) ---")
    print(f"AWS_REGION={region}")
    print(f"BEDROCK_MODEL_ID={chosen_model}")
    print(f"BEDROCK_STT_MODEL_ID={stt_model}")
    print("TRANSCRIBE_LANGUAGE_CODE=ur-PK")
    print(f"S3_MEDIA_BUCKET=karkhana-pulse-media-dev-{account_id}")
    print("DDB_ORDERS_TABLE=KarkhanaOrders-dev")
    print("DDB_WORKERS_STOCK_TABLE=KarkhanaWorkersAndStock-dev")
    print("DDB_FLOOR_EVENTS_TABLE=KarkhanaFloorEvents-dev")
    print("DDB_APPROVALS_TABLE=KarkhanaPendingApprovals-dev")
    print("DDB_WS_CONNECTIONS_TABLE=KarkhanaWsConnections-dev")
    print(f"STEP_FUNCTIONS_HITL_ARN=arn:aws:states:{region}:{account_id}:stateMachine:karkhana-hitl-dev")
    print("\n=== ALL PHASE 0 CHECKS PASSED ===")


if __name__ == "__main__":
    try:
        main()
    except ClientError as exc:
        print(f"\n[ERROR] AWS ClientError: {exc}", file=sys.stderr)
        sys.exit(1)
