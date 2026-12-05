"""Self-Serve EDA Studio & RevOps Reports API (Visual Report Builder, CSV Export, Bridges)."""

from __future__ import annotations

import csv
import io
from typing import Any

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from app.db import get_conn, rows_to_dicts

router = APIRouter(prefix="/api/eda", tags=["eda"])

# Curated, SQL-injection-safe catalog of tables & RevOps views for non-technical self-serve EDA
EDA_SOURCES: dict[str, dict[str, Any]] = {
    "opportunities": {
        "label": "Opportunities (Pipeline & Bookings)",
        "dimensions": [
            "segment", "opportunity_type", "stage_name", "forecast_category",
            "lead_source", "is_closed", "is_won", "closed_lost_reason",
            "close_quarter", "close_month",
        ],
        "metrics": ["total_arr", "new_arr", "expansion_arr", "renewal_arr", "amount_tcv", "sales_cycle_days", "push_count", "discount_pct"],
        "base_cte": """
            SELECT
                *,
                strftime(DATE_TRUNC('quarter', close_date), '%Y') || '-Q' || QUARTER(close_date) AS close_quarter,
                strftime(DATE_TRUNC('month', close_date), '%Y-%m') AS close_month
            FROM opportunities
        """,
    },
    "accounts": {
        "label": "Accounts (Restaurant Customers & Prospects)",
        "dimensions": ["segment", "cuisine_type", "account_status", "billing_region", "billing_state"],
        "metrics": ["location_count", "employee_count", "estimated_annual_gmv"],
        "base_cte": "SELECT * FROM accounts",
    },
    "subscriptions": {
        "label": "Subscriptions (Active & Historical Recurring ARR)",
        "dimensions": ["segment", "product_pillar", "product_family", "subscription_type", "status", "cuisine_type"],
        "metrics": ["arr", "mrr", "quantity", "discount_pct"],
        "base_cte": """
            SELECT s.*, a.segment, a.cuisine_type, p.product_pillar, p.product_family, p.product_name
            FROM subscriptions s
            JOIN accounts a ON a.account_id = s.account_id
            JOIN products p ON p.product_id = s.product_id
        """,
    },
    "leads": {
        "label": "Leads (Top-of-Funnel & Conversion)",
        "dimensions": ["lead_source", "segment", "cuisine_type", "status", "region", "is_mql", "is_converted", "created_quarter"],
        "metrics": ["estimated_locations"],
        "base_cte": """
            SELECT
                *,
                strftime(DATE_TRUNC('quarter', created_date), '%Y') || '-Q' || QUARTER(created_date) AS created_quarter
            FROM leads
        """,
    },
    "vw_account_whitespace": {
        "label": "Whitespace (Cross-Sell TAM by Product & Account)",
        "dimensions": ["product_pillar", "product_family", "segment", "cuisine_type", "whitespace_status"],
        "metrics": ["estimated_arr_potential", "location_count"],
        "base_cte": "SELECT * FROM vw_account_whitespace",
    },
    "vw_crm_hygiene_audit": {
        "label": "CRM Hygiene Audit (Open Pipeline Red Flags)",
        "dimensions": [
            "segment", "opportunity_type", "stage_name",
            "flag_past_due_close_date", "flag_missing_or_stale_next_step",
            "flag_excessive_pushes", "flag_no_primary_quote", "flag_stage2_no_quote",
        ],
        "metrics": ["total_arr", "push_count", "quote_count", "oli_count"],
        "base_cte": "SELECT * FROM vw_crm_hygiene_audit",
    },
    "products": {
        "label": "Product Catalog (100 SKUs)",
        "dimensions": ["product_pillar", "product_family", "revenue_type", "pricing_model", "is_recurring"],
        "metrics": ["list_price"],
        "base_cte": "SELECT * FROM products",
    },
}

ALLOWED_AGGS = {"count": "COUNT(*)", "sum": "SUM", "avg": "AVG", "min": "MIN", "max": "MAX"}


class FilterRule(BaseModel):
    column: str
    value: str


class ReportRequest(BaseModel):
    source: str
    group_by: str
    agg: str = "sum"
    metric: str | None = None
    filters: list[FilterRule] = []
    limit: int = 20
    sort_dir: str = "desc"


@router.get("/schema")
def get_eda_schema() -> dict:
    out = {}
    with get_conn(read_only=True) as con:
        for key, cfg in EDA_SOURCES.items():
            cnt = int(con.execute(f"SELECT COUNT(*) FROM ({cfg['base_cte']}) t").fetchone()[0])
            out[key] = {
                "label": cfg["label"],
                "row_count": cnt,
                "dimensions": cfg["dimensions"],
                "metrics": cfg["metrics"],
            }
    return {"sources": out}


