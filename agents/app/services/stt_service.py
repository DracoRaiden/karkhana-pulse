"""Speech-to-Text (STT) Service Interface, Bedrock Converse Audio (Voxtral),
Amazon Transcribe (`ur-PK`), & Local Fallback.
"""

from __future__ import annotations

import json
import logging
import time
from abc import ABC, abstractmethod
from pathlib import Path
from typing import Any, Callable
from uuid import uuid4

import boto3
from botocore.config import Config as BotocoreConfig
import httpx

from agents.app.config import Settings, settings as default_settings
from agents.app.services.media_loader import MediaLoader

logger = logging.getLogger(__name__)

SUPPORTED_TRANSCRIBE_FORMATS = {"webm", "mp3", "wav", "mp4", "ogg"}
SUPPORTED_BEDROCK_AUDIO_FORMATS = {
    "mp3",
    "opus",
    "wav",
    "aac",
    "flac",
    "mp4",
    "ogg",
    "mkv",
    "mka",
    "x-aac",
    "m4a",
    "mpeg",
    "mpga",
    "pcm",
    "webm",
}

BEDROCK_AUDIO_TRANSCRIBE_PROMPT = (
    "Transcribe this factory floor voice note spoken in Urdu, Roman Urdu, or English. "
    "Return ONLY the clean verbatim transcript in Roman Urdu / English script "
    "(preserving exact order numbers like Order 402 / ORD-402, piece counts, karigar names, "
    "machine faults, and fabric defects). Do not add commentary or explanations."
)


class SttTranscriptionError(RuntimeError):
    """Raised when Speech-to-Text transcription fails or times out."""


def infer_audio_media_format(audio_s3_key: str) -> str:
    """Infer Amazon Transcribe `MediaFormat` from key extension (defaults to `webm`)."""
    ext = Path(audio_s3_key).suffix.lower().lstrip(".")
    if ext in SUPPORTED_TRANSCRIBE_FORMATS:
        return ext
    if ext == "m4a":
        return "mp4"
    return "webm"


def infer_bedrock_audio_format(
    audio_s3_key: str,
    raw_bytes: bytes | None = None,
) -> str:
    """Infer Bedrock Converse `audio.format` from file extension or magic bytes."""
    ext = Path(audio_s3_key).suffix.lower().lstrip(".")
    if ext in SUPPORTED_BEDROCK_AUDIO_FORMATS:
        return ext

    if raw_bytes:
        if len(raw_bytes) >= 12 and raw_bytes[:4] == b"RIFF" and raw_bytes[8:12] == b"WAVE":
            return "wav"
        if raw_bytes.startswith(b"OggS"):
            return "ogg"
        if raw_bytes.startswith(b"\x1a\x45\xdf\xa3"):
            return "webm"
        if raw_bytes.startswith(b"fLaC"):
            return "flac"
        if len(raw_bytes) >= 8 and raw_bytes[4:8] == b"ftyp":
            return "mp4"
        if raw_bytes.startswith(b"ID3") or raw_bytes[:2] in (b"\xff\xfb", b"\xff\xf3", b"\xff\xf2"):
            return "mp3"

    return "webm"


class SpeechToTextService(ABC):
    """Abstract Speech-to-Text service converting an uploaded audio key into text."""

    @abstractmethod
    def transcribe(self, audio_s3_key: str) -> str:
        """Transcribe uploaded audio into a clean Urdu / Roman Urdu transcript string."""


