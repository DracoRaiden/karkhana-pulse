"""Synchronous (<1.2s) Urdu / Roman-Urdu Speech-to-Text via Amazon Bedrock Voxtral.

Uses `mistral.voxtral-small-24b-2507` via `bedrock-runtime.converse` in `ap-southeast-2`.
Automatically detects `.webm` (Opus), `.ogg`, `.m4a`, or `.mp4` browser voice recordings
and transcodes them to 16 kHz mono PCM `.wav` using static `ffmpeg` (`imageio_ffmpeg`
locally or in Lambda Layer) before invoking Bedrock.
"""

from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
import time
from typing import Any

from .bedrock_client import (
    bedrock_runtime_client,
    fetch_s3_bytes,
    get_stt_model_id,
)

KARKHANA_STT_PROMPT = (
    "You are an expert speech-to-text transcriber for a Pakistani garment stitching workshop "
    "(Karkhana). The speaker uses Urdu, Roman Urdu, and English factory terms such as: "
    "Master Tariq, Bilal, Kamran, Sajid, Imran, Farhan, Usman, Naveed, Order 401..406, "
    "ORD-401..ORD-406, hoodies, polo shirts, pieces, stitching, cutting, QC, dispatch, "
    "machine jam, oil stain, bukhar, shift, overtime.\n"
    "Transcribe ONLY what is spoken verbatim into clean Roman Urdu / English text. "
    "Do NOT add explanations, timestamps, markdown fences, or translations. "
    "If there is no intelligible human speech (only silence or test tone), reply: [NO_SPEECH]"
)


def detect_audio_container(audio_bytes: bytes, hint: str = "") -> str:
    """Identify whether bytes are native 'wav' / 'mp3' or require transcoding ('webm', 'ogg', etc.)."""
    if len(audio_bytes) >= 12 and audio_bytes[:4] == b"RIFF" and audio_bytes[8:12] == b"WAVE":
        return "wav"
    if audio_bytes.startswith(b"ID3") or (
        len(audio_bytes) >= 2 and audio_bytes[0] == 0xFF and (audio_bytes[1] & 0xE0) == 0xE0
    ):
        return "mp3"
    if audio_bytes.startswith(b"\x1a\x45\xdf\xa3"):
        return "webm"
    if audio_bytes.startswith(b"OggS"):
        return "ogg"
    if len(audio_bytes) >= 12 and audio_bytes[4:8] == b"ftyp":
        return "m4a"
    lower_hint = hint.lower()
    for ext in ("wav", "mp3", "webm", "ogg", "m4a", "mp4"):
        if ext in lower_hint:
            return ext
    return "webm"


def _resolve_ffmpeg_exe() -> str:
    """Locate an executable ffmpeg binary across Windows E:-drive venv and AWS Lambda Linux."""
    env_bin = os.environ.get("FFMPEG_BINARY")
    if env_bin and os.path.exists(env_bin):
        return env_bin

    # Check AWS Lambda /tmp cache first (if previously copied with +x permissions)
    tmp_ffmpeg = "/tmp/karkhana_ffmpeg"
    if os.name != "nt" and os.path.exists(tmp_ffmpeg) and os.access(tmp_ffmpeg, os.X_OK):
        return tmp_ffmpeg

    try:
        import imageio_ffmpeg

        exe_path = imageio_ffmpeg.get_ffmpeg_exe()
        if os.name != "nt" and not os.access(exe_path, os.X_OK):
            shutil.copyfile(exe_path, tmp_ffmpeg)
            os.chmod(tmp_ffmpeg, 0o755)
            return tmp_ffmpeg
        return exe_path
    except Exception:
        pass

    which_bin = shutil.which("ffmpeg")
    if which_bin:
        return which_bin

    raise RuntimeError(
        "ffmpeg binary not found for .webm/.ogg -> .wav transcoding. "
        "Install `imageio-ffmpeg` or upload 16kHz .wav / .mp3 directly."
    )


