"""Self-Serve EDA Studio & RevOps Reports API.

Supports:
- Dynamic dtype-aware schema introspection across 11 CRM objects & RevOps views
- Up to 8 combinable filters (AND / OR) with dtype-specific operators (string, number, boolean, date)
- Grouped & Stacked aggregations for Bar, Horizontal Bar, Line, Area, Stacked Bar, Donut, and Table visuals
- CSV export for both Grouped Summary tables and Filtered Raw Records (up to 50,000 rows)
- Interactive Pipeline Bridge & Account x Pillar LTM Retention Bridge
"""

from __future__ import annotations

import csv
import io
from typing import Any, Literal

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.db import get_conn, get_max_csv_rows, rows_to_dicts

router = APIRouter(prefix="/api/eda", tags=["eda"])

EDA_SOURCES: dict[str, dict[str, Any]] = {
    "opportunities": {
        "label": "Opportunities (Pipeline & Bookings)",
        "base_cte": """
            SELECT
                o.*,
                a.account_name,
                a.cuisine_type,
                a.billing_region,
                u.full_name AS owner_name,
                strftime(DATE_TRUNC('quarter', o.close_date), '%Y') || '-Q' || QUARTER(o.close_date) AS close_quarter,
                strftime(DATE_TRUNC('month', o.close_date), '%Y-%m') AS close_month
            FROM opportunities o
            LEFT JOIN accounts a ON a.account_id = o.account_id
            LEFT JOIN users u ON u.user_id = o.owner_id
        """,
        "default_group": "close_quarter",
        "default_metric": "total_arr",
    },
    "opportunity_line_items": {
        "label": "Opportunity Line Items (Product Bookings)",
        "base_cte": """
            SELECT
                oli.*,
                o.opportunity_name,
                o.segment,
                o.opportunity_type,
                o.stage_name,
                o.is_closed,
                o.is_won,
                o.close_date,
                strftime(DATE_TRUNC('quarter', o.close_date), '%Y') || '-Q' || QUARTER(o.close_date) AS close_quarter,
                p.product_code,
                p.product_name,
                p.product_pillar,
                p.product_family,
                p.revenue_type
            FROM opportunity_line_items oli
            JOIN opportunities o ON o.opportunity_id = oli.opportunity_id
            JOIN products p ON p.product_id = oli.product_id
        """,
        "default_group": "product_pillar",
        "default_metric": "total_arr",
    },
    "accounts": {
        "label": "Accounts (Restaurant Customers & Prospects)",
        "base_cte": """
            SELECT a.*, u.full_name AS owner_name
            FROM accounts a
            LEFT JOIN users u ON u.user_id = a.owner_id
        """,
        "default_group": "segment",
        "default_metric": "location_count",
    },
    "subscriptions": {
        "label": "Subscriptions (Recurring ARR Ledger)",
        "base_cte": """
            SELECT
                s.*,
                a.account_name,
                a.segment,
                a.cuisine_type,
                a.billing_region,
                p.product_code,
                p.product_name,
                p.product_pillar,
                p.product_family
            FROM subscriptions s
            JOIN accounts a ON a.account_id = s.account_id
            JOIN products p ON p.product_id = s.product_id
        """,
        "default_group": "product_pillar",
        "default_metric": "arr",
    },
    "leads": {
        "label": "Leads (Top-of-Funnel & Conversion)",
        "base_cte": """
            SELECT
                l.*,
                strftime(DATE_TRUNC('quarter', l.created_date), '%Y') || '-Q' || QUARTER(l.created_date) AS created_quarter,
                strftime(DATE_TRUNC('month', l.created_date), '%Y-%m') AS created_month
            FROM leads l
        """,
        "default_group": "lead_source",
        "default_metric": "estimated_locations",
    },
    "quotes": {
        "label": "Quotes (CPQ Quotes & Discounting)",
        "base_cte": """
            SELECT
                q.*,
                a.account_name,
                a.segment,
                o.opportunity_name,
                o.stage_name,
                o.is_won
            FROM quotes q
            LEFT JOIN accounts a ON a.account_id = q.account_id
            LEFT JOIN opportunities o ON o.opportunity_id = q.opportunity_id
        """,
        "default_group": "status",
        "default_metric": "net_arr",
    },
    "contracts": {
        "label": "Contracts (Active & Renewed Terms)",
        "base_cte": """
            SELECT c.*, a.account_name, a.segment, a.cuisine_type
            FROM contracts c
            JOIN accounts a ON a.account_id = c.account_id
        """,
        "default_group": "status",
        "default_metric": "contract_arr",
    },
    "vw_account_whitespace": {
        "label": "Whitespace (Cross-Sell TAM by Product & Account)",
        "base_cte": "SELECT * FROM vw_account_whitespace",
        "default_group": "product_pillar",
        "default_metric": "estimated_arr_potential",
    },
    "vw_crm_hygiene_audit": {
        "label": "CRM Hygiene Audit (Open Pipeline Red Flags)",
        "base_cte": """
            SELECT h.*, u.full_name AS owner_name
            FROM vw_crm_hygiene_audit h
            LEFT JOIN opportunities o ON o.opportunity_id = h.opportunity_id
            LEFT JOIN users u ON u.user_id = o.owner_id
        """,
        "default_group": "stage_name",
        "default_metric": "total_arr",
    },
    "products": {
        "label": "Product Catalog (100 Restaurant SaaS SKUs)",
        "base_cte": "SELECT * FROM products",
        "default_group": "product_pillar",
        "default_metric": "list_price",
    },
    "contacts": {
        "label": "Contacts (Buying Committee)",
        "base_cte": """
            SELECT c.*, a.account_name, a.segment, a.cuisine_type
            FROM contacts c
            JOIN accounts a ON a.account_id = c.account_id
        """,
        "default_group": "buying_role",
        "default_metric": None,
    },
}

