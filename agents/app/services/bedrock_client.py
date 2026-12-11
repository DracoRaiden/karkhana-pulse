"""Amazon Bedrock Converse API Multimodal Client (`us.amazon.nova-2-lite-v1:0`).

Uses `boto3.client("bedrock-runtime").converse(...)` with strict Pydantic v2
JSON validation, automatic 1-retry validation repair, and latency/token tracing.
Extended thinking is intentionally omitted on the live floor path for low latency.
"""

from __future__ import annotations

import json
import logging
import re
import time
from dataclasses import dataclass
from typing import Any, TypeVar

import boto3
from botocore.config import Config as BotocoreConfig
from pydantic import BaseModel, ValidationError

from agents.app.config import Settings, settings as default_settings

logger = logging.getLogger(__name__)

T = TypeVar("T", bound=BaseModel)

CODE_FENCE_RE = re.compile(r"^\s*```(?:json)?\s*(.*?)\s*```\s*$", re.DOTALL | re.IGNORECASE)


class BedrockExtractionError(RuntimeError):
    """Raised when Bedrock Converse fails or returns invalid structured JSON after retry."""

    def __init__(
        self,
        message: str,
        *,
        raw_response: str | None = None,
        validation_error: str | None = None,
    ) -> None:
        super().__init__(message)
        self.raw_response = raw_response
        self.validation_error = validation_error


@dataclass(frozen=True)
class BedrockCallMetadata:
    """Latency and token usage telemetry captured from Bedrock Converse calls."""

    model_id: str
    latency_ms: float
    input_tokens: int
    output_tokens: int
    attempts: int
    repaired: bool = False


def strip_markdown_json_fences(raw_text: str) -> str:
    """Strip surrounding ```json ... ``` markdown code fences if present."""
    cleaned = raw_text.strip()
    match = CODE_FENCE_RE.match(cleaned)
    if match:
        return match.group(1).strip()
    return cleaned


def _extract_text_from_converse_response(response: dict[str, Any]) -> str:
    """Extract concatenated text blocks from a Bedrock Converse API response."""
    output = response.get("output") or {}
    message = output.get("message") or {}
    content_blocks = message.get("content") or []
    parts: list[str] = []
    for block in content_blocks:
        if isinstance(block, dict) and "text" in block and isinstance(block["text"], str):
            parts.append(block["text"])
    return "\n".join(parts).strip()


def _parse_and_validate(raw_text: str, response_model: type[T]) -> T:
    """Parse JSON (after fence stripping) and validate strictly with Pydantic v2."""
    cleaned = strip_markdown_json_fences(raw_text)
    try:
        payload = json.loads(cleaned)
    except json.JSONDecodeError:
        # Attempt safe extraction of outermost JSON object if the model added brief wrapper text
        first_brace = cleaned.find("{")
        last_brace = cleaned.rfind("}")
        if first_brace != -1 and last_brace > first_brace:
            candidate = cleaned[first_brace : last_brace + 1]
            payload = json.loads(candidate)
        else:
            raise
    return response_model.model_validate(payload)


