"""Garment Defect Vision Inspector via Amazon Bedrock `global.amazon.nova-2-lite-v1:0`.

Returns a strict `camelCase` dictionary matching `contracts.schemas.DefectAssessment`:
  - severity: "NONE" | "REWORKABLE" | "SCRAP"
  - defectQty: int
  - defectType: str | None
  - extraMaterialSku: str | None  (calibrated against MAT-01..MAT-05 catalog)
  - extraMaterialQty: float
  - imageS3Key: str | None
  - imagePreviewUrl: str | None
  - confidence: float (0.0..1.0)
  - notes: str
"""

from __future__ import annotations

from typing import Any

from .bedrock_client import (
    bedrock_runtime_client,
    detect_image_format,
    extract_json_object,
    fetch_s3_bytes,
    get_nova_model_id,
    presign_s3_get_url,
)

DEFAULT_MATERIAL_CATALOG = (
    "- MAT-01: Cotton Pique Fabric — Navy (meters, 0.75m per polo shirt on ORD-402)\n"
    "- MAT-02: Cotton Fleece Rolls — Heather Grey (meters, 1.25m per hoodie on ORD-401)\n"
    "- MAT-03: YKK Zippers — 24 inch Matte Black (pieces, 1 per track jacket on ORD-403)\n"
    "- MAT-04: Ribbed Cuffs — Navy & Charcoal (pieces, 2 per sweatshirt/jacket on ORD-404)\n"
    "- MAT-05: Embroidery Thread Cones — Export Grade (cones, ORD-404)"
)

ALLOWED_SEVERITIES = {"NONE", "REWORKABLE", "SCRAP"}


def inspect_defect_image_bytes(
    image_bytes: bytes,
    context_text: str = "",
    image_s3_key: str | None = None,
    image_preview_url: str | None = None,
    region: str | None = None,
    model_id: str | None = None,
) -> dict[str, Any]:
    """Run Nova 2 Lite multimodal QC defect inspection on garment image bytes."""
    img_fmt = detect_image_format(image_bytes, image_s3_key or "")
    chosen_model = model_id or get_nova_model_id()

    prompt = (
        "You are an Export Garment QC Inspector (AQL 1.5 standard) for a Pakistani stitching "
        "workshop (synthetic data).\n"
        "Inspect the attached garment/fabric image alongside the floor message context below.\n\n"
        f"Floor Context: {context_text or 'No text context provided; inspect visual defect.'}\n\n"
        f"Workshop Raw Material Catalog:\n{DEFAULT_MATERIAL_CATALOG}\n\n"
        "Classification Rules:\n"
        "1. Heavy dark oil/grease stains, scorch marks, or large fabric holes cannot be washed "
        "under export AQL 1.5 -> severity MUST be \"SCRAP\", and compute replacement material "
        "(e.g. for ORD-402 Navy Polo shirts: extraMaterialSku=\"MAT-01\", extraMaterialQty = defectQty * 0.75).\n"
        "2. Loose threads, minor skipped stitches, or open seams -> severity=\"REWORKABLE\", "
        "extraMaterialSku=null, extraMaterialQty=0.0.\n"
        "3. Clean undamaged garment -> severity=\"NONE\", defectQty=0.\n\n"
        "Return ONLY raw valid JSON (no markdown fences) with exact camelCase keys:\n"
        "{\n"
        '  "severity": "NONE" | "REWORKABLE" | "SCRAP",\n'
        '  "defectQty": <integer >= 0, inferred from floor context or 1 if defect visible>,\n'
        '  "defectType": <concise snake_case tag like "machine_oil_stain" or "open_seam" or null>,\n'
        '  "extraMaterialSku": <"MAT-01".."MAT-05" or null>,\n'
        '  "extraMaterialQty": <float >= 0.0>,\n'
        '  "confidence": <float between 0.0 and 1.0>,\n'
        '  "notes": "<concise 1-sentence QC assessment>"\n'
        "}"
    )

    resp = bedrock_runtime_client(region).converse(
        modelId=chosen_model,
        messages=[
            {
                "role": "user",
                "content": [
                    {"image": {"format": img_fmt, "source": {"bytes": image_bytes}}},
                    {"text": prompt},
                ],
            }
        ],
        inferenceConfig={"maxTokens": 300, "temperature": 0.0},
    )

    raw_text = resp["output"]["message"]["content"][0]["text"]
    parsed = extract_json_object(raw_text)

    severity = str(parsed.get("severity", "NONE")).upper()
    if severity not in ALLOWED_SEVERITIES:
        severity = "REWORKABLE"

    defect_qty = max(0, int(parsed.get("defectQty") or (0 if severity == "NONE" else 1)))
    extra_qty = round(max(0.0, float(parsed.get("extraMaterialQty") or 0.0)), 2)
    confidence = min(1.0, max(0.0, float(parsed.get("confidence") or 0.9)))
    extra_sku = parsed.get("extraMaterialSku")
    if severity != "SCRAP":
        extra_sku = None
        extra_qty = 0.0

    return {
        "severity": severity,
        "defectQty": defect_qty,
        "defectType": None if severity == "NONE" else (parsed.get("defectType") or "visual_defect"),
        "extraMaterialSku": extra_sku,
        "extraMaterialQty": extra_qty,
        "imageS3Key": image_s3_key,
        "imagePreviewUrl": image_preview_url,
        "confidence": round(confidence, 2),
        "notes": str(parsed.get("notes") or "Multimodal QC assessment completed."),
    }


def inspect_s3_defect_image(
    image_s3_key: str,
    context_text: str = "",
    bucket: str | None = None,
    region: str | None = None,
    model_id: str | None = None,
) -> dict[str, Any]:
    """Fetch defect photo from `S3_MEDIA_BUCKET`, generate preview URL, and inspect via Nova 2 Lite."""
    image_bytes, _ = fetch_s3_bytes(image_s3_key, bucket=bucket, region=region)
    preview_url = presign_s3_get_url(image_s3_key, bucket=bucket, region=region)
    return inspect_defect_image_bytes(
        image_bytes=image_bytes,
        context_text=context_text,
        image_s3_key=image_s3_key,
        image_preview_url=preview_url,
        region=region,
        model_id=model_id,
    )
