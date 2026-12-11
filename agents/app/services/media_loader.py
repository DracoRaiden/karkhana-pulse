"""Unified Media Loader for Local Dev and Amazon S3 storage.

Handles saving/loading raw media bytes (defect photos, voice notes, handwritten
order registers) with strict path-traversal protection and Bedrock Converse
image-format detection.
"""

from __future__ import annotations

import logging
import mimetypes
from pathlib import Path, PurePosixPath
from typing import Any, Literal
from urllib.parse import unquote

import boto3
from botocore.exceptions import BotoCoreError, ClientError

from agents.app.config import REPO_ROOT, Settings, settings as default_settings

logger = logging.getLogger(__name__)

BedrockImageFormat = Literal["jpeg", "png", "webp", "gif"]


class InvalidMediaKeyError(ValueError):
    """Raised when an s3_key violates safe path-traversal constraints."""


def sanitize_s3_key(s3_key: str) -> str:
    """Validate and normalize a relative S3/local media key safely."""
    decoded = unquote(s3_key or "")
    raw = decoded.strip().replace("\\", "/")
    if not raw:
        raise InvalidMediaKeyError("Media key must not be empty.")
    if "\x00" in raw or "\x00" in (s3_key or ""):
        raise InvalidMediaKeyError("Media key contains null byte.")
    if raw.startswith("/") or ":" in raw:
        raise InvalidMediaKeyError(f"Unsafe absolute or drive-prefixed media key: {s3_key!r}")

    parts = PurePosixPath(raw).parts
    if not parts or any(part in ("", ".", "..") for part in parts):
        raise InvalidMediaKeyError(f"Unsafe path traversal segment in media key: {s3_key!r}")

    return "/".join(parts)


def detect_image_format(
    s3_key: str | None = None,
    raw_bytes: bytes | None = None,
) -> BedrockImageFormat:
    """Detect Bedrock Converse image format (`jpeg`, `png`, `webp`, `gif`).

    Checks magic header bytes first, then file extension, defaulting to `jpeg`.
    """
    if raw_bytes:
        if raw_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
            return "png"
        if raw_bytes.startswith(b"\xff\xd8\xff"):
            return "jpeg"
        if len(raw_bytes) >= 12 and raw_bytes[:4] == b"RIFF" and raw_bytes[8:12] == b"WEBP":
            return "webp"
        if raw_bytes.startswith((b"GIF87a", b"GIF89a")):
            return "gif"

    if s3_key:
        ext = Path(s3_key).suffix.lower()
        if ext == ".png":
            return "png"
        if ext == ".webp":
            return "webp"
        if ext == ".gif":
            return "gif"
        if ext in (".jpg", ".jpeg"):
            return "jpeg"

    return "jpeg"


def guess_content_type(
    s3_key: str,
    raw_bytes: bytes | None = None,
) -> str:
    """Infer HTTP Content-Type for serving local media previews cleanly."""
    if raw_bytes:
        if raw_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
            return "image/png"
        if raw_bytes.startswith(b"\xff\xd8\xff"):
            return "image/jpeg"
        if len(raw_bytes) >= 12 and raw_bytes[:4] == b"RIFF" and raw_bytes[8:12] == b"WEBP":
            return "image/webp"
        if raw_bytes.startswith((b"GIF87a", b"GIF89a")):
            return "image/gif"

    ext = Path(s3_key).suffix.lower()
    explicit = {
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".png": "image/png",
        ".webp": "image/webp",
        ".gif": "image/gif",
        ".webm": "audio/webm",
        ".mp3": "audio/mpeg",
        ".wav": "audio/wav",
        ".ogg": "audio/ogg",
        ".mp4": "audio/mp4",
        ".m4a": "audio/mp4",
        ".txt": "text/plain; charset=utf-8",
    }
    if ext in explicit:
        return explicit[ext]
    guessed, _ = mimetypes.guess_type(s3_key)
    return guessed or "application/octet-stream"