ALLOWED_AGGS = {"count": "COUNT(*)", "sum": "SUM", "avg": "AVG", "min": "MIN", "max": "MAX"}

OPERATORS_BY_DTYPE: dict[str, set[str]] = {
    "string": {"equals", "not_equals", "contains", "not_contains", "starts_with", "in_list", "is_null", "is_not_null"},
    "number": {"equals", "not_equals", "gt", "gte", "lt", "lte", "between", "is_null", "is_not_null"},
    "boolean": {"is_true", "is_false", "is_null", "is_not_null"},
    "date": {"equals", "after", "before", "between", "is_null", "is_not_null"},
}


def _classify_duckdb_type(raw_type: str) -> str:
    t = raw_type.upper()
    if "BOOL" in t:
        return "boolean"
    if "DATE" in t or "TIME" in t:
        return "date"
    if any(k in t for k in ("INT", "DOUBLE", "FLOAT", "DECIMAL", "NUMERIC", "BIGINT", "HUGEINT")):
        return "number"
    return "string"


def _introspect_columns(con, base_cte: str) -> list[dict[str, str]]:
    desc = con.execute(f"DESCRIBE SELECT * FROM ({base_cte}) _t").fetchall()
    seen: set[str] = set()
    cols: list[dict[str, str]] = []
    for row in desc:
        col_name = str(row[0])
        if col_name in seen:
            continue
        seen.add(col_name)
        cols.append({"name": col_name, "dtype": _classify_duckdb_type(str(row[1])), "raw_type": str(row[1])})
    return cols


class FilterRule(BaseModel):
    column: str
    operator: str = "equals"
    value: str | None = None
    value_to: str | None = None


class ReportRequest(BaseModel):
    source: str
    group_by: str
    stack_by: str | None = None
    agg: str = "sum"
    metric: str | None = None
    filters: list[FilterRule] = Field(default_factory=list, max_length=8)
    filter_logic: Literal["AND", "OR"] = "AND"
    limit: int = 25
    sort_dir: Literal["asc", "desc"] = "desc"
    export_mode: Literal["grouped", "raw"] = "grouped"


@router.get("/schema")
def get_eda_schema() -> dict:
    out = {}
    with get_conn(read_only=True) as con:
        for key, cfg in EDA_SOURCES.items():
            cols = _introspect_columns(con, cfg["base_cte"])
            cnt = int(con.execute(f"SELECT COUNT(*) FROM ({cfg['base_cte']}) _t").fetchone()[0])
            dimensions = [c["name"] for c in cols if c["dtype"] in ("string", "boolean", "date")]
            metrics = [c["name"] for c in cols if c["dtype"] == "number"]
            out[key] = {
                "label": cfg["label"],
                "row_count": cnt,
                "columns": cols,
                "dimensions": dimensions,
                "metrics": metrics,
                "default_group": cfg["default_group"],
                "default_metric": cfg["default_metric"],
            }
    return {"sources": out, "max_filters": 8}


@router.get("/distinct")
def get_distinct_values(source: str, column: str) -> dict:
    if source not in EDA_SOURCES:
        raise HTTPException(status_code=400, detail="Invalid source")
    cfg = EDA_SOURCES[source]
    with get_conn(read_only=True) as con:
        cols = {c["name"]: c["dtype"] for c in _introspect_columns(con, cfg["base_cte"])}
        if column not in cols:
            raise HTTPException(status_code=400, detail="Invalid column")
        rows = con.execute(
            f'SELECT DISTINCT CAST("{column}" AS VARCHAR) AS val FROM ({cfg["base_cte"]}) _t '
            f'WHERE "{column}" IS NOT NULL ORDER BY 1 LIMIT 80'
        ).fetchall()
    return {"values": [r[0] for r in rows]}


