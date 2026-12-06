# ---- Stage 1: Build Vite + React + Tailwind frontend ----
FROM node:22-slim AS frontend-builder
WORKDIR /build/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# ---- Stage 2: Python 3.12 FastAPI + DuckDB runtime ----
FROM python:3.12-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=8000 \
    SYNTHETIC_CRM_DB=/app/data/synthetic_crm.duckdb \
    TABLESTACK_WORKING_DB=/tmp/working_crm.duckdb \
    TABLESTACK_STATIC_DIR=/app/frontend/dist \
    TABLESTACK_DEMO_MODE=sandbox \
    TABLESTACK_PUBLIC_MODE=true \
    TABLESTACK_AUTO_RESET_HOURS=6 \
    TABLESTACK_MAX_CSV_ROWS=10000 \
    TABLESTACK_DUCKDB_MEMORY_LIMIT=180MB \
    TABLESTACK_DUCKDB_THREADS=1

ARG SYNTHETIC_CRM_DB_URL=https://github.com/cras-py/synthetic-crm/releases/download/v1.0.0/synthetic_crm.duckdb

RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

RUN useradd -m -u 1000 appuser

WORKDIR /app

# Install backend Python package dependencies
COPY backend/pyproject.toml /app/backend/pyproject.toml
COPY backend/app /app/backend/app
RUN pip install --no-cache-dir /app/backend

# Fetch deterministic synthetic DuckDB snapshot from GitHub Release
RUN mkdir -p /app/data \
    && curl -fsSL "${SYNTHETIC_CRM_DB_URL}" -o /app/data/synthetic_crm.duckdb \
    && chown -R appuser:appuser /app

# Copy compiled frontend SPA bundle
COPY --from=frontend-builder --chown=appuser:appuser /build/frontend/dist /app/frontend/dist

WORKDIR /app/backend
USER appuser

EXPOSE 8000

# Single worker (--workers 1) preserves DuckDB's in-process writer lock cleanly
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --workers 1"]
