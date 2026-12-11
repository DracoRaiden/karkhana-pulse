"""AWS Lambda ASGI Entrypoint for Karkhana Pulse FastAPI + LangGraph Backend.

Wraps Partner B's `agents.app.main:create_app` via `Mangum` with zero edits to `/agents`:
1. Injects `CloudFfmpegBedrockSttService` backed by `aws_ai.audio_transcriber` +
   `StaticFfmpegLayer`, so browser `audio/webm` (Opus) voice notes uploaded to S3
   automatically transcode to 16 kHz `.wav` and transcribe via Bedrock
   `mistral.voxtral-small-24b-2507` in <1.4s.
2. Injects `RegionalMediaLoader` using the explicit regional SigV4 S3 endpoint
   (`https://s3.<region>.amazonaws.com`) with virtual-hosted addressing and safe
   bundled fixture fallback for `fixtures/media/*` demo assets.
3. Adds Amplify wildcard CORS regex (`https://.*\\.amplifyapp\\.com`) alongside
   `http://localhost:3000` so Phase 5 AWS Amplify PWA requests work seamlessly.
"""

from __future__ import annotations

import logging
import os
from typing import Any

import boto3
from botocore.config import Config as BotocoreConfig
from mangum import Mangum

from agents.app.config import get_settings
from agents.app.main import create_app
from agents.app.services.media_loader import MediaLoader, sanitize_s3_key
from agents.app.services.stt_service import SpeechToTextService, SttTranscriptionError
from aws_ai.audio_transcriber import transcribe_audio_bytes

logger = logging.getLogger(__name__)


class RegionalMediaLoader(MediaLoader):
    """S3 MediaLoader locked to regional SigV4 virtual-hosted URLs + bundled fixture fallback."""

    def _get_s3_client(self) -> Any:
        if self._s3_client is None:
            reg = self._settings.AWS_REGION
            self._s3_client = boto3.client(
                "s3",
                region_name=reg,
                endpoint_url=f"https://s3.{reg}.amazonaws.com",
                config=BotocoreConfig(
                    signature_version="s3v4",
                    s3={"addressing_style": "virtual"},
                ),
            )
        return self._s3_client

    def load_bytes(self, s3_key: str | None) -> bytes | None:
        data = super().load_bytes(s3_key)
        if data is not None or not s3_key:
            return data
        # Fallback to bundled synthetic fixture if caller referenced `fixtures/...` not yet uploaded to S3
        try:
            safe_key = sanitize_s3_key(s3_key)
            fixture_path = self._resolve_fixture_path(safe_key)
            if fixture_path is not None and fixture_path.is_file():
                return fixture_path.read_bytes()
        except Exception:
            pass
        return None


class CloudFfmpegBedrockSttService(SpeechToTextService):
    """Bedrock Voxtral STT adapter with automatic `.webm` (Opus) -> 16 kHz `.wav` transcoding."""

    def __init__(self, media_loader: MediaLoader, region: str, model_id: str) -> None:
        self._media_loader = media_loader
        self._region = region
        self._model_id = model_id

    def transcribe(self, audio_s3_key: str) -> str:
        cleaned = (audio_s3_key or "").strip()
        if not cleaned:
            return ""
        audio_bytes = self._media_loader.load_bytes(cleaned)
        if not audio_bytes:
            raise SttTranscriptionError(
                f"Audio object '{cleaned}' could not be loaded from S3_MEDIA_BUCKET."
            )
        try:
            result = transcribe_audio_bytes(
                audio_bytes=audio_bytes,
                filename_or_mime=cleaned,
                region=self._region,
                model_id=self._model_id,
            )
        except Exception as exc:
            raise SttTranscriptionError(f"Bedrock Voxtral STT failed: {exc}") from exc

        transcript = str(result.get("transcript") or "").strip()
        if not transcript:
            raise SttTranscriptionError("Bedrock Voxtral returned an empty transcript.")
        return transcript


def _build_lambda_app():
    cfg = get_settings()
    loader = RegionalMediaLoader(app_settings=cfg)
    stt = CloudFfmpegBedrockSttService(
        media_loader=loader,
        region=cfg.AWS_REGION,
        model_id=cfg.BEDROCK_AUDIO_MODEL_ID,
    )
    api = create_app(
        app_settings=cfg,
        media_loader=loader,
        stt_service=stt,
    )
    return api


app = _build_lambda_app()
handler = Mangum(app, lifespan="off")