def _build_where(filters: list[FilterRule], col_types: dict[str, str], logic: str) -> tuple[str, list[Any]]:
    if len(filters) > 8:
        raise HTTPException(status_code=400, detail="Maximum 8 filters allowed.")

    clauses: list[str] = []
    params: list[Any] = []

    for f in filters:
        if not f.column:
            continue
        if f.column not in col_types:
            raise HTTPException(status_code=400, detail=f"Unknown filter column: {f.column}")
        dtype = col_types[f.column]
        op = f.operator.strip().lower()
        if op not in OPERATORS_BY_DTYPE[dtype]:
            raise HTTPException(status_code=400, detail=f"Operator '{op}' not supported for {dtype} column '{f.column}'")

        col_sql = f'"{f.column}"'
        val = (f.value or "").strip()
        val_to = (f.value_to or "").strip()

        if op == "is_null":
            clauses.append(f"({col_sql} IS NULL OR CAST({col_sql} AS VARCHAR) = '')")
        elif op == "is_not_null":
            clauses.append(f"({col_sql} IS NOT NULL AND CAST({col_sql} AS VARCHAR) != '')")
        elif dtype == "boolean":
            if op == "is_true":
                clauses.append(f"{col_sql} = TRUE")
            elif op == "is_false":
                clauses.append(f"{col_sql} = FALSE")
        elif dtype == "string":
            if val == "":
                continue
            if op == "equals":
                clauses.append(f"CAST({col_sql} AS VARCHAR) ILIKE ?")
                params.append(val)
            elif op == "not_equals":
                clauses.append(f"COALESCE(CAST({col_sql} AS VARCHAR), '') NOT ILIKE ?")
                params.append(val)
            elif op == "contains":
                clauses.append(f"CAST({col_sql} AS VARCHAR) ILIKE ?")
                params.append(f"%{val}%")
            elif op == "not_contains":
                clauses.append(f"COALESCE(CAST({col_sql} AS VARCHAR), '') NOT ILIKE ?")
                params.append(f"%{val}%")
            elif op == "starts_with":
                clauses.append(f"CAST({col_sql} AS VARCHAR) ILIKE ?")
                params.append(f"{val}%")
            elif op == "in_list":
                items = [x.strip() for x in val.split(",") if x.strip()]
                if not items:
                    continue
                placeholders = ", ".join(["?"] * len(items))
                clauses.append(f"LOWER(CAST({col_sql} AS VARCHAR)) IN ({placeholders})")
                params.extend([x.lower() for x in items])
        elif dtype == "number":
            if val == "":
                continue
            try:
                num_v = float(val)
            except ValueError as exc:
                raise HTTPException(status_code=400, detail=f"Invalid numeric filter value '{val}' for {f.column}") from exc
            if op == "equals":
                clauses.append(f"{col_sql} = ?")
                params.append(num_v)
            elif op == "not_equals":
                clauses.append(f"{col_sql} != ?")
                params.append(num_v)
            elif op == "gt":
                clauses.append(f"{col_sql} > ?")
                params.append(num_v)
            elif op == "gte":
                clauses.append(f"{col_sql} >= ?")
                params.append(num_v)
            elif op == "lt":
                clauses.append(f"{col_sql} < ?")
                params.append(num_v)
            elif op == "lte":
                clauses.append(f"{col_sql} <= ?")
                params.append(num_v)
            elif op == "between":
                if val_to == "":
                    clauses.append(f"{col_sql} >= ?")
                    params.append(num_v)
                else:
                    try:
                        num_to = float(val_to)
                    except ValueError as exc:
                        raise HTTPException(status_code=400, detail=f"Invalid numeric upper bound '{val_to}'") from exc
                    clauses.append(f"{col_sql} BETWEEN ? AND ?")
                    params.extend([num_v, num_to])
        elif dtype == "date":
            if val == "":
                continue
            if op == "equals":
                clauses.append(f"CAST({col_sql} AS DATE) = CAST(? AS DATE)")
                params.append(val)
            elif op == "after":
                clauses.append(f"CAST({col_sql} AS DATE) >= CAST(? AS DATE)")
                params.append(val)
            elif op == "before":
                clauses.append(f"CAST({col_sql} AS DATE) <= CAST(? AS DATE)")
                params.append(val)
            elif op == "between":
                if val_to == "":
                    clauses.append(f"CAST({col_sql} AS DATE) >= CAST(? AS DATE)")
                    params.append(val)
                else:
                    clauses.append(f"CAST({col_sql} AS DATE) BETWEEN CAST(? AS DATE) AND CAST(? AS DATE)")
                    params.extend([val, val_to])

    if not clauses:
        return "1=1", []
    joiner = " OR " if logic == "OR" else " AND "
    return "(" + joiner.join(clauses) + ")", params


def _execute_report(req: ReportRequest, raw_limit: int = 50) -> dict[str, Any]:
    if req.source not in EDA_SOURCES:
        raise HTTPException(status_code=400, detail=f"Invalid source: {req.source}")
    cfg = EDA_SOURCES[req.source]

    with get_conn(read_only=True) as con:
        cols = _introspect_columns(con, cfg["base_cte"])
        col_types = {c["name"]: c["dtype"] for c in cols}

        if req.group_by not in col_types:
            raise HTTPException(status_code=400, detail=f"Invalid group_by: {req.group_by}")
        if req.stack_by and req.stack_by not in col_types:
            raise HTTPException(status_code=400, detail=f"Invalid stack_by: {req.stack_by}")
        if req.agg not in ALLOWED_AGGS:
            raise HTTPException(status_code=400, detail=f"Invalid agg: {req.agg}")

        if req.agg == "count":
            metric_expr = "COUNT(*)::DOUBLE"
        else:
            if not req.metric or col_types.get(req.metric) != "number":
                raise HTTPException(status_code=400, detail=f"Numeric metric required for {req.agg}: {req.metric}")
            metric_expr = f'ROUND({ALLOWED_AGGS[req.agg]}("{req.metric}"), 2)'

        where_sql, params = _build_where(req.filters, col_types, req.filter_logic)
        grp_col = f'"{req.group_by}"'
        order_dir = "ASC" if req.sort_dir == "asc" else "DESC"
        is_time_dim = req.group_by.endswith(("_quarter", "_month", "_date")) or col_types[req.group_by] == "date"
        order_expr = "label ASC" if is_time_dim else f"value {order_dir}"

        total_matching = int(
            con.execute(f"SELECT COUNT(*) FROM ({cfg['base_cte']}) _t WHERE {where_sql}", params).fetchone()[0]
        )

        grouped = rows_to_dicts(
            con,
            f"""
            SELECT
                COALESCE(CAST({grp_col} AS VARCHAR), '(Blank)') AS label,
                COUNT(*) AS record_count,
                COALESCE({metric_expr}, 0.0) AS value
            FROM ({cfg['base_cte']}) _t
            WHERE {where_sql}
            GROUP BY 1
            ORDER BY {order_expr}
            LIMIT ?
            """,
            [*params, max(1, min(req.limit, 100))],
        )

        stacked_series: list[dict[str, Any]] = []
        stack_keys: list[str] = []
        if req.stack_by and req.stack_by != req.group_by:
            stk_col = f'"{req.stack_by}"'
            raw_stk = rows_to_dicts(
                con,
                f"""
                SELECT
                    COALESCE(CAST({grp_col} AS VARCHAR), '(Blank)') AS label,
                    COALESCE(CAST({stk_col} AS VARCHAR), '(Blank)') AS stack_key,
                    COALESCE({metric_expr}, 0.0) AS value
                FROM ({cfg['base_cte']}) _t
                WHERE {where_sql}
                GROUP BY 1, 2
                """,
                params,
            )
            # Keep top 8 stack keys by total value
            key_totals: dict[str, float] = {}
            for r in raw_stk:
                key_totals[r["stack_key"]] = key_totals.get(r["stack_key"], 0.0) + float(r["value"])
            stack_keys = [k for k, _ in sorted(key_totals.items(), key=lambda kv: kv[1], reverse=True)[:8]]

            # Pivot aligned to grouped labels
            lookup: dict[tuple[str, str], float] = {(r["label"], r["stack_key"]): float(r["value"]) for r in raw_stk}
            for g in grouped:
                row_obj: dict[str, Any] = {"label": g["label"], "_total": float(g["value"])}
                for sk in stack_keys:
                    row_obj[sk] = round(lookup.get((g["label"], sk), 0.0), 2)
                stacked_series.append(row_obj)

        sample_rows = rows_to_dicts(
            con,
            f"SELECT * FROM ({cfg['base_cte']}) _t WHERE {where_sql} LIMIT ?",
            [*params, raw_limit],
        )

    vals = [float(r["value"]) for r in grouped]
    return {
        "source": req.source,
        "group_by": req.group_by,
        "stack_by": req.stack_by,
        "agg": req.agg,
        "metric": req.metric or "count",
        "total_matching_rows": total_matching,
        "summary": {
            "groups": len(grouped),
            "sum": round(sum(vals), 2),
            "avg": round(sum(vals) / len(vals), 2) if vals else 0.0,
            "max": round(max(vals), 2) if vals else 0.0,
            "min": round(min(vals), 2) if vals else 0.0,
        },
        "series": grouped,
        "stacked_series": stacked_series,
        "stack_keys": stack_keys,
        "sample_rows": sample_rows,
    }


