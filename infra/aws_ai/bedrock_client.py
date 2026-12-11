"""Shared low-latency AWS Bedrock & S3 clients + JSON extraction helpers (`ap-southeast-2`)."""

from __future__ import annotations

import json
import os
import re
from functools import lru_cache
from typing import Any

import boto3
from botocore.config import Config

DEFAULT_REGION = "ap-southeast-2"
DEFAULT_NOVA_MODEL_ID = "global.amazon.nova-2-lite-v1:0"
DEFAULT_STT_MODEL_ID = "mistral.voxtral-small-24b-2507"

JSON_FENCE_RE = re.compile(r"```(?:json)?\s*(.*?)\s*```", re.DOTALL | re.IGNORECASE)


def get_region() -> str:
    return os.environ.get("AWS_REGION") or os.environ.get("AWS_DEFAULT_REGION") or DEFAULT_REGION


def get_nova_model_id() -> str:
    return os.environ.get("BEDROCK_MODEL_ID") or DEFAULT_NOVA_MODEL_ID


def get_stt_model_id() -> str:
    return os.environ.get("BEDROCK_STT_MODEL_ID") or DEFAULT_STT_MODEL_ID


def get_media_bucket() -> str:
    bucket = os.environ.get("S3_MEDIA_BUCKET", "").strip()
    if not bucket:
        raise RuntimeError("S3_MEDIA_BUCKET environment variable is not set.")
    return bucket


@lru_cache(maxsize=4)
def bedrock_runtime_client(region: str | None = None) -> Any:
    reg = region or get_region()
    cfg = Config(
        connect_timeout=5,
        read_timeout=28,
        retries={"max_attempts": 2, "mode": "standard"},
    )
    return boto3.client("bedrock-runtime", region_name=reg, config=cfg)


@lru_cache(maxsize=4)
def regional_s3_client(region: str | None = None) -> Any:
    reg = region or get_region()
    return boto3.client(
        "s3",
        region_name=reg,
        endpoint_url=f"https://s3.{reg}.amazonaws.com",
        config=Config(signature_version="s3v4", s3={"addressing_style": "virtual"}),
    )


def fetch_s3_bytes(s3_key: str, bucket: str | None = None, region: str | None = None) -> tuple[bytes, str]:
    """Download object bytes and ContentType from S3_MEDIA_BUCKET."""
    bkt = bucket or get_media_bucket()
    resp = regional_s3_client(region).get_object(Bucket=bkt, Key=s3_key)
    content_type = resp.get("ContentType") or "application/octet-stream"
    return resp["Body"].read(), content_type


def presign_s3_get_url(
    s3_key: str,
    bucket: str | None = None,
    region: str | None = None,
    expires_in: int = 3600,
) -> str:
    """Generate a regional SigV4 pre-signed GET preview URL for defect/parchi photos."""
    bkt = bucket or get_media_bucket()
    return regional_s3_client(region).generate_presigned_url(
        ClientMethod="get_object",
        Params={"Bucket": bkt, "Key": s3_key},
        ExpiresIn=expires_in,
        HttpMethod="GET",
    )


def detect_image_format(image_bytes: bytes, s3_key_or_mime: str = "") -> str:
    """Detect Bedrock Converse image format ('png', 'jpeg', 'webp', 'gif') from magic bytes."""
    if image_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if image_bytes.startswith(b"\xff\xd8\xff"):
        return "jpeg"
    if image_bytes.startswith(b"RIFF") and image_bytes[8:12] == b"WEBP":
        return "webp"
    if image_bytes.startswith((b"GIF87a", b"GIF89a")):
        return "gif"
    hint = s3_key_or_mime.lower()
    if "png" in hint:
        return "png"
    if "webp" in hint:
        return "webp"
    return "jpeg"


def extract_json_object(raw_text: str) -> dict[str, Any]:
    """Robustly parse a JSON object from LLM text (strips markdown fences or outer prose)."""
    cleaned = raw_text.strip()
    fence_match = JSON_FENCE_RE.search(cleaned)
    if fence_match:
        cleaned = fence_match.group(1).strip()

    try:
        parsed = json.loads(cleaned)
        if isinstance(parsed, dict):
            return parsed
    except json.JSONDecodeError:
        pass

    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end != -1 and end > start:
        parsed = json.loads(cleaned[start : end + 1])
        if isinstance(parsed, dict):
            return parsed

    raise ValueError(f"Could not parse JSON object from Bedrock response: {raw_text[:300]}")
