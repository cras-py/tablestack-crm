"""FastAPI application entrypoint for TableStack Mini CRM (API + Production SPA Serving)."""

from __future__ import annotations

import asyncio
from collections import defaultdict, deque
from contextlib import asynccontextmanager
import os
from pathlib import Path
import time

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from app.db import REPO_ROOT, ensure_working_db, get_auto_reset_hours, get_demo_mode
from app.routes.crm import router as crm_router
from app.routes.eda import router as eda_router

# Lightweight in-memory sliding-window per-IP rate limits for expensive/mutating endpoints
_RATE_BUCKETS: dict[str, deque[float]] = defaultdict(deque)


def _match_rate_limit(method: str, path: str) -> tuple[str, int, int] | None:
    """Return (bucket_key, max_requests, window_seconds) if route is rate-limited."""
    if method == "POST" and path == "/api/admin/reset":
        return ("admin_reset", 2, 300)
    if method == "POST" and path == "/api/eda/export-csv":
        return ("export_csv", 10, 60)
    if method == "PATCH" and path.startswith("/api/opportunities/"):
        return ("patch_opp", 30, 60)
    return None


def _client_ip(request: Request) -> str:
    xff = request.headers.get("x-forwarded-for", "")
    if xff:
        return xff.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


async def _auto_reset_loop(hours: float) -> None:
    interval_seconds = max(60.0, hours * 3600.0)
    while True:
        await asyncio.sleep(interval_seconds)
        try:
            ensure_working_db(force_reset=True)
        except Exception:
            # Never crash the background task; retry next interval
            pass


@asynccontextmanager
async def lifespan(_app: FastAPI):
    ensure_working_db(force_reset=False)
    reset_task: asyncio.Task | None = None
    auto_hours = get_auto_reset_hours()
    if auto_hours > 0 and get_demo_mode() == "sandbox":
        reset_task = asyncio.create_task(_auto_reset_loop(auto_hours))
    try:
        yield
    finally:
        if reset_task is not None:
            reset_task.cancel()
            try:
                await reset_task
            except asyncio.CancelledError:
                pass


app = FastAPI(
    title="TableStack Mini CRM & Self-Serve EDA API",
    version="0.2.0",
    lifespan=lifespan,
)

# Env-driven CORS (same-origin production doesn't require cross-origin headers)
_raw_origins = os.environ.get(
    "TABLESTACK_ALLOWED_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173",
)
_allowed_origins = [o.strip() for o in _raw_origins.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def rate_limit_middleware(request: Request, call_next):
    if os.environ.get("TABLESTACK_DISABLE_RATE_LIMIT", "").strip().lower() not in ("1", "true", "yes"):
        rule = _match_rate_limit(request.method, request.url.path)
        if rule is not None:
            bucket_name, max_req, window_s = rule
            key = f"{bucket_name}:{_client_ip(request)}"
            now = time.monotonic()
            q = _RATE_BUCKETS[key]
            while q and (now - q[0]) > window_s:
                q.popleft()
            if len(q) >= max_req:
                retry_after = max(1, int(window_s - (now - q[0])))
                return JSONResponse(
                    status_code=429,
                    content={
                        "detail": f"Rate limit exceeded for {bucket_name}. Please retry in {retry_after}s."
                    },
                    headers={"Retry-After": str(retry_after)},
                )
            q.append(now)
    return await call_next(request)


app.include_router(crm_router)
app.include_router(eda_router)


# Single-container production SPA static serving (when frontend/dist is built)
def _resolve_static_dir() -> Path | None:
    configured = os.environ.get("TABLESTACK_STATIC_DIR", "").strip()
    candidates = [Path(configured)] if configured else [REPO_ROOT / "frontend" / "dist"]
    for cand in candidates:
        if cand.is_dir() and (cand / "index.html").is_file():
            return cand
    return None


_STATIC_DIR = _resolve_static_dir()
if _STATIC_DIR is not None:
    _assets_dir = _STATIC_DIR / "assets"
    if _assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(_assets_dir)), name="assets")

    @app.get("/", include_in_schema=False)
    def serve_spa_root():
        return FileResponse(str(_STATIC_DIR / "index.html"))

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_spa_fallback(full_path: str):
        if full_path.startswith("api/") or full_path == "api":
            return JSONResponse(status_code=404, content={"detail": "Not found"})
        candidate = (_STATIC_DIR / full_path).resolve()
        if candidate.is_file() and str(candidate).startswith(str(_STATIC_DIR.resolve())):
            return FileResponse(str(candidate))
        return FileResponse(str(_STATIC_DIR / "index.html"))
