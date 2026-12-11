"""Unified Multimodal Floor Event Parser (`FloorEventRequest` -> `FloorEventParsed`).

Combines:
1. Optional `audioS3Key` -> synchronous Bedrock `mistral.voxtral-small-24b-2507` STT
2. Optional `imageS3Key` -> Bedrock `global.amazon.nova-2-lite-v1:0` Defect Vision QC
3. Roman-Urdu / English structured floor event parsing -> `FloorEventParsed` (`camelCase`)
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any

from .audio_transcriber import transcribe_s3_audio
from .bedrock_client import (
    bedrock_runtime_client,
    extract_json_object,
    get_nova_model_id,
)
from .vision_defect_inspector import inspect_s3_defect_image

ALLOWED_STAGES = {"CUTTING", "STITCHING", "QC", "DISPATCH"}

WORKSHOP_ROSTER_CONTEXT = (
    "Active Workshop Orders & Assigned Karigars (Synthetic Data):\n"
    "- ORD-401: Cotton Fleece Hoodies (STITCHING -> Bilal, W-02)\n"
    "- ORD-402: Navy Cotton Polo Shirts (STITCHING -> Master Tariq, W-01; uses MAT-01 Navy Pique 0.75m/pc)\n"
    "- ORD-403: Zip-Up Track Jackets (CUTTING -> Kamran W-03 & Farhan W-06; uses MAT-03 zippers)\n"
    "- ORD-404: Embroidered Crewneck Sweatshirts (QC -> Usman, W-07)\n"
    "- ORD-405: Basic Combed Jersey T-Shirts (STITCHING -> Sajid W-04 & Imran W-05)\n"
    "- ORD-406: Export Cotton Chino Shorts (DISPATCH -> Naveed, W-08)"
)


def _now_pkt_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _normalize_stage(value: Any, fallback: str | None = None) -> str | None:
    if not value:
        return fallback
    up = str(value).strip().upper()
    return up if up in ALLOWED_STAGES else fallback


def parse_multimodal_floor_event(
    request_payload: dict[str, Any],
    bucket: str | None = None,
    region: str | None = None,
) -> dict[str, Any]:
    """Ingest `FloorEventRequest` (`camelCase`) and return `FloorEventParsed` (`camelCase`)."""
    raw_text = request_payload.get("text")
    audio_s3_key = request_payload.get("audioS3Key")
    image_s3_key = request_payload.get("imageS3Key")
    station = _normalize_stage(request_payload.get("station"), "STITCHING") or "STITCHING"
    submitted_by = str(request_payload.get("submittedBy") or "Floor Operator").strip()

    transcript: str | None = None
    if audio_s3_key:
        stt_res = transcribe_s3_audio(audio_s3_key, bucket=bucket, region=region)
        transcript = stt_res.get("transcript") or None

    combined_text = " | ".join(part for part in (raw_text, transcript) if part).strip()

    defect_assessment: dict[str, Any] | None = None
    if image_s3_key:
        defect_assessment = inspect_s3_defect_image(
            image_s3_key=image_s3_key,
            context_text=combined_text,
            bucket=bucket,
            region=region,
        )

    prompt = (
        "You are the AI Floor Manager for Al-Faisal Stitching & Export Workshop (Synthetic Data).\n"
        "Parse the Roman-Urdu / Urdu / English floor update into structured camelCase JSON.\n\n"
        f"{WORKSHOP_ROSTER_CONTEXT}\n\n"
        f"Station Reported From: {station}\n"
        f"Submitted By: {submitted_by}\n"
        f"Floor Message / Voice Transcript: {combined_text or '(Image-only update)'}\n"
        f"Vision QC Result (if image attached): {defect_assessment}\n\n"
        "Extraction Rules:\n"
        "1. Normalize order references like 'Order 402' or '401' to uppercase 'ORD-402', 'ORD-401', etc. "
        "If not explicitly stated, infer from the mentioned worker & station in the roster (e.g. Kamran at CUTTING -> 'ORD-403').\n"
        "2. `stageFrom` and `stageTo` must be one of: \"CUTTING\", \"STITCHING\", \"QC\", \"DISPATCH\", or null.\n"
        "   - If batch completed at STITCHING and sent to QC ('QC bhej rahe hain'), stageFrom=\"STITCHING\", stageTo=\"QC\", goodQty=<completed batch count>.\n"
        "   - If a disruption/stain/absence happens mid-stage, stageFrom=station, stageTo=station, goodQty=0.\n"
        "3. `machineDown`: true if machine jam, breakdown, needle/motor stop is mentioned.\n"
        "4. `workerAbsent`: true if worker is sick/fever ('bukhar'), absent ('nahi aaya' / 'chutti').\n"
        "5. If text mentions a defect (e.g. oil stain / torn seam) WITHOUT an image attached, also populate `textDefect`.\n\n"
        "Return ONLY raw JSON (no markdown fences):\n"
        "{\n"
        '  "orderCode": "ORD-401" | "ORD-402" | "ORD-403" | "ORD-404" | "ORD-405" | "ORD-406" | null,\n'
        '  "stageFrom": "CUTTING" | "STITCHING" | "QC" | "DISPATCH" | null,\n'
        '  "stageTo": "CUTTING" | "STITCHING" | "QC" | "DISPATCH" | null,\n'
        '  "goodQty": <integer >= 0>,\n'
        '  "workerName": "<affected or credited karigar name, e.g. Master Tariq, Bilal, Kamran>" | null,\n'
        '  "machineDown": true | false,\n'
        '  "workerAbsent": true | false,\n'
        '  "textDefect": {\n'
        '    "hasDefect": true | false,\n'
        '    "severity": "NONE" | "REWORKABLE" | "SCRAP",\n'
        '    "defectQty": <integer >= 0>,\n'
        '    "defectType": "<snake_case_type>" | null,\n'
        '    "extraMaterialSku": "MAT-01" | "MAT-02" | "MAT-03" | "MAT-04" | "MAT-05" | null,\n'
        '    "extraMaterialQty": <float >= 0.0>,\n'
        '    "notes": "<brief note>"\n'
        "  }\n"
        "}"
    )

    resp = bedrock_runtime_client(region).converse(
        modelId=get_nova_model_id(),
        messages=[{"role": "user", "content": [{"text": prompt}]}],
        inferenceConfig={"maxTokens": 380, "temperature": 0.0},
    )
    extracted = extract_json_object(resp["output"]["message"]["content"][0]["text"])

    if defect_assessment is None:
        td = extracted.get("textDefect") or {}
        if td.get("hasDefect") and str(td.get("severity", "NONE")).upper() in {"REWORKABLE", "SCRAP"}:
            sev = str(td["severity"]).upper()
            defect_assessment = {
                "severity": sev,
                "defectQty": max(1, int(td.get("defectQty") or 1)),
                "defectType": td.get("defectType") or "reported_defect",
                "extraMaterialSku": td.get("extraMaterialSku") if sev == "SCRAP" else None,
                "extraMaterialQty": round(float(td.get("extraMaterialQty") or 0.0), 2) if sev == "SCRAP" else 0.0,
                "imageS3Key": None,
                "imagePreviewUrl": None,
                "confidence": 0.85,
                "notes": str(td.get("notes") or "Extracted from floor text/voice report."),
            }

    event_tag = datetime.now(timezone.utc).strftime("%Y%m%d")
    event_id = f"evt-{event_tag}-{uuid.uuid4().hex[:6]}"

    return {
        "eventId": event_id,
        "rawText": raw_text,
        "transcript": transcript,
        "station": station,
        "submittedBy": submitted_by,
        "orderCode": extracted.get("orderCode"),
        "stageFrom": _normalize_stage(extracted.get("stageFrom"), station),
        "stageTo": _normalize_stage(extracted.get("stageTo"), station),
        "goodQty": max(0, int(extracted.get("goodQty") or 0)),
        "defectAssessment": defect_assessment,
        "workerName": extracted.get("workerName") or submitted_by,
        "machineDown": bool(extracted.get("machineDown", False)),
        "workerAbsent": bool(extracted.get("workerAbsent", False)),
        "createdAt": _now_pkt_iso(),
    }
