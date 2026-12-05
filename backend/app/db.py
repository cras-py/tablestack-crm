"""Working-copy DuckDB connection manager with thread-safe locking and 1-click sandbox reset."""

from __future__ import annotations

import os
import shutil
import threading
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

import duckdb

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_SOURCE_DB = Path(
    os.environ.get(
        "SYNTHETIC_CRM_DB",
        str(REPO_ROOT.parent / "synthetic-crm" / "data" / "synthetic_crm.duckdb"),
    )
)
WORKING_DB = Path(
    os.environ.get(
        "TABLESTACK_WORKING_DB",
        str(REPO_ROOT / "backend" / "data" / "working_crm.duckdb"),
    )
)

_DB_LOCK = threading.RLock()


def ensure_working_db(force_reset: bool = False) -> Path:
    """Ensure a writable working copy of synthetic_crm.duckdb exists."""
    with _DB_LOCK:
        WORKING_DB.parent.mkdir(parents=True, exist_ok=True)
        if force_reset or not WORKING_DB.exists():
            if not DEFAULT_SOURCE_DB.exists():
                raise FileNotFoundError(
                    f"Source DuckDB not found at {DEFAULT_SOURCE_DB}. "
                    "Run `uv run synthetic-crm generate` in ../synthetic-crm first."
                )
            wal_file = WORKING_DB.with_suffix(".duckdb.wal")
            if wal_file.exists():
                wal_file.unlink()
            shutil.copy2(DEFAULT_SOURCE_DB, WORKING_DB)
        return WORKING_DB


@contextmanager
def get_conn(read_only: bool = True) -> Iterator[duckdb.DuckDBPyConnection]:
    """Yield a DuckDB connection protected by an in-process lock."""
    ensure_working_db(force_reset=False)
    with _DB_LOCK:
        con = duckdb.connect(str(WORKING_DB), read_only=read_only)
        try:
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