@router.post("/report")
def run_report(req: ReportRequest) -> dict:
    return _execute_report(req, raw_limit=50)


@router.post("/export-csv")
def export_report_csv(req: ReportRequest) -> StreamingResponse:
    if req.export_mode == "raw":
        res = _execute_report(req, raw_limit=get_max_csv_rows())
        rows = res["sample_rows"]
        filename = f"tablestack-{req.source}-filtered-records.csv"
    else:
        res = _execute_report(req, raw_limit=1)
        if res["stacked_series"] and res["stack_keys"]:
            rows = res["stacked_series"]
            filename = f"tablestack-{req.source}-by-{req.group_by}-x-{req.stack_by}.csv"
        else:
            rows = res["series"]
            filename = f"tablestack-{req.source}-by-{req.group_by}.csv"

    buf = io.StringIO()
    if rows:
        fieldnames = list(rows[0].keys())
        writer = csv.DictWriter(buf, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)
    else:
        buf.write("No matching records\n")
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


def _pipeline_bridge_sql(segment: str = "", opportunity_type: str = "") -> tuple[str, list[Any]]:
    """Build reusable CTE computing per-OLI bridge classification for any period/window + optional filters."""
    extra_clauses: list[str] = []
    extra_params: list[Any] = []
    if segment:
        extra_clauses.append("segment = ?")
        extra_params.append(segment)
    if opportunity_type:
        extra_clauses.append("opportunity_type = ?")
        extra_params.append(opportunity_type)
    extra_sql = (" AND " + " AND ".join(extra_clauses)) if extra_clauses else ""

    cte = f"""
    WITH s1 AS (
        SELECT
            opportunity_line_item_id, opportunity_id, account_id, owner_id,
            segment, opportunity_type, stage_name, close_date, push_count,
            is_closed, is_won, total_arr
        FROM opportunity_line_item_history
        WHERE valid_from <= CAST(? AS DATE)
          AND (valid_to IS NULL OR valid_to > CAST(? AS DATE))
          AND is_active_line = TRUE
          {extra_sql}
    ),
    s2 AS (
        SELECT
            opportunity_line_item_id, opportunity_id, account_id, owner_id,
            segment, opportunity_type, stage_name, close_date, push_count,
            is_closed, is_won, total_arr
        FROM opportunity_line_item_history
        WHERE valid_from <= CAST(? AS DATE)
          AND (valid_to IS NULL OR valid_to > CAST(? AS DATE))
          AND is_active_line = TRUE
          {extra_sql}
    ),
    combined AS (
        SELECT
            COALESCE(s1.opportunity_line_item_id, s2.opportunity_line_item_id) AS oli_id,
            COALESCE(s1.opportunity_id, s2.opportunity_id) AS opportunity_id,
            COALESCE(s1.account_id, s2.account_id) AS account_id,
            COALESCE(s2.owner_id, s1.owner_id) AS owner_id,
            COALESCE(s2.segment, s1.segment) AS segment,
            COALESCE(s2.opportunity_type, s1.opportunity_type) AS opportunity_type,
            s1.stage_name AS stage_from,
            s2.stage_name AS stage_to,
            s1.close_date AS cd1,
            s2.close_date AS cd2,
            COALESCE(s2.push_count, s1.push_count, 0) AS push_count,
            (s1.opportunity_line_item_id IS NOT NULL AND NOT s1.is_closed AND s1.close_date BETWEEN CAST(? AS DATE) AND CAST(? AS DATE)) AS in_s1,
            (s2.opportunity_line_item_id IS NOT NULL AND NOT s2.is_closed AND s2.close_date BETWEEN CAST(? AS DATE) AND CAST(? AS DATE)) AS in_s2,
            (s1.opportunity_line_item_id IS NOT NULL AND NOT s1.is_closed) AS open_s1,
            (s2.opportunity_line_item_id IS NOT NULL AND NOT s2.is_closed) AS open_s2,
            (s1.opportunity_line_item_id IS NULL) AS created_after_d1,
            COALESCE(s1.total_arr, 0.0) AS arr1,
            COALESCE(s2.total_arr, 0.0) AS arr2,
            COALESCE(s2.is_closed, FALSE) AS closed_s2,
            COALESCE(s2.is_won, FALSE) AS won_s2
        FROM s1
        FULL OUTER JOIN s2 ON s1.opportunity_line_item_id = s2.opportunity_line_item_id
    ),
    classified AS (
        SELECT
            *,
            CASE WHEN in_s1 THEN arr1 ELSE 0.0 END AS b_01,
            CASE
                WHEN created_after_d1 AND in_s2 THEN arr2
                WHEN created_after_d1 AND closed_s2 AND cd2 BETWEEN CAST(? AS DATE) AND CAST(? AS DATE) THEN arr2
                ELSE 0.0
            END AS b_02,
            CASE WHEN open_s1 AND cd1 > CAST(? AS DATE) AND in_s2 THEN arr2 ELSE 0.0 END AS b_03,
            CASE WHEN open_s1 AND cd1 < CAST(? AS DATE) AND in_s2 THEN arr2 ELSE 0.0 END AS b_04,
            CASE
                WHEN in_s1 AND in_s2 AND arr2 > arr1 THEN arr2 - arr1
                WHEN in_s1 AND closed_s2 AND arr2 > arr1 THEN arr2 - arr1
                ELSE 0.0
            END AS b_05,
            CASE
                WHEN in_s1 AND in_s2 AND arr2 < arr1 THEN -(arr1 - arr2)
                WHEN in_s1 AND closed_s2 AND arr2 < arr1 THEN -(arr1 - arr2)
                ELSE 0.0
            END AS b_06,
            CASE WHEN in_s1 AND open_s2 AND cd2 > CAST(? AS DATE) THEN -arr1 ELSE 0.0 END AS b_07,
            CASE WHEN in_s1 AND open_s2 AND cd2 < CAST(? AS DATE) THEN -arr1 ELSE 0.0 END AS b_08,
            CASE
                WHEN in_s1 AND closed_s2 AND won_s2 THEN -arr2
                WHEN created_after_d1 AND closed_s2 AND won_s2 AND cd2 BETWEEN CAST(? AS DATE) AND CAST(? AS DATE) THEN -arr2
                ELSE 0.0
            END AS b_09,
            CASE
                WHEN in_s1 AND closed_s2 AND NOT won_s2 THEN -arr2
                WHEN created_after_d1 AND closed_s2 AND NOT won_s2 AND cd2 BETWEEN CAST(? AS DATE) AND CAST(? AS DATE) THEN -arr2
                ELSE 0.0
            END AS b_10,
            CASE WHEN in_s2 THEN arr2 ELSE 0.0 END AS b_11
        FROM combined
    )
    """
    return cte, extra_params