@router.get("/distinct")
def get_distinct_values(source: str, column: str) -> dict:
    if source not in EDA_SOURCES:
        raise HTTPException(status_code=400, detail="Invalid source")
    cfg = EDA_SOURCES[source]
    if column not in cfg["dimensions"]:
        raise HTTPException(status_code=400, detail="Invalid dimension column")
    with get_conn(read_only=True) as con:
        rows = con.execute(
            f"SELECT DISTINCT CAST({column} AS VARCHAR) AS val FROM ({cfg['base_cte']}) t WHERE {column} IS NOT NULL ORDER BY 1 LIMIT 60"
        ).fetchall()
    return {"values": [r[0] for r in rows]}


def _run_eda_query(req: ReportRequest) -> tuple[list[dict], list[dict], int]:
    if req.source not in EDA_SOURCES:
        raise HTTPException(status_code=400, detail=f"Invalid source: {req.source}")
    cfg = EDA_SOURCES[req.source]
    if req.group_by not in cfg["dimensions"]:
        raise HTTPException(status_code=400, detail=f"Invalid group_by: {req.group_by}")
    if req.agg not in ALLOWED_AGGS:
        raise HTTPException(status_code=400, detail=f"Invalid agg: {req.agg}")

    if req.agg == "count":
        metric_expr = "COUNT(*)::DOUBLE"
        metric_label = "Record Count"
    else:
        if not req.metric or req.metric not in cfg["metrics"]:
            raise HTTPException(status_code=400, detail=f"Invalid metric for {req.agg}: {req.metric}")
        metric_expr = f"ROUND({ALLOWED_AGGS[req.agg]}({req.metric}), 2)"
        metric_label = f"{req.agg.upper()}({req.metric})"

    where_clauses = ["1=1"]
    params: list[Any] = []
    for f in req.filters:
        if f.column not in cfg["dimensions"]:
            raise HTTPException(status_code=400, detail=f"Invalid filter column: {f.column}")
        if f.value != "":
            where_clauses.append(f"CAST({f.column} AS VARCHAR) = ?")
            params.append(f.value)

    where_sql = " AND ".join(where_clauses)
    order_dir = "ASC" if req.sort_dir.lower() == "asc" else "DESC"
    # Sort chronologically if grouping by quarter or month
    order_expr = "label ASC" if req.group_by.endswith(("_quarter", "_month")) else f"value {order_dir}"

    with get_conn(read_only=True) as con:
        total_matching = int(
            con.execute(f"SELECT COUNT(*) FROM ({cfg['base_cte']}) t WHERE {where_sql}", params).fetchone()[0]
        )
        grouped = rows_to_dicts(
            con,
            f"""
            SELECT
                COALESCE(CAST({req.group_by} AS VARCHAR), '(Blank)') AS label,
                COUNT(*) AS record_count,
                {metric_expr} AS value
            FROM ({cfg['base_cte']}) t
            WHERE {where_sql}
            GROUP BY 1
            ORDER BY {order_expr}
            LIMIT ?
            """,
            [*params, max(1, min(req.limit, 100))],
        )
        sample_rows = rows_to_dicts(
            con,
            f"SELECT * FROM ({cfg['base_cte']}) t WHERE {where_sql} LIMIT 25",
            params,
        )
    return grouped, sample_rows, total_matching


@router.post("/report")
def run_report(req: ReportRequest) -> dict:
    grouped, sample_rows, total_matching = _run_eda_query(req)
    return {
        "source": req.source,
        "group_by": req.group_by,
        "agg": req.agg,
        "metric": req.metric or "count",
        "total_matching_rows": total_matching,
        "series": grouped,
        "sample_rows": sample_rows,
    }


@router.post("/export-csv")
def export_report_csv(req: ReportRequest) -> StreamingResponse:
    grouped, _, _ = _run_eda_query(req)
    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=["label", "record_count", "value"])
    writer.writeheader()
    writer.writerows(grouped)
    buf.seek(0)
    filename = f"tablestack-{req.source}-by-{req.group_by}.csv"
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/pipeline-bridge")
def get_pipeline_bridge(
    p_start: str = Query("2026-10-01"),
    p_end: str = Query("2026-12-31"),
    from_date: str = Query("2026-10-01"),
    to_date: str = Query("2026-12-05"),
) -> dict:
    with get_conn(read_only=True) as con:
        rows = rows_to_dicts(
            con,
            "SELECT * FROM pipeline_bridge(CAST(? AS DATE), CAST(? AS DATE), CAST(? AS DATE), CAST(? AS DATE))",
            [p_start, p_end, from_date, to_date],
        )
    bmap = {r["bucket"]: float(r["arr"]) for r in rows}
    calc = round(sum(v for k, v in bmap.items() if k != "11_ending_open_pipeline"), 2)
    diff = round(calc - float(bmap.get("11_ending_open_pipeline", 0.0)), 2)
    return {"buckets": rows, "tie_out_diff": diff}


@router.get("/retention-bridge")
def get_retention_bridge(
    start_date: str = Query("2025-11-30"),
    end_date: str = Query("2026-11-30"),
) -> dict:
    with get_conn(read_only=True) as con:
        rows = rows_to_dicts(
            con,
            "SELECT * FROM ltm_arr_bridge_summary(CAST(? AS DATE), CAST(? AS DATE))",
            [start_date, end_date],
        )
    return {"rows": rows}