class MediaLoader:
    """Unified media persistence and retrieval for `STORAGE_MODE=local` and `aws`."""

    def __init__(
        self,
        app_settings: Settings | None = None,
        s3_client: Any | None = None,
        local_upload_dir: Path | None = None,
    ) -> None:
        self._settings = app_settings or default_settings
        self._s3_client = s3_client
        self._local_upload_dir = (
            local_upload_dir or self._settings.LOCAL_UPLOAD_DIR
        ).resolve()
        self._fixtures_root = (REPO_ROOT / "agents" / "fixtures").resolve()

    @property
    def local_upload_dir(self) -> Path:
        return self._local_upload_dir

    def _get_s3_client(self) -> Any:
        if self._s3_client is None:
            self._s3_client = boto3.client("s3", region_name=self._settings.AWS_REGION)
        return self._s3_client

    def _resolve_local_path(self, safe_key: str) -> Path:
        root = self._local_upload_dir
        target = (root / safe_key).resolve()
        try:
            target.relative_to(root)
        except ValueError as exc:
            raise InvalidMediaKeyError(
                f"Resolved media path escapes upload directory: {safe_key!r}"
            ) from exc
        return target

    def _resolve_fixture_path(self, safe_key: str) -> Path | None:
        """Allow safe read-only fallback into `agents/fixtures/...` for demo media."""
        if not safe_key.startswith("fixtures/"):
            return None
        rel = safe_key[len("fixtures/") :]
        if not rel:
            return None
        target = (self._fixtures_root / rel).resolve()
        try:
            target.relative_to(self._fixtures_root)
        except ValueError as exc:
            raise InvalidMediaKeyError(
                f"Resolved fixture path escapes fixtures directory: {safe_key!r}"
            ) from exc
        return target

    def save_bytes(
        self,
        s3_key: str,
        data: bytes,
        content_type: str | None = None,
    ) -> str:
        """Persist raw bytes either under `LOCAL_UPLOAD_DIR` or into S3."""
        safe_key = sanitize_s3_key(s3_key)
        if self._settings.STORAGE_MODE == "aws" and self._settings.S3_MEDIA_BUCKET:
            client = self._get_s3_client()
            put_kwargs: dict[str, Any] = {
                "Bucket": self._settings.S3_MEDIA_BUCKET,
                "Key": safe_key,
                "Body": data,
            }
            if content_type:
                put_kwargs["ContentType"] = content_type
            client.put_object(**put_kwargs)
            return safe_key

        target = self._resolve_local_path(safe_key)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        return safe_key

    def load_bytes(self, s3_key: str | None) -> bytes | None:
        """Load raw media bytes if available, returning None when absent."""
        if not s3_key or not s3_key.strip():
            return None
        safe_key = sanitize_s3_key(s3_key)

        if self._settings.STORAGE_MODE == "aws" and self._settings.S3_MEDIA_BUCKET:
            try:
                client = self._get_s3_client()
                response = client.get_object(
                    Bucket=self._settings.S3_MEDIA_BUCKET,
                    Key=safe_key,
                )
                body = response.get("Body")
                if body is None:
                    return None
                return body.read()
            except (ClientError, BotoCoreError) as exc:
                logger.warning("Failed to load S3 media %s: %s", safe_key, exc)
                return None

        local_path = self._resolve_local_path(safe_key)
        if local_path.is_file():
            return local_path.read_bytes()

        fixture_path = self._resolve_fixture_path(safe_key)
        if fixture_path is not None and fixture_path.is_file():
            return fixture_path.read_bytes()

        return None

    def get_preview_url(
        self,
        s3_key: str | None,
        expires_in_seconds: int = 900,
    ) -> str | None:
        """Return a browser-accessible preview URL for the given media key."""
        if not s3_key or not s3_key.strip():
            return None
        safe_key = sanitize_s3_key(s3_key)

        if self._settings.STORAGE_MODE == "aws" and self._settings.S3_MEDIA_BUCKET:
            try:
                client = self._get_s3_client()
                return client.generate_presigned_url(
                    "get_object",
                    Params={
                        "Bucket": self._settings.S3_MEDIA_BUCKET,
                        "Key": safe_key,
                    },
                    ExpiresIn=expires_in_seconds,
                )
            except (ClientError, BotoCoreError) as exc:
                logger.warning("Failed to generate S3 preview URL for %s: %s", safe_key, exc)
                return None

        return f"{self._settings.LOCAL_BASE_URL}/api/local-media/{safe_key}"

    def create_presigned_put_url(
        self,
        s3_key: str,
        content_type: str,
        expires_in_seconds: int = 300,
    ) -> str:
        """Return a direct PUT upload URL (S3 pre-signed in aws mode, local route otherwise)."""
        safe_key = sanitize_s3_key(s3_key)
        if self._settings.STORAGE_MODE == "aws" and self._settings.S3_MEDIA_BUCKET:
            client = self._get_s3_client()
            return client.generate_presigned_url(
                "put_object",
                Params={
                    "Bucket": self._settings.S3_MEDIA_BUCKET,
                    "Key": safe_key,
                    "ContentType": content_type,
                },
                ExpiresIn=expires_in_seconds,
            )
        return f"{self._settings.LOCAL_BASE_URL}/api/local-upload/{safe_key}"