class LocalFallbackSttService(SpeechToTextService):
    """Deterministic offline STT adapter backed by `agents/fixtures/demo_scenarios.json`."""

    def __init__(self, demo_scenarios_path: Path | None = None) -> None:
        self._scenarios_path = demo_scenarios_path or default_settings.DEMO_SCENARIOS_PATH
        self._fixture_map = self._load_fixture_transcripts()

    def _load_fixture_transcripts(self) -> list[tuple[str, str]]:
        """Build ordered `(needle, transcript)` mappings from demo_scenarios.json."""
        mappings: list[tuple[str, str]] = []
        if not self._scenarios_path.is_file():
            return mappings
        try:
            raw = json.loads(self._scenarios_path.read_text(encoding="utf-8"))
        except Exception as exc:
            logger.warning("Could not parse demo scenarios for local STT: %s", exc)
            return mappings

        for scenario in raw.get("scenarios", []):
            text = (scenario.get("request", {}) or {}).get("text") or ""
            if not text.strip():
                continue
            audio_file = (scenario.get("audioFixtureFilename") or "").strip().lower()
            scenario_id = (scenario.get("scenarioId") or "").strip().lower()
            if audio_file:
                stem = Path(audio_file).stem
                mappings.append((audio_file, text))
                if stem:
                    mappings.append((stem, text))
            if scenario_id:
                mappings.append((scenario_id, text))
        return mappings

    def transcribe(self, audio_s3_key: str) -> str:
        cleaned = (audio_s3_key or "").strip()
        if not cleaned:
            return ""
        lower_key = cleaned.lower()
        for needle, transcript in self._fixture_map:
            if needle in lower_key:
                return transcript
        return f"Voice update uploaded ({cleaned})"


class AwsTranscribeSttService(SpeechToTextService):
    """Amazon Transcribe (`ur-PK`) adapter with bounded polling and safe fallback."""

    def __init__(
        self,
        app_settings: Settings | None = None,
        transcribe_client: Any | None = None,
        http_get: Callable[[str, float], Any] | None = None,
        poll_interval_seconds: float = 1.5,
        timeout_seconds: float = 45.0,
    ) -> None:
        self._settings = app_settings or default_settings
        self._transcribe_client = transcribe_client
        self._http_get = http_get
        self._poll_interval = poll_interval_seconds
        self._timeout = timeout_seconds

    def _get_client(self) -> Any:
        if self._transcribe_client is None:
            self._transcribe_client = boto3.client(
                "transcribe",
                region_name=self._settings.AWS_REGION,
            )
        return self._transcribe_client

    def _fetch_transcript_json(self, uri: str) -> dict[str, Any]:
        if self._http_get is not None:
            result = self._http_get(uri, 15.0)
            if isinstance(result, dict):
                return result
            if hasattr(result, "json"):
                return result.json()
            return json.loads(result)

        response = httpx.get(uri, timeout=15.0)
        response.raise_for_status()
        return response.json()

    def transcribe(self, audio_s3_key: str) -> str:
        if not audio_s3_key or not audio_s3_key.strip():
            return ""

        bucket = self._settings.S3_MEDIA_BUCKET
        if not bucket:
            raise SttTranscriptionError(
                "S3_MEDIA_BUCKET must be configured when STT_MODE='aws_transcribe'."
            )

        media_uri = (
            audio_s3_key
            if audio_s3_key.startswith("s3://")
            else f"s3://{bucket}/{audio_s3_key.lstrip('/')}"
        )
        media_format = infer_audio_media_format(audio_s3_key)
        job_name = f"karkhana-stt-{uuid4().hex[:12]}"
        client = self._get_client()

        client.start_transcription_job(
            TranscriptionJobName=job_name,
            LanguageCode=self._settings.TRANSCRIBE_LANGUAGE_CODE,
            MediaFormat=media_format,
            Media={"MediaFileUri": media_uri},
        )

        deadline = time.monotonic() + self._timeout
        while True:
            resp = client.get_transcription_job(TranscriptionJobName=job_name)
            job = resp.get("TranscriptionJob", {})
            status = job.get("TranscriptionJobStatus")

            if status == "COMPLETED":
                transcript_uri = (job.get("Transcript") or {}).get("TranscriptFileUri")
                if not transcript_uri:
                    raise SttTranscriptionError(
                        f"Transcribe job '{job_name}' completed without TranscriptFileUri."
                    )
                payload = self._fetch_transcript_json(transcript_uri)
                transcripts = (payload.get("results") or {}).get("transcripts") or []
                if not transcripts:
                    return ""
                return str(transcripts[0].get("transcript", "")).strip()

            if status == "FAILED":
                reason = job.get("FailureReason", "Unknown Transcribe error")
                raise SttTranscriptionError(
                    f"Transcribe job '{job_name}' failed: {reason}"
                )

            if time.monotonic() >= deadline:
                raise SttTranscriptionError(
                    f"Transcribe job '{job_name}' timed out after {self._timeout:.1f}s."
                )

            time.sleep(self._poll_interval)


