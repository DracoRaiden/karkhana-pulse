"""Optional AWS Lambda ASGI Entrypoint for Karkhana Pulse FastAPI.

Allows deploying `agents.app.main:app` directly behind AWS Lambda Function URL
or Amazon API Gateway HTTP API (v2) without restructuring `main.py`.

Deployment Options for Partner A:
    1. AWS App Runner / ECS Fargate / Lambda Web Adapter:
       Use `agents/Dockerfile` directly (no Mangum needed).
    2. Standard AWS Lambda (zip or container image with RIC):
       Install `mangum>=0.19.0` and set Handler to `agents.lambda_handler.handler`.

Note:
    For real-time WebSocket push (`/ws/live`), API Gateway WebSockets + DynamoDB
    Streams (`DDB_WS_CONNECTIONS_TABLE`) handle fan-out independently of HTTP Lambda.
"""

from __future__ import annotations

from agents.app.main import app

try:
    from mangum import Mangum
except ImportError as exc:  # pragma: no cover - optional runtime dependency
    raise ImportError(
        "Optional dependency 'mangum' is required to invoke `agents.lambda_handler.handler` "
        "on AWS Lambda Function URL / API Gateway. Install it with `pip install mangum>=0.19.0`, "
        "or deploy via `agents/Dockerfile` on AWS App Runner / Lambda Web Adapter."
    ) from exc

handler = Mangum(app, lifespan="off")
