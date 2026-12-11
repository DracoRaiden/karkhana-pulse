"""Karkhana Pulse Phase 2 — AWS Multimodal AI Ingestion Package (`infra/aws_ai`).

Provides production-ready, low-latency (<4s) AWS Bedrock & S3 wrappers aligned 1-to-1
with `contracts/schemas.py` (`camelCase` wire format) in `ap-southeast-2`:

- `transcribe_audio_bytes` / `transcribe_s3_audio`:
    Synchronous (<1.2s) Urdu & Roman-Urdu speech transcription via Amazon Bedrock
    `mistral.voxtral-small-24b-2507`, with automatic `.webm` (Opus) / `.ogg` / `.m4a`
    -> 16 kHz mono `.wav` transcoding.
- `inspect_defect_image_bytes` / `inspect_s3_defect_image`:
    Garment QC defect classification (`NONE` | `REWORKABLE` | `SCRAP`), material SKU
    impact (`MAT-01`..`MAT-05`), and regional SigV4 pre-signed preview URL generation
    via Amazon Bedrock `global.amazon.nova-2-lite-v1:0`.
- `parse_multimodal_floor_event`:
    Unified multimodal floor triage combining voice + photo + Roman-Urdu text into a
    contract-validated `FloorEventParsed` payload.
- `extract_workshop_bootstrap`:
    Day-0 Digital Twin extraction from WhatsApp `.txt` chat exports or handwritten
    Urdu/English workshop *parchi* images (`Orders`, `Workers`, `MaterialStock`),
    enforcing synthetic phone numbers (`+92-300-0000XXX`) and `isSyntheticData: true`.
"""

from .audio_transcriber import transcribe_audio_bytes, transcribe_s3_audio
from .bootstrap_extractor import extract_workshop_bootstrap
from .floor_event_parser import parse_multimodal_floor_event
from .vision_defect_inspector import inspect_defect_image_bytes, inspect_s3_defect_image

__all__ = [
    "transcribe_audio_bytes",
    "transcribe_s3_audio",
    "inspect_defect_image_bytes",
    "inspect_s3_defect_image",
    "parse_multimodal_floor_event",
    "extract_workshop_bootstrap",
]
