"""Day-0 Workshop Bootstrap Extractor (WhatsApp `.txt` Export & Handwritten *Parchi* Vision OCR).

Extracts contract-compliant `orders`, `workers`, and `stock` arrays (`camelCase`)
from unstructured WhatsApp group exports (`chatText`) or handwritten Urdu/English
workshop order slips (`imageS3Key`) via Amazon Bedrock `global.amazon.nova-2-lite-v1:0`.

Enforces Hackathon Rule 4 synthetic compliance:
  - `isSyntheticData: true`
  - Synthetic phone format `+92-300-0000XXX` on every `Worker` and `MaterialStock` item.
"""

from __future__ import annotations

import re
from typing import Any

from .bedrock_client import (
    bedrock_runtime_client,
    detect_image_format,
    extract_json_object,
    fetch_s3_bytes,
    get_nova_model_id,
)

SYNTHETIC_PHONE_RE = re.compile(r"^\+92-300-0000\d{3}$")
ALLOWED_STAGES = {"CUTTING", "STITCHING", "QC", "DISPATCH"}
ALLOWED_STATUSES = {"ON_TRACK", "AT_RISK", "DELAYED", "COMPLETED"}


def _sanitize_synthetic_phone(phone: Any, fallback_index: int, prefix_hundreds: int = 100) -> str:
    candidate = str(phone or "").strip()
    if SYNTHETIC_PHONE_RE.match(candidate):
        return candidate
    suffix = min(999, max(1, prefix_hundreds + fallback_index))
    return f"+92-300-0000{suffix:03d}"


def _normalize_orders(raw_orders: list[dict[str, Any]]) -> list[dict[str, Any]]:
    normalized: list[dict[str, Any]] = []
    for idx, item in enumerate(raw_orders, start=1):
        code = str(item.get("orderCode") or f"ORD-40{idx}").strip().upper()
        if not code.startswith("ORD-"):
            digits = re.sub(r"\D+", "", code) or f"40{idx}"
            code = f"ORD-{digits}"
        stage = str(item.get("currentStage") or "STITCHING").strip().upper()
        if stage not in ALLOWED_STAGES:
            stage = "STITCHING"
        status = str(item.get("status") or "ON_TRACK").strip().upper()
        if status not in ALLOWED_STATUSES:
            status = "ON_TRACK"

        total_qty = max(1, int(item.get("totalQty") or 50))
        completed_qty = min(total_qty, max(0, int(item.get("completedQty") or 0)))

        normalized.append(
            {
                "orderId": str(item.get("orderId") or code.lower().replace("ord-", "order-")),
                "orderCode": code,
                "clientName": str(item.get("clientName") or "Synthetic Export Buyer"),
                "productName": str(item.get("productName") or "Garment Batch"),
                "totalQty": total_qty,
                "completedQty": completed_qty,
                "defectQty": max(0, int(item.get("defectQty") or 0)),
                "currentStage": stage,
                "status": status,
                "deadlineIso": str(item.get("deadlineIso") or "2026-12-20T18:00:00+05:00"),
                "latePenaltyPkr": max(0, int(item.get("latePenaltyPkr") or 0)),
                "unitPricePkr": max(0, int(item.get("unitPricePkr") or 1000)),
                "assignedWorkerIds": [str(w) for w in (item.get("assignedWorkerIds") or [])],
                "estimatedHoursRemaining": round(max(0.0, float(item.get("estimatedHoursRemaining") or 8.0)), 1),
                "notes": str(item.get("notes") or "Extracted via Day-0 Bedrock bootstrap."),
            }
        )
    return normalized


def _normalize_workers(raw_workers: list[dict[str, Any]]) -> list[dict[str, Any]]:
    normalized: list[dict[str, Any]] = []
    for idx, item in enumerate(raw_workers, start=1):
        wid = str(item.get("workerId") or f"W-{idx:02d}").strip().upper()
        station = str(item.get("station") or "STITCHING").strip().upper()
        if station not in ALLOWED_STAGES:
            station = "STITCHING"
        normalized.append(
            {
                "workerId": wid,
                "name": str(item.get("name") or f"Karigar {idx}"),
                "role": str(item.get("role") or f"{station.title()} Karigar"),
                "station": station,
                "pieceRatePkr": max(0, int(item.get("pieceRatePkr") or 180)),
                "overtimeHourlyPkr": max(0, int(item.get("overtimeHourlyPkr") or 400)),
                "piecesCompletedToday": max(0, int(item.get("piecesCompletedToday") or 0)),
                "accruedWagePkr": max(0, int(item.get("accruedWagePkr") or 0)),
                "pendingReworkHoldPkr": max(0, int(item.get("pendingReworkHoldPkr") or 0)),
                "isAvailable": bool(item.get("isAvailable", True)),
                "phoneSynthetic": _sanitize_synthetic_phone(item.get("phoneSynthetic"), idx, 100),
            }
        )
    return normalized


def _normalize_stock(raw_stock: list[dict[str, Any]]) -> list[dict[str, Any]]:
    normalized: list[dict[str, Any]] = []
    for idx, item in enumerate(raw_stock, start=1):
        sku = str(item.get("sku") or f"MAT-{idx:02d}").strip().upper()
        normalized.append(
            {
                "sku": sku,
                "name": str(item.get("name") or f"Material {sku}"),
                "unit": str(item.get("unit") or "meters"),
                "currentQty": round(max(0.0, float(item.get("currentQty") or 0.0)), 2),
                "reorderThreshold": round(max(0.0, float(item.get("reorderThreshold") or 10.0)), 2),
                "unitCostPkr": max(0, int(item.get("unitCostPkr") or 500)),
                "supplierName": str(item.get("supplierName") or "Synthetic Textile Supplier"),
                "supplierPhoneSynthetic": _sanitize_synthetic_phone(
                    item.get("supplierPhoneSynthetic"), idx, 200
                ),
            }
        )
    return normalized


