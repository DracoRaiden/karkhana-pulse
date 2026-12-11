"""HTTP API Lambda for `POST /api/upload-url` and `GET /api/health`.

Implements strict `camelCase` JSON matching `UploadUrlRequest` and `UploadUrlResponse`
in `contracts/schemas.py` & `contracts/API_CONTRACT.md`:
  Request:  { "filename": "...", "contentType": "...", "mediaType": "audio"|"image"|"chat_export" }
  Response: { "uploadUrl": "...", "s3Key": "uploads/<mediaType>/...", "expiresInSeconds": 300 }

Uses the explicit regional S3 endpoint (`s3.<region>.amazonaws.com`) with SigV4 virtual-hosted
addressing so browser CORS `PUT` requests succeed immediately without 307 global DNS redirects.
"""

from __future__ import annotations

import base64
import json
import os
import re
import uuid
from datetime import datetime, timezone
from typing import Any

import boto3
from botocore.config import Config

REGION = os.environ.get("AWS_REGION", "ap-southeast-2")
BUCKET_NAME = os.environ["S3_MEDIA_BUCKET"]
EXPIRES_IN_SECONDS = 300
ALLOWED_MEDIA_TYPES = {"audio", "image", "chat_export"}
SAFE_FILENAME_RE = re.compile(r"[^A-Za-z0-9._-]+")

S3_CLIENT = boto3.client(
    "s3",
    region_name=REGION,
    endpoint_url=f"https://s3.{REGION}.amazonaws.com",
    config=Config(signature_version="s3v4", s3={"addressing_style": "virtual"}),
)


def _json_response(status_code: int, payload: dict[str, Any]) -> dict[str, Any]:
    return {
        "statusCode": status_code,
        "headers": {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Headers": "*",
            "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
        },
        "body": json.dumps(payload),
    }


def _sanitize_filename(name: str) -> str:
    basename = os.path.basename(name.strip()) or "upload.bin"
    cleaned = SAFE_FILENAME_RE.sub("_", basename)
    return cleaned[:100] or "upload.bin"


def handler(event: dict[str, Any], context: Any) -> dict[str, Any]:
    http_ctx = (event.get("requestContext") or {}).get("http") or {}
    method = http_ctx.get("method", "POST").upper()
    raw_path = event.get("rawPath", "/api/upload-url")

    if method == "OPTIONS":
        return _json_response(200, {"ok": True})

    if method == "GET" and raw_path.endswith("/health"):
        return _json_response(
            200,
            {
                "status": "ok",
                "region": REGION,
                "mediaBucket": BUCKET_NAME,
                "isSyntheticData": True,
            },
        )

    raw_body = event.get("body") or "{}"
    if event.get("isBase64Encoded"):
        raw_body = base64.b64decode(raw_body).decode("utf-8")

    try:
        body = json.loads(raw_body)
    except json.JSONDecodeError:
        return _json_response(400, {"detail": "Invalid JSON request body."})

    filename = str(body.get("filename") or "").strip()
    content_type = str(body.get("contentType") or "").strip()
    media_type = str(body.get("mediaType") or "").strip()

    if not filename or not content_type or media_type not in ALLOWED_MEDIA_TYPES:
        return _json_response(
            422,
            {
                "detail": (
                    "Required camelCase fields: filename (str), contentType (str), "
                    "mediaType ('audio' | 'image' | 'chat_export')."
                )
            },
        )

    safe_name = _sanitize_filename(filename)
    date_tag = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    short_id = uuid.uuid4().hex[:8]
    s3_key = f"uploads/{media_type}/{date_tag}-{short_id}-{safe_name}"

    upload_url = S3_CLIENT.generate_presigned_url(
        ClientMethod="put_object",
        Params={
            "Bucket": BUCKET_NAME,
            "Key": s3_key,
            "ContentType": content_type,
        },
        ExpiresIn=EXPIRES_IN_SECONDS,
        HttpMethod="PUT",
    )

    return _json_response(
        200,
        {
            "uploadUrl": upload_url,
            "s3Key": s3_key,
            "expiresInSeconds": EXPIRES_IN_SECONDS,
        },
    )
