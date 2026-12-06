"""Working-copy DuckDB connection manager with thread-safe locking, memory caps, and sandbox reset."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import os
import shutil
import threading
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

import duckdb

REPO_ROOT = Path(__file__).resolve().parents[2]


def _env_bool(name: str, default: bool = False) -> bool:
    raw = os.environ.get(name)
    if raw is None:
        return default
    return raw.strip().lower() in ("1", "true", "yes", "on")


def get_source_db_path() -> Path:
    return Path(
        os.environ.get(
            "SYNTHETIC_CRM_DB",
            str(REPO_ROOT.parent / "synthetic-crm" / "data" / "synthetic_crm.duckdb"),
        )
    )


def get_working_db_path() -> Path:
    return Path(
        os.environ.get(
            "TABLESTACK_WORKING_DB",
            str(REPO_ROOT / "backend" / "data" / "working_crm.duckdb"),
        )
    )


def get_demo_mode() -> str:
    mode = os.environ.get("TABLESTACK_DEMO_MODE", "sandbox").strip().lower()
    return "readonly" if mode == "readonly" else "sandbox"


def is_public_mode() -> bool:
    return _env_bool("TABLESTACK_PUBLIC_MODE", default=False)


def get_auto_reset_hours() -> float:
    raw = os.environ.get("TABLESTACK_AUTO_RESET_HOURS", "0").strip()
    try:
        return max(0.0, float(raw))
    except ValueError:
        return 0.0


def get_max_csv_rows() -> int:
    raw = os.environ.get("TABLESTACK_MAX_CSV_ROWS", "50000").strip()
    try:
        return max(100, min(100_000, int(raw)))
    except ValueError:
        return 50_000


_DB_LOCK = threading.RLock()
_LAST_RESET_AT: datetime | None = None


def _iso_utc(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def get_runtime_config() -> dict:
    """Return non-sensitive runtime status for /api/health and the frontend banner."""
    demo_mode = get_demo_mode()
    auto_hours = get_auto_reset_hours() if demo_mode == "sandbox" else 0.0
    next_reset = (
        (_LAST_RESET_AT + timedelta(hours=auto_hours))
        if (_LAST_RESET_AT is not None and auto_hours > 0)
        else None
    )
    return {
        "demo_mode": demo_mode,
        "read_only": demo_mode == "readonly",
        "public_mode": is_public_mode(),
        "auto_reset_hours": auto_hours,
        "max_csv_rows": get_max_csv_rows(),
        "last_reset_at": _iso_utc(_LAST_RESET_AT),
        "next_reset_at": _iso_utc(next_reset),
    }


def ensure_working_db(force_reset: bool = False) -> Path:
    """Ensure a writable working copy of synthetic_crm.duckdb exists (or pristine DB in readonly mode)."""
    global _LAST_RESET_AT
    source_db = get_source_db_path()
    working_db = get_working_db_path()
    with _DB_LOCK:
        if get_demo_mode() == "readonly":
            if not source_db.exists():
                raise FileNotFoundError(
                    f"Source DuckDB not found at {source_db}. "
                    "Run `uv run synthetic-crm generate` in ../synthetic-crm first."
                )
            if _LAST_RESET_AT is None:
                _LAST_RESET_AT = datetime.now(timezone.utc)
            return source_db

        working_db.parent.mkdir(parents=True, exist_ok=True)
        if force_reset or not working_db.exists():
            if not source_db.exists():
                raise FileNotFoundError(
                    f"Source DuckDB not found at {source_db}. "
                    "Run `uv run synthetic-crm generate` in ../synthetic-crm first."
                )
            wal_file = working_db.with_suffix(".duckdb.wal")
            if wal_file.exists():
                wal_file.unlink()
            shutil.copy2(source_db, working_db)
            _LAST_RESET_AT = datetime.now(timezone.utc)
        elif _LAST_RESET_AT is None:
            _LAST_RESET_AT = datetime.now(timezone.utc)
        return working_db


def _apply_duckdb_limits(con: duckdb.DuckDBPyConnection) -> None:
    """Apply optional DuckDB memory/thread limits for small cloud containers (e.g., 512MB Render Free)."""
    mem_limit = os.environ.get("TABLESTACK_DUCKDB_MEMORY_LIMIT", "").strip()
    if mem_limit:
        # Strict allowlist: digits + unit (MB/GB/MiB/GiB)
        safe = "".join(ch for ch in mem_limit if ch.isalnum())
        if safe:
            con.execute(f"SET memory_limit='{safe}'")
    threads_raw = os.environ.get("TABLESTACK_DUCKDB_THREADS", "").strip()
    if threads_raw.isdigit() and int(threads_raw) >= 1:
        con.execute(f"SET threads={int(threads_raw)}")


@contextmanager
def get_conn(read_only: bool = True) -> Iterator[duckdb.DuckDBPyConnection]:
    """Yield a DuckDB connection protected by an in-process lock."""
    db_path = ensure_working_db(force_reset=False)
    effective_ro = True if get_demo_mode() == "readonly" else read_only
    with _DB_LOCK:
        con = duckdb.connect(str(db_path), read_only=effective_ro)
        try:
            _apply_duckdb_limits(con)
            yield con
        finally:
            con.close()


def rows_to_dicts(con: duckdb.DuckDBPyConnection, sql: str, params: list | None = None) -> list[dict]:
    """Execute SQL and return JSON-friendly list of dicts."""
    cur = con.execute(sql, params or [])
    cols = [d[0] for d in cur.description]
    out: list[dict] = []
    for row in cur.fetchall():
        rec = {}
        for c, v in zip(cols, row):
            if hasattr(v, "isoformat"):
                rec[c] = v.isoformat()
            else:
                rec[c] = v
        out.append(rec)
    return out