BOOTSTRAP_SCHEMA_PROMPT = (
    "You are a Digital Production Twin initializer for a Pakistani garment workshop (synthetic data).\n"
    "Extract all orders, workers (karigars), and raw material stock items mentioned in the input.\n\n"
    "Rules:\n"
    "1. Use strict camelCase keys matching the schema below.\n"
    "2. `currentStage` and `station` MUST be one of: \"CUTTING\", \"STITCHING\", \"QC\", \"DISPATCH\".\n"
    "3. `status` MUST be one of: \"ON_TRACK\", \"AT_RISK\", \"DELAYED\", \"COMPLETED\".\n"
    "4. All phone numbers MUST use synthetic format \"+92-300-0000XXX\" (never invent real phone numbers).\n"
    "5. Assign worker IDs sequentially as \"W-01\", \"W-02\", ... and link `assignedWorkerIds` on each order.\n\n"
    "Return ONLY raw valid JSON (no markdown fences):\n"
    "{\n"
    '  "workshopName": "Al-Faisal Stitching & Export Workshop (Synthetic Data)",\n'
    '  "orders": [\n'
    "    {\n"
    '      "orderId": "order-401", "orderCode": "ORD-401", "clientName": "...", "productName": "...",\n'
    '      "totalQty": 160, "completedQty": 120, "defectQty": 0, "currentStage": "STITCHING",\n'
    '      "status": "ON_TRACK", "deadlineIso": "2026-12-19T18:00:00+05:00",\n'
    '      "latePenaltyPkr": 30000, "unitPricePkr": 2250, "assignedWorkerIds": ["W-02"],\n'
    '      "estimatedHoursRemaining": 6.5, "notes": "..."\n'
    "    }\n"
    "  ],\n"
    '  "workers": [\n'
    "    {\n"
    '      "workerId": "W-01", "name": "Master Tariq", "role": "Senior Stitching Master",\n'
    '      "station": "STITCHING", "pieceRatePkr": 210, "overtimeHourlyPkr": 500,\n'
    '      "piecesCompletedToday": 28, "accruedWagePkr": 5880, "pendingReworkHoldPkr": 0,\n'
    '      "isAvailable": true, "phoneSynthetic": "+92-300-0000101"\n'
    "    }\n"
    "  ],\n"
    '  "stock": [\n'
    "    {\n"
    '      "sku": "MAT-01", "name": "Cotton Pique Fabric — Navy", "unit": "meters",\n'
    '      "currentQty": 26.0, "reorderThreshold": 20.0, "unitCostPkr": 650,\n'
    '      "supplierName": "Faisalabad Looms Co. (Synthetic)", "supplierPhoneSynthetic": "+92-300-0000201"\n'
    "    }\n"
    "  ]\n"
    "}"
)


def extract_workshop_bootstrap(
    chat_text: str | None = None,
    image_s3_key: str | None = None,
    image_bytes: bytes | None = None,
    bucket: str | None = None,
    region: str | None = None,
) -> dict[str, Any]:
    """Extract contract-compliant `orders`, `workers`, and `stock` via Nova 2 Lite."""
    content_blocks: list[dict[str, Any]] = []

    if image_bytes is None and image_s3_key:
        image_bytes, _ = fetch_s3_bytes(image_s3_key, bucket=bucket, region=region)

    if image_bytes is not None:
        img_fmt = detect_image_format(image_bytes, image_s3_key or "")
        content_blocks.append({"image": {"format": img_fmt, "source": {"bytes": image_bytes}}})

    prompt_parts = [BOOTSTRAP_SCHEMA_PROMPT]
    if chat_text:
        prompt_parts.append(f"\nWhatsApp Chat Export / Register Text:\n{chat_text}")
    elif image_bytes is not None:
        prompt_parts.append(
            "\nPerform OCR on the attached handwritten/printed workshop register slip (parchi) "
            "and extract every order, worker, and material stock line."
        )
    else:
        raise ValueError("Provide either `chat_text`, `image_s3_key`, or `image_bytes`.")

    content_blocks.append({"text": "\n".join(prompt_parts)})

    resp = bedrock_runtime_client(region).converse(
        modelId=get_nova_model_id(),
        messages=[{"role": "user", "content": content_blocks}],
        inferenceConfig={"maxTokens": 3200, "temperature": 0.0},
    )
    parsed = extract_json_object(resp["output"]["message"]["content"][0]["text"])

    orders = _normalize_orders(parsed.get("orders") or [])
    workers = _normalize_workers(parsed.get("workers") or [])
    stock = _normalize_stock(parsed.get("stock") or [])

    return {
        "workshopName": str(
            parsed.get("workshopName") or "Al-Faisal Stitching & Export Workshop (Synthetic Data)"
        ),
        "isSyntheticData": True,
        "ordersSeeded": len(orders),
        "workersSeeded": len(workers),
        "stockSeeded": len(stock),
        "orders": orders,
        "workers": workers,
        "stock": stock,
    }