def _pipeline_bridge_params(
    p_start: str, p_end: str, from_date: str, to_date: str, extra_params: list[Any]
) -> list[Any]:
    return [
        from_date, from_date, *extra_params,
        to_date, to_date, *extra_params,
        p_start, p_end,
        p_start, p_end,
        p_start, p_end,
        p_end, p_start,
        p_end, p_start,
        p_start, p_end,
        p_start, p_end,
    ]


BRIDGE_BUCKET_META: list[tuple[str, str, str]] = [
    ("01_beginning_open_pipeline", "Beg. Open", "b_01"),
    ("02_new_pipeline_created", "New Created", "b_02"),
    ("03_pulled_in_from_future", "Pulled In", "b_03"),
    ("04_pushed_in_from_prior", "Pushed In", "b_04"),
    ("05_value_expanded", "Expanded", "b_05"),
    ("06_value_contracted", "Contracted", "b_06"),
    ("07_pushed_out_to_future", "Slipped Out", "b_07"),
    ("08_pulled_earlier", "Pulled Early", "b_08"),
    ("09_closed_won", "Closed Won", "b_09"),
    ("10_closed_lost", "Closed Lost", "b_10"),
    ("11_ending_open_pipeline", "End. Open", "b_11"),
]
BUCKET_COL_MAP = {k: col for k, _, col in BRIDGE_BUCKET_META}


@router.get("/pipeline-bridge")
def get_pipeline_bridge(
    p_start: str = Query("2026-10-01"),
    p_end: str = Query("2026-12-31"),
    from_date: str = Query("2026-10-01"),
    to_date: str = Query("2026-12-05"),
    segment: str = Query(""),
    opportunity_type: str = Query(""),
) -> dict:
    cte, extra_params = _pipeline_bridge_sql(segment, opportunity_type)
    params = _pipeline_bridge_params(p_start, p_end, from_date, to_date, extra_params)

    union_parts = [
        f"""
        SELECT
            '{b_key}' AS bucket,
            '{b_lbl}' AS label,
            ROUND(SUM({b_col}), 2) AS arr,
            COUNT(DISTINCT CASE WHEN ABS({b_col}) > 0.001 THEN opportunity_id END) AS opp_count
        FROM classified
        """
        for b_key, b_lbl, b_col in BRIDGE_BUCKET_META
    ]
    sql = cte + "\nUNION ALL\n".join(union_parts)

    with get_conn(read_only=True) as con:
        rows = rows_to_dicts(con, sql, params)

    bmap = {r["bucket"]: float(r["arr"]) for r in rows}
    beg = bmap.get("01_beginning_open_pipeline", 0.0)
    end = bmap.get("11_ending_open_pipeline", 0.0)
    calc = round(sum(v for k, v in bmap.items() if k != "11_ending_open_pipeline"), 2)
    diff = round(calc - end, 2)
    won = abs(bmap.get("09_closed_won", 0.0))
    lost = abs(bmap.get("10_closed_lost", 0.0))
    slipped = abs(bmap.get("07_pushed_out_to_future", 0.0))
    inflows = round(
        bmap.get("02_new_pipeline_created", 0.0)
        + bmap.get("03_pulled_in_from_future", 0.0)
        + bmap.get("04_pushed_in_from_prior", 0.0)
        + bmap.get("05_value_expanded", 0.0),
        2,
    )
    return {
        "buckets": rows,
        "tie_out_diff": diff,
        "summary": {
            "beginning_arr": beg,
            "ending_arr": end,
            "net_change_arr": round(end - beg, 2),
            "gross_inflows_arr": inflows,
            "closed_won_arr": won,
            "closed_lost_arr": lost,
            "slipped_out_arr": slipped,
            "resolved_win_rate_pct": round(100.0 * won / (won + lost), 1) if (won + lost) > 0 else 0.0,
            "slippage_rate_pct": round(100.0 * slipped / beg, 1) if beg > 0 else 0.0,
        },
    }