def transcode_to_16khz_wav(audio_bytes: bytes, source_ext: str = "webm") -> bytes:
    """Transcode `.webm` (Opus), `.ogg`, or `.m4a` bytes into 16 kHz 16-bit mono PCM WAV."""
    ffmpeg_exe = _resolve_ffmpeg_exe()
    temp_dir = os.environ.get("TEMP") or os.environ.get("TMP") or tempfile.gettempdir()

    with tempfile.TemporaryDirectory(dir=temp_dir if os.path.isdir(temp_dir) else None) as workdir:
        in_path = os.path.join(workdir, f"input.{source_ext}")
        out_path = os.path.join(workdir, "output.wav")
        with open(in_path, "wb") as f_in:
            f_in.write(audio_bytes)

        proc = subprocess.run(
            [
                ffmpeg_exe,
                "-hide_banner",
                "-loglevel",
                "error",
                "-y",
                "-i",
                in_path,
                "-ac",
                "1",
                "-ar",
                "16000",
                "-c:a",
                "pcm_s16le",
                out_path,
            ],
            capture_output=True,
            timeout=15,
            check=False,
        )
        if proc.returncode != 0 or not os.path.exists(out_path):
            stderr_msg = proc.stderr.decode("utf-8", errors="replace")[:300]
            raise RuntimeError(f"ffmpeg transcoding failed (rc={proc.returncode}): {stderr_msg}")

        with open(out_path, "rb") as f_out:
            return f_out.read()


def transcribe_audio_bytes(
    audio_bytes: bytes,
    filename_or_mime: str = "voice.webm",
    region: str | None = None,
    model_id: str | None = None,
) -> dict[str, Any]:
    """Transcribe audio bytes via Bedrock Voxtral, auto-converting .webm/.ogg/.m4a to .wav."""
    t0 = time.perf_counter()
    detected_fmt = detect_audio_container(audio_bytes, filename_or_mime)
    transcoded = False

    if detected_fmt in ("wav", "mp3"):
        bedrock_fmt = detected_fmt
        payload_bytes = audio_bytes
    else:
        payload_bytes = transcode_to_16khz_wav(audio_bytes, source_ext=detected_fmt)
        bedrock_fmt = "wav"
        transcoded = True

    chosen_model = model_id or get_stt_model_id()
    client = bedrock_runtime_client(region)
    resp = client.converse(
        modelId=chosen_model,
        messages=[
            {
                "role": "user",
                "content": [
                    {"audio": {"format": bedrock_fmt, "source": {"bytes": payload_bytes}}},
                    {"text": KARKHANA_STT_PROMPT},
                ],
            }
        ],
        inferenceConfig={"maxTokens": 300, "temperature": 0.0},
    )

    raw_out = resp["output"]["message"]["content"][0]["text"].strip()
    if raw_out.startswith("```"):
        lines = [ln for ln in raw_out.splitlines() if not ln.strip().startswith("```")]
        raw_out = " ".join(lines).strip()

    transcript = "" if raw_out == "[NO_SPEECH]" else raw_out
    latency_ms = round((time.perf_counter() - t0) * 1000, 1)

    return {
        "transcript": transcript,
        "rawModelOutput": raw_out,
        "sourceFormat": detected_fmt,
        "bedrockAudioFormat": bedrock_fmt,
        "transcodedToWav": transcoded,
        "modelId": chosen_model,
        "latencyMs": latency_ms,
    }


def transcribe_s3_audio(
    audio_s3_key: str,
    bucket: str | None = None,
    region: str | None = None,
    model_id: str | None = None,
) -> dict[str, Any]:
    """Download an audio object from `S3_MEDIA_BUCKET` and transcribe via Bedrock Voxtral."""
    audio_bytes, content_type = fetch_s3_bytes(audio_s3_key, bucket=bucket, region=region)
    result = transcribe_audio_bytes(
        audio_bytes=audio_bytes,
        filename_or_mime=f"{audio_s3_key} {content_type}",
        region=region,
        model_id=model_id,
    )
    result["audioS3Key"] = audio_s3_key
    return result
