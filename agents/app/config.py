"""Typed runtime configuration for Karkhana Pulse backend."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal

from dotenv import load_dotenv

REPO_ROOT = Path(__file__).resolve().parents[2]
load_dotenv(REPO_ROOT / ".env", override=False)

StorageMode = Literal["local", "aws"]


def _parse_cors_origins(raw: str | None) -> list[str]:
    if not raw or not raw.strip():
        return ["http://localhost:3000", "http://127.0.0.1:3000"]
    return [origin.strip() for origin in raw.split(",") if origin.strip()]


def _parse_storage_mode(raw: str | None) -> StorageMode:
    value = (raw or "local").strip().lower()
    if value == "aws":
        return "aws"
    return "local"


def _resolve_path(env_value: str | None, default_rel: Path) -> Path:
    if not env_value or not env_value.strip():
        return (REPO_ROOT / default_rel).resolve()
    candidate = Path(env_value.strip())
    if candidate.is_absolute():
        return candidate
    return (REPO_ROOT / candidate).resolve()


@dataclass(frozen=True)
class Settings:
    """Typed application settings loaded from `.env` and environment variables."""

    STORAGE_MODE: StorageMode = "local"
    CORS_ORIGINS: list[str] = field(
        default_factory=lambda: ["http://localhost:3000", "http://127.0.0.1:3000"]
    )
    SEED_FILE_PATH: Path = field(
        default_factory=lambda: (REPO_ROOT / "contracts" / "seed_workshop.json").resolve()
    )
    CHAT_FIXTURE_PATH: Path = field(
        default_factory=lambda: (
            REPO_ROOT / "agents" / "fixtures" / "al_faisal_chat_export.txt"
        ).resolve()
    )
    DEMO_SCENARIOS_PATH: Path = field(
        default_factory=lambda: (
            REPO_ROOT / "agents" / "fixtures" / "demo_scenarios.json"
        ).resolve()
    )
    LOCAL_BASE_URL: str = "http://localhost:8000"

    # AWS placeholders matching .env.example (used in Phase 2+)
    AWS_REGION: str = "us-east-1"
    BEDROCK_MODEL_ID: str = "us.amazon.nova-2-lite-v1:0"
    TRANSCRIBE_LANGUAGE_CODE: str = "ur-PK"
    S3_MEDIA_BUCKET: str = ""
    DDB_ORDERS_TABLE: str = ""
    DDB_WORKERS_STOCK_TABLE: str = ""
    DDB_FLOOR_EVENTS_TABLE: str = ""
    DDB_APPROVALS_TABLE: str = ""
    DDB_WS_CONNECTIONS_TABLE: str = ""
    STEP_FUNCTIONS_HITL_ARN: str = ""


def get_settings() -> Settings:
    """Build Settings from the current environment."""
    return Settings(
        STORAGE_MODE=_parse_storage_mode(os.getenv("STORAGE_MODE")),
        CORS_ORIGINS=_parse_cors_origins(os.getenv("CORS_ORIGINS")),
        SEED_FILE_PATH=_resolve_path(
            os.getenv("SEED_FILE_PATH"),
            Path("contracts") / "seed_workshop.json",
        ),
        CHAT_FIXTURE_PATH=_resolve_path(
            os.getenv("CHAT_FIXTURE_PATH"),
            Path("agents") / "fixtures" / "al_faisal_chat_export.txt",
        ),
        DEMO_SCENARIOS_PATH=_resolve_path(
            os.getenv("DEMO_SCENARIOS_PATH"),
            Path("agents") / "fixtures" / "demo_scenarios.json",
        ),
        LOCAL_BASE_URL=os.getenv("LOCAL_BASE_URL", "http://localhost:8000").rstrip("/"),
        AWS_REGION=os.getenv("AWS_REGION", "us-east-1"),
        BEDROCK_MODEL_ID=os.getenv("BEDROCK_MODEL_ID", "us.amazon.nova-2-lite-v1:0"),
        TRANSCRIBE_LANGUAGE_CODE=os.getenv("TRANSCRIBE_LANGUAGE_CODE", "ur-PK"),
        S3_MEDIA_BUCKET=os.getenv("S3_MEDIA_BUCKET", ""),
        DDB_ORDERS_TABLE=os.getenv("DDB_ORDERS_TABLE", ""),
        DDB_WORKERS_STOCK_TABLE=os.getenv("DDB_WORKERS_STOCK_TABLE", ""),
        DDB_FLOOR_EVENTS_TABLE=os.getenv("DDB_FLOOR_EVENTS_TABLE", ""),
        DDB_APPROVALS_TABLE=os.getenv("DDB_APPROVALS_TABLE", ""),
        DDB_WS_CONNECTIONS_TABLE=os.getenv("DDB_WS_CONNECTIONS_TABLE", ""),
        STEP_FUNCTIONS_HITL_ARN=os.getenv("STEP_FUNCTIONS_HITL_ARN", ""),
    )


settings = get_settings()