@router.get("/pipeline-bridge/deals")
def get_pipeline_bridge_deals(
    bucket: str = Query(...),
    p_start: str = Query("2026-10-01"),
    p_end: str = Query("2026-12-31"),
    from_date: str = Query("2026-10-01"),
    to_date: str = Query("2026-12-05"),
    segment: str = Query(""),
    opportunity_type: str = Query(""),
) -> dict:
    """Return every opportunity contributing to a clicked pipeline bridge bar, with full CRM attributes."""
    if bucket not in BUCKET_COL_MAP:
        raise HTTPException(status_code=400, detail=f"Invalid bridge bucket: {bucket}")
    b_col = BUCKET_COL_MAP[bucket]
    cte, extra_params = _pipeline_bridge_sql(segment, opportunity_type)
    params = _pipeline_bridge_params(p_start, p_end, from_date, to_date, extra_params)

    sql = (
        cte
        + f"""
        , opp_agg AS (
            SELECT
                opportunity_id,
                ANY_VALUE(account_id) AS account_id,
                ANY_VALUE(owner_id) AS owner_id,
                ANY_VALUE(segment) AS segment,
                ANY_VALUE(opportunity_type) AS opportunity_type,
                MAX(stage_from) AS stage_from,
                MAX(stage_to) AS stage_to,
                MIN(cd1) AS close_date_from,
                MAX(cd2) AS close_date_to,
                MAX(push_count) AS push_count_snap,
                ROUND(SUM(arr1), 2) AS arr_from,
                ROUND(SUM(arr2), 2) AS arr_to,
                ROUND(SUM({b_col}), 2) AS bucket_arr,
                COUNT(DISTINCT oli_id) AS line_count
            FROM classified
            WHERE ABS({b_col}) > 0.001
            GROUP BY opportunity_id
        )
        SELECT
            oa.opportunity_id,
            o.opportunity_name,
            oa.account_id,
            a.account_name,
            a.cuisine_type,
            a.location_count,
            u.full_name AS owner_name,
            oa.segment,
            oa.opportunity_type,
            oa.stage_from,
            oa.stage_to,
            oa.close_date_from,
            oa.close_date_to,
            CASE
                WHEN oa.close_date_from IS NOT NULL AND oa.close_date_to IS NOT NULL
                THEN DATEDIFF('day', oa.close_date_from, oa.close_date_to)
                ELSE NULL
            END AS days_moved,
            oa.arr_from,
            oa.arr_to,
            oa.bucket_arr,
            oa.line_count,
            o.push_count,
            o.next_step,
            o.closed_lost_reason,
            o.primary_quote_id,
            o.lead_source,
            o.is_closed,
            o.is_won
        FROM opp_agg oa
        JOIN opportunities o ON o.opportunity_id = oa.opportunity_id
        JOIN accounts a ON a.account_id = oa.account_id
        LEFT JOIN users u ON u.user_id = oa.owner_id
        ORDER BY ABS(oa.bucket_arr) DESC
        """
    )

    with get_conn(read_only=True) as con:
        deals = rows_to_dicts(con, sql, params)

    total_bucket_arr = round(sum(float(d["bucket_arr"]) for d in deals), 2)
    return {
        "bucket": bucket,
        "deal_count": len(deals),
        "total_bucket_arr": total_bucket_arr,
        "deals": deals,
    }


RETENTION_BUCKET_META: list[tuple[str, str, str, str]] = [
    ("prior_arr", "Prior ARR", "prior_arr", "base"),
    ("logo_churn", "Logo Churn", "logo_churn", "neg"),
    ("product_churn", "Product Churn", "product_churn", "neg"),
    ("downsell", "Downsell", "downsell", "neg"),
    ("retained_gross", "Retained (GRR)", "(prior_arr + logo_churn + product_churn + downsell)", "total"),
    ("cross_sell", "Cross-sell", "cross_sell", "pos"),
    ("upsell", "Upsell", "upsell", "pos"),
    ("retained_net", "Net Ret. (NRR)", "(prior_arr + logo_churn + product_churn + downsell + cross_sell + upsell)", "total"),
    ("new_logos", "New Logos", "new_logos", "pos"),
    ("ending_arr", "Ending ARR", "ending_arr", "total"),
]
RETENTION_BUCKET_EXPR = {k: expr for k, _, expr, _ in RETENTION_BUCKET_META}


def _retention_filter_sql(segment: str = "", product_pillar: str = "") -> tuple[str, list[Any]]:
    clauses = ["1=1"]
    params: list[Any] = []
    if segment:
        clauses.append("segment = ?")
        params.append(segment)
    if product_pillar:
        clauses.append("product_pillar = ?")
        params.append(product_pillar)
    return " AND ".join(clauses), params