class BedrockAudioSttService(SpeechToTextService):
    """Amazon Bedrock Converse audio STT adapter (e.g. `mistral.voxtral-small-24b-2507`).

    Uses `bedrock-runtime.converse(...)` with an `audio` content block instead of
    `transcribe:StartTranscriptionJob`, avoiding AWS Organization SCP restrictions
    and eliminating async polling latency.
    """

    def __init__(
        self,
        app_settings: Settings | None = None,
        media_loader: MediaLoader | None = None,
        bedrock_runtime_client: Any | None = None,
    ) -> None:
        self._settings = app_settings or default_settings
        self._media_loader = media_loader or MediaLoader(app_settings=self._settings)
        self._client = bedrock_runtime_client

    def _get_client(self) -> Any:
        if self._client is None:
            boto_cfg = BotocoreConfig(
                read_timeout=self._settings.BEDROCK_TIMEOUT_SECONDS,
                connect_timeout=min(10, self._settings.BEDROCK_TIMEOUT_SECONDS),
                retries={"max_attempts": 2, "mode": "standard"},
            )
            self._client = boto3.client(
                "bedrock-runtime",
                region_name=self._settings.AWS_REGION,
                config=boto_cfg,
            )
        return self._client

    def transcribe(self, audio_s3_key: str) -> str:
        cleaned = (audio_s3_key or "").strip()
        if not cleaned:
            return ""

        audio_bytes = self._media_loader.load_bytes(cleaned)
        if not audio_bytes:
            raise SttTranscriptionError(
                f"Audio asset '{cleaned}' could not be loaded for Bedrock audio transcription."
            )

        audio_format = infer_bedrock_audio_format(cleaned, audio_bytes)
        client = self._get_client()

        try:
            response = client.converse(
                modelId=self._settings.BEDROCK_AUDIO_MODEL_ID,
                messages=[
                    {
                        "role": "user",
                        "content": [
                            {
                                "audio": {
                                    "format": audio_format,
                                    "source": {"bytes": audio_bytes},
                                }
                            },
                            {"text": BEDROCK_AUDIO_TRANSCRIBE_PROMPT},
                        ],
                    }
                ],
                inferenceConfig={
                    "temperature": 0.0,
                    "maxTokens": 600,
                },
            )
        except Exception as exc:
            raise SttTranscriptionError(
                f"Bedrock Converse audio STT failed ({self._settings.BEDROCK_AUDIO_MODEL_ID}): {exc}"
            ) from exc

        output = response.get("output") or {}
        message = output.get("message") or {}
        content_blocks = message.get("content") or []
        parts = [
            block["text"].strip()
            for block in content_blocks
            if isinstance(block, dict) and isinstance(block.get("text"), str) and block["text"].strip()
        ]
        transcript = " ".join(parts).strip()
        if not transcript:
            raise SttTranscriptionError(
                f"Bedrock Converse audio model '{self._settings.BEDROCK_AUDIO_MODEL_ID}' returned an empty transcript."
            )
        return transcript


def create_stt_service(
    app_settings: Settings | None = None,
    transcribe_client: Any | None = None,
    media_loader: MediaLoader | None = None,
    bedrock_runtime_client: Any | None = None,
) -> SpeechToTextService:
    """Factory selecting Bedrock Converse Audio, Amazon Transcribe, or local fallback."""
    cfg = app_settings or default_settings
    if cfg.STT_MODE == "bedrock_audio":
        return BedrockAudioSttService(
            app_settings=cfg,
            media_loader=media_loader,
            bedrock_runtime_client=bedrock_runtime_client,
        )
    if cfg.STT_MODE == "aws_transcribe":
        return AwsTranscribeSttService(
            app_settings=cfg,
            transcribe_client=transcribe_client,
        )
    return LocalFallbackSttService(demo_scenarios_path=cfg.DEMO_SCENARIOS_PATH)
