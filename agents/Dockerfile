# Karkhana Pulse FastAPI Backend — Production Container Image
# Compatible with AWS App Runner, Amazon ECS Fargate, and AWS Lambda Web Adapter.
#
# Build from the repository root so both `contracts/` and `agents/` are in context:
#   docker build -f agents/Dockerfile -t karkhana-pulse-api .
# Run locally:
#   docker run --rm -p 8000:8000 --env-file .env karkhana-pulse-api

FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PYTHONPATH=/app \
    PORT=8000

WORKDIR /app

# 1. Install Python dependencies first for optimal Docker layer caching
COPY agents/requirements.txt /app/agents/requirements.txt
RUN pip install --no-cache-dir -r /app/agents/requirements.txt

# 2. Copy shared contracts, backend code, fixtures, and package metadata
#    Preserves `from contracts.schemas import ...` and `agents.app.main:app`
COPY pyproject.toml /app/pyproject.toml
COPY contracts/ /app/contracts/
COPY agents/ /app/agents/

# 3. Create non-root runtime user and writable local-upload scratch directory
RUN useradd --create-home --uid 10001 --shell /sbin/nologin appuser \
    && mkdir -p /app/agents/.local_uploads \
    && chown -R appuser:appuser /app

USER appuser

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=3)" || exit 1

CMD ["uvicorn", "agents.app.main:app", "--host", "0.0.0.0", "--port", "8000"]