@router.get("/retention-bridge")
def get_retention_bridge(
    start_date: str = Query("2025-11-30"),
    end_date: str = Query("2026-11-30"),
    segment: str = Query(""),
    product_pillar: str = Query(""),
) -> dict:
    where_sql, f_params = _retention_filter_sql(segment, product_pillar)

    with get_conn(read_only=True) as con:
        rows = rows_to_dicts(
            con,
            f"""
            WITH detail AS (
                SELECT * FROM ltm_arr_bridge_account_pillar(CAST(? AS DATE), CAST(? AS DATE))
                WHERE {where_sql}
            ),
            by_pillar AS (
                SELECT
                    product_pillar AS grouping_label,
                    'Pillar' AS grain,
                    ROUND(SUM(prior_arr), 2) AS prior_arr,
                    ROUND(SUM(logo_churn), 2) AS logo_churn,
                    ROUND(SUM(product_churn), 2) AS product_churn,
                    ROUND(SUM(downsell), 2) AS downsell,
                    ROUND(100.0 * (SUM(prior_arr) + SUM(logo_churn) + SUM(product_churn) + SUM(downsell)) / NULLIF(SUM(prior_arr), 0), 2) AS grr_pct,
                    ROUND(SUM(cross_sell), 2) AS cross_sell,
                    ROUND(SUM(upsell), 2) AS upsell,
                    ROUND(100.0 * (SUM(prior_arr) + SUM(logo_churn) + SUM(product_churn) + SUM(downsell) + SUM(cross_sell) + SUM(upsell)) / NULLIF(SUM(prior_arr), 0), 2) AS nrr_pct,
                    ROUND(SUM(new_logos), 2) AS new_logos,
                    ROUND(SUM(ending_arr), 2) AS ending_arr
                FROM detail
                GROUP BY 1
            ),
            total_pillar_grain AS (
                SELECT
                    'TOTAL (Account x Pillar Grain)' AS grouping_label,
                    'Account x Pillar' AS grain,
                    COALESCE(ROUND(SUM(prior_arr), 2), 0.0) AS prior_arr,
                    COALESCE(ROUND(SUM(logo_churn), 2), 0.0) AS logo_churn,
                    COALESCE(ROUND(SUM(product_churn), 2), 0.0) AS product_churn,
                    COALESCE(ROUND(SUM(downsell), 2), 0.0) AS downsell,
                    COALESCE(ROUND(100.0 * (SUM(prior_arr) + SUM(logo_churn) + SUM(product_churn) + SUM(downsell)) / NULLIF(SUM(prior_arr), 0), 2), 0.0) AS grr_pct,
                    COALESCE(ROUND(SUM(cross_sell), 2), 0.0) AS cross_sell,
                    COALESCE(ROUND(SUM(upsell), 2), 0.0) AS upsell,
                    COALESCE(ROUND(100.0 * (SUM(prior_arr) + SUM(logo_churn) + SUM(product_churn) + SUM(downsell) + SUM(cross_sell) + SUM(upsell)) / NULLIF(SUM(prior_arr), 0), 2), 0.0) AS nrr_pct,
                    COALESCE(ROUND(SUM(new_logos), 2), 0.0) AS new_logos,
                    COALESCE(ROUND(SUM(ending_arr), 2), 0.0) AS ending_arr
                FROM detail
            ),
            acc_rollup AS (
                SELECT account_id, SUM(prior_arr) AS prior_arr, SUM(ending_arr) AS ending_arr
                FROM detail
                GROUP BY 1
            ),
            total_account_grain AS (
                SELECT
                    'TOTAL (Account Grain)' AS grouping_label,
                    'Account' AS grain,
                    COALESCE(ROUND(SUM(prior_arr), 2), 0.0) AS prior_arr,
                    COALESCE(ROUND(SUM(CASE WHEN prior_arr > 0 AND ending_arr = 0 THEN -prior_arr ELSE 0.0 END), 2), 0.0) AS logo_churn,
                    0.0 AS product_churn,
                    COALESCE(ROUND(SUM(CASE WHEN prior_arr > 0 AND ending_arr > 0 AND ending_arr < prior_arr THEN ending_arr - prior_arr ELSE 0.0 END), 2), 0.0) AS downsell,
                    COALESCE(ROUND(100.0 * SUM(CASE WHEN prior_arr > 0 THEN LEAST(ending_arr, prior_arr) ELSE 0.0 END) / NULLIF(SUM(prior_arr), 0), 2), 0.0) AS grr_pct,
                    0.0 AS cross_sell,
                    COALESCE(ROUND(SUM(CASE WHEN prior_arr > 0 AND ending_arr > prior_arr THEN ending_arr - prior_arr ELSE 0.0 END), 2), 0.0) AS upsell,
                    COALESCE(ROUND(100.0 * SUM(CASE WHEN prior_arr > 0 THEN ending_arr ELSE 0.0 END) / NULLIF(SUM(prior_arr), 0), 2), 0.0) AS nrr_pct,
                    COALESCE(ROUND(SUM(CASE WHEN prior_arr = 0 AND ending_arr > 0 THEN ending_arr ELSE 0.0 END), 2), 0.0) AS new_logos,
                    COALESCE(ROUND(SUM(ending_arr), 2), 0.0) AS ending_arr
                FROM acc_rollup
            )
            SELECT * FROM by_pillar
            UNION ALL SELECT * FROM total_pillar_grain
            UNION ALL SELECT * FROM total_account_grain
            """,
            [start_date, end_date, *f_params],
        )

        # Build the 10 clickable waterfall bars with exact distinct account counts
        wf_unions = [
            f"""
            SELECT
                '{b_key}' AS bucket,
                '{b_lbl}' AS label,
                '{b_kind}' AS kind,
                COALESCE(ROUND(SUM({b_expr}), 2), 0.0) AS arr,
                COUNT(DISTINCT CASE WHEN ABS({b_expr}) > 0.001 THEN account_id END) AS account_count
            FROM detail
            """
            for b_key, b_lbl, b_expr, b_kind in RETENTION_BUCKET_META
        ]
        waterfall = rows_to_dicts(
            con,
            f"""
            WITH detail AS (
                SELECT * FROM ltm_arr_bridge_account_pillar(CAST(? AS DATE), CAST(? AS DATE))
                WHERE {where_sql}
            )
            """
            + "\nUNION ALL\n".join(wf_unions),
            [start_date, end_date, *f_params],
        )

    tot_p = next((r for r in rows if r["grain"] == "Account x Pillar"), None)
    tot_a = next((r for r in rows if r["grain"] == "Account"), None)
    prior = float(tot_p["prior_arr"]) if tot_p else 0.0
    ending = float(tot_p["ending_arr"]) if tot_p else 0.0
    calc_end = round(
        prior
        + float(tot_p["logo_churn"])
        + float(tot_p["product_churn"])
        + float(tot_p["downsell"])
        + float(tot_p["cross_sell"])
        + float(tot_p["upsell"])
        + float(tot_p["new_logos"]),
        2,
    ) if tot_p else 0.0

    return {
        "rows": rows,
        "waterfall": waterfall,
        "tie_out_diff": round(calc_end - ending, 2),
        "summary": {
            "prior_arr": prior,
            "ending_arr": ending,
            "net_arr_delta": round(ending - prior, 2),
            "yoy_growth_pct": round(100.0 * (ending - prior) / prior, 2) if prior > 0 else 0.0,
            "grr_pct": float(tot_p["grr_pct"]) if tot_p else 0.0,
            "account_grr_pct": float(tot_a["grr_pct"]) if tot_a else 0.0,
            "grr_spread_bps": round((float(tot_a["grr_pct"]) - float(tot_p["grr_pct"])) * 100.0, 0) if (tot_a and tot_p) else 0.0,
            "nrr_pct": float(tot_p["nrr_pct"]) if tot_p else 0.0,
            "logo_churn": float(tot_p["logo_churn"]) if tot_p else 0.0,
            "product_churn": float(tot_p["product_churn"]) if tot_p else 0.0,
            "downsell": float(tot_p["downsell"]) if tot_p else 0.0,
            "cross_sell": float(tot_p["cross_sell"]) if tot_p else 0.0,
            "upsell": float(tot_p["upsell"]) if tot_p else 0.0,
            "new_logos": float(tot_p["new_logos"]) if tot_p else 0.0,
        },
    }


