#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "Starting TableStack Mini CRM..."
echo "  Backend API:  http://127.0.0.1:8000 (FastAPI + DuckDB)"
echo "  Frontend App: http://localhost:5173 (Vite + React)"
echo ""

(cd "$ROOT_DIR/backend" && uv run uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload) &
BACK_PID=$!

trap 'kill $BACK_PID 2>/dev/null || true' EXIT

cd "$ROOT_DIR/frontend"
npm run dev
