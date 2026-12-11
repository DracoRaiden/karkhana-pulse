"""AWS Multimodal AI Ingestion Lambda (`karkhana-multimodal-ai-dev`).

Exposes both direct `lambda:InvokeFunction` actions and API Gateway HTTP API routes:
  - `POST /api/ai/transcribe`        -> Bedrock `mistral.voxtral-small-24b-2507` (.webm/.wav/.mp3)
  - `POST /api/ai/inspect-defect`    -> Bedrock `global.amazon.nova-2-lite-v1:0` (`DefectAssessment`)
  - `POST /api/ai/parse-floor-event` -> Unified voice+photo+text triage (`FloorEventParsed`)
  - `POST /api/ai/extract-bootstrap` -> Day-0 WhatsApp `.txt` & *parchi* OCR (`orders`, `workers`, `stock`)

All HTTP responses return strict `camelCase` JSON matching `contracts/API_CONTRACT.md`.
"""

from __future__ import annotations

import base64
import json
import traceback
from typing import Any

from aws_ai import (
    extract_workshop_bootstrap,
    inspect_s3_defect_image,
    parse_multimodal_floor_event,
    transcribe_s3_audio,
)


def _json_response(status_code: int, payload: dict[str, Any]) -> dict[str, Any]:
    return {
        "statusCode": status_code,
        "headers": {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Headers": "*",
            "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
        },
        "body": json.dumps(payload),
    }


def _dispatch_action(action: str, body: dict[str, Any]) -> dict[str, Any]:
    if action == "transcribe":
        audio_key = str(body.get("audioS3Key") or "").strip()
        if not audio_key:
            raise ValueError("Missing required camelCase field: `audioS3Key`.")
        return transcribe_s3_audio(audio_s3_key=audio_key)

    if action == "inspect-defect":
        image_key = str(body.get("imageS3Key") or "").strip()
        if not image_key:
            raise ValueError("Missing required camelCase field: `imageS3Key`.")
        context_text = str(body.get("contextText") or body.get("text") or "").strip()
        return inspect_s3_defect_image(image_s3_key=image_key, context_text=context_text)

    if action == "parse-floor-event":
        return parse_multimodal_floor_event(request_payload=body)

    if action == "extract-bootstrap":
        chat_text = body.get("chatText")
        image_key = body.get("imageS3Key")
        if not chat_text and not image_key:
            raise ValueError("Provide either `chatText` or `imageS3Key`.")
        return extract_workshop_bootstrap(chat_text=chat_text, image_s3_key=image_key)

    raise ValueError(
        f"Unsupported action '{action}'. Expected one of: "
        "transcribe, inspect-defect, parse-floor-event, extract-bootstrap."
    )


def handler(event: dict[str, Any], context: Any) -> dict[str, Any]:
    # Support direct `lambda:InvokeFunction` calls with `{"action": "...", "payload": {...}}`
    if "requestContext" not in event and "action" in event:
        return _dispatch_action(str(event["action"]), event.get("payload") or {})

    http_ctx = (event.get("requestContext") or {}).get("http") or {}
    method = http_ctx.get("method", "POST").upper()
    raw_path = event.get("rawPath", "").rstrip("/")

    if method == "OPTIONS":
        return _json_response(200, {"ok": True})

    raw_body = event.get("body") or "{}"
    if event.get("isBase64Encoded"):
        raw_body = base64.b64decode(raw_body).decode("utf-8")

    try:
        body = json.loads(raw_body)
    except json.JSONDecodeError:
        return _json_response(400, {"detail": "Invalid JSON request body."})

    action = raw_path.split("/api/ai/")[-1] if "/api/ai/" in raw_path else str(body.get("action") or "")

    try:
        result = _dispatch_action(action, body)
        return _json_response(200, result)
    except ValueError as ve:
        return _json_response(422, {"detail": str(ve)})
    except Exception as exc:
        traceback.print_exc()
        return _json_response(500, {"detail": f"Multimodal AI error: {exc}"})