@router.get("/retention-bridge/accounts")
def get_retention_bridge_accounts(
    bucket: str = Query(...),
    start_date: str = Query("2025-11-30"),
    end_date: str = Query("2026-11-30"),
    segment: str = Query(""),
    product_pillar: str = Query(""),
) -> dict:
    """Return every account contributing to a clicked LTM retention waterfall bar, with relevant pillar breakdown."""
    if bucket not in RETENTION_BUCKET_EXPR:
        raise HTTPException(status_code=400, detail=f"Invalid retention bucket: {bucket}")
    b_expr = RETENTION_BUCKET_EXPR[bucket]
    where_sql, f_params = _retention_filter_sql(segment, product_pillar)

    with get_conn(read_only=True) as con:
        accounts = rows_to_dicts(
            con,
            f"""
            WITH detail AS (
                SELECT * FROM ltm_arr_bridge_account_pillar(CAST(? AS DATE), CAST(? AS DATE))
                WHERE {where_sql}
            ),
            acc_overall AS (
                SELECT
                    account_id,
                    ROUND(SUM(prior_arr), 2) AS account_prior_arr,
                    ROUND(SUM(ending_arr), 2) AS account_ending_arr,
                    ROUND(100.0 * LEAST(SUM(ending_arr), SUM(prior_arr)) / NULLIF(SUM(prior_arr), 0), 1) AS account_grr_pct,
                    ROUND(100.0 * SUM(ending_arr) / NULLIF(SUM(prior_arr), 0), 1) AS account_nrr_pct
                FROM detail
                GROUP BY account_id
            ),
            contrib AS (
                SELECT
                    account_id,
                    product_pillar,
                    ROUND({b_expr}, 2) AS cell_arr
                FROM detail
                WHERE ABS({b_expr}) > 0.001
            ),
            per_acc AS (
                SELECT
                    account_id,
                    ROUND(SUM(cell_arr), 2) AS bucket_arr,
                    COUNT(*) AS relevant_pillar_count,
                    LIST(STRUCT_PACK(pillar := product_pillar, arr := cell_arr) ORDER BY ABS(cell_arr) DESC) AS pillar_details,
                    STRING_AGG(product_pillar, ', ' ORDER BY ABS(cell_arr) DESC) AS relevant_pillars
                FROM contrib
                GROUP BY account_id
            )
            SELECT
                pa.account_id,
                a.account_name,
                a.segment,
                a.cuisine_type,
                a.location_count,
                a.account_status,
                u.full_name AS owner_name,
                csm.full_name AS csm_name,
                ao.account_prior_arr,
                ao.account_ending_arr,
                ao.account_grr_pct,
                ao.account_nrr_pct,
                pa.bucket_arr,
                pa.relevant_pillar_count,
                pa.relevant_pillars,
                pa.pillar_details
            FROM per_acc pa
            JOIN acc_overall ao ON ao.account_id = pa.account_id
            JOIN accounts a ON a.account_id = pa.account_id
            LEFT JOIN users u ON u.user_id = a.owner_id
            LEFT JOIN users csm ON csm.user_id = a.csm_owner_id
            ORDER BY ABS(pa.bucket_arr) DESC
            """,
            [start_date, end_date, *f_params],
        )

    total_bucket_arr = round(sum(float(a["bucket_arr"]) for a in accounts), 2)
    return {
        "bucket": bucket,
        "account_count": len(accounts),
        "total_bucket_arr": total_bucket_arr,
        "accounts": accounts,
    }