class BedrockClient:
    """Injectable Amazon Bedrock Converse multimodal JSON client."""

    def __init__(
        self,
        client: Any | None = None,
        *,
        region_name: str | None = None,
        model_id: str | None = None,
        timeout_seconds: int | None = None,
        app_settings: Settings | None = None,
    ) -> None:
        cfg = app_settings or default_settings
        self.region_name = region_name or cfg.AWS_REGION
        self.model_id = model_id or cfg.BEDROCK_MODEL_ID
        self.timeout_seconds = timeout_seconds or cfg.BEDROCK_TIMEOUT_SECONDS
        self._client = client
        self.last_metadata: BedrockCallMetadata | None = None

    def _get_client(self) -> Any:
        if self._client is None:
            boto_cfg = BotocoreConfig(
                read_timeout=self.timeout_seconds,
                connect_timeout=min(10, self.timeout_seconds),
                retries={"max_attempts": 2, "mode": "standard"},
            )
            self._client = boto3.client(
                "bedrock-runtime",
                region_name=self.region_name,
                config=boto_cfg,
            )
        return self._client

    def converse_json_with_metadata(
        self,
        system_prompt: str,
        user_prompt: str,
        response_model: type[T],
        image_bytes: bytes | None = None,
        image_format: str = "jpeg",
        temperature: float = 0.1,
        max_tokens: int = 1200,
    ) -> tuple[T, BedrockCallMetadata]:
        """Call Bedrock Converse, enforce strict Pydantic JSON output with 1-retry repair."""
        client = self._get_client()

        user_content: list[dict[str, Any]] = []
        if image_bytes:
            user_content.append(
                {
                    "image": {
                        "format": image_format,
                        "source": {"bytes": image_bytes},
                    }
                }
            )
        user_content.append({"text": user_prompt})

        messages: list[dict[str, Any]] = [{"role": "user", "content": user_content}]
        system_blocks = [{"text": system_prompt}] if system_prompt else []

        total_input_tokens = 0
        total_output_tokens = 0
        t0 = time.perf_counter()

        def _invoke(msgs: list[dict[str, Any]], temp: float) -> str:
            nonlocal total_input_tokens, total_output_tokens
            kwargs: dict[str, Any] = {
                "modelId": self.model_id,
                "messages": msgs,
                "inferenceConfig": {
                    "temperature": temp,
                    "maxTokens": max_tokens,
                },
            }
            if system_blocks:
                kwargs["system"] = system_blocks

            resp = client.converse(**kwargs)
            usage = resp.get("usage") or {}
            total_input_tokens += int(usage.get("inputTokens", 0) or 0)
            total_output_tokens += int(usage.get("outputTokens", 0) or 0)
            return _extract_text_from_converse_response(resp)

        # Attempt 1
        try:
            raw_attempt_1 = _invoke(messages, temperature)
        except Exception as exc:
            raise BedrockExtractionError(
                f"Bedrock Converse invocation failed on attempt 1: {exc}"
            ) from exc

        try:
            parsed = _parse_and_validate(raw_attempt_1, response_model)
            meta = BedrockCallMetadata(
                model_id=self.model_id,
                latency_ms=round((time.perf_counter() - t0) * 1000.0, 2),
                input_tokens=total_input_tokens,
                output_tokens=total_output_tokens,
                attempts=1,
                repaired=False,
            )
            self.last_metadata = meta
            return parsed, meta
        except (json.JSONDecodeError, ValidationError, TypeError, ValueError) as err1:
            error_summary = str(err1)
            logger.warning(
                "Bedrock attempt 1 failed JSON/Pydantic validation for %s; running 1 repair retry: %s",
                response_model.__name__,
                error_summary[:300],
            )

        # Attempt 2: concise JSON-repair turn with exact validation error
        schema_json = json.dumps(response_model.model_json_schema(), ensure_ascii=False)
        repair_prompt = (
            "Your previous response was not valid JSON matching the required schema.\n"
            f"Validation/parse error:\n{error_summary}\n\n"
            f"Required JSON schema:\n{schema_json}\n\n"
            "Return ONLY a single valid JSON object matching this schema with no markdown fences or commentary."
        )
        repair_messages = [
            *messages,
            {"role": "assistant", "content": [{"text": raw_attempt_1 or "{}"}]},
            {"role": "user", "content": [{"text": repair_prompt}]},
        ]

        try:
            raw_attempt_2 = _invoke(repair_messages, 0.0)
        except Exception as exc:
            raise BedrockExtractionError(
                f"Bedrock Converse repair invocation failed on attempt 2: {exc}",
                raw_response=raw_attempt_1,
                validation_error=error_summary,
            ) from exc

        try:
            parsed = _parse_and_validate(raw_attempt_2, response_model)
            meta = BedrockCallMetadata(
                model_id=self.model_id,
                latency_ms=round((time.perf_counter() - t0) * 1000.0, 2),
                input_tokens=total_input_tokens,
                output_tokens=total_output_tokens,
                attempts=2,
                repaired=True,
            )
            self.last_metadata = meta
            return parsed, meta
        except (json.JSONDecodeError, ValidationError, TypeError, ValueError) as err2:
            raise BedrockExtractionError(
                f"Bedrock returned invalid JSON for {response_model.__name__} after 1 repair retry: {err2}",
                raw_response=raw_attempt_2,
                validation_error=str(err2),
            ) from err2

    def converse_json(
        self,
        system_prompt: str,
        user_prompt: str,
        response_model: type[T],
        image_bytes: bytes | None = None,
        image_format: str = "jpeg",
        temperature: float = 0.1,
        max_tokens: int = 1200,
    ) -> T:
        """Invoke Bedrock Converse and return strictly validated Pydantic model `T`."""
        parsed, _ = self.converse_json_with_metadata(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            response_model=response_model,
            image_bytes=image_bytes,
            image_format=image_format,
            temperature=temperature,
            max_tokens=max_tokens,
        )
        return parsed
