"""Salesforce-style CRM API routes (Home, Search, Accounts 360, Opps, Kanban, Live Edits, Objects)."""

from __future__ import annotations

from datetime import date
import uuid

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel

from app.db import ensure_working_db, get_conn, rows_to_dicts

router = APIRouter(prefix="/api", tags=["crm"])

STAGE_META = {
    "1-Prospecting": (10, "Pipeline", False, False),
    "2-Discovery": (20, "Pipeline", False, False),
    "3-Validation": (40, "Best Case", False, False),
    "4-Proposal/Quote": (65, "Best Case", False, False),
    "5-Negotiation": (85, "Commit", False, False),
    "6-Closed Won": (100, "Closed", True, True),
    "6-Closed Lost": (0, "Omitted", True, False),
}


class OpportunityUpdate(BaseModel):
    stage_name: str | None = None
    close_date: str | None = None
    next_step: str | None = None


@router.get("/health")
def health() -> dict:
    with get_conn(read_only=True) as con:
        snap = con.execute("SELECT MAX(event_date) FROM opportunity_line_item_history").fetchone()[0]
    return {"status": "ok", "snapshot_date": str(snap)}


@router.post("/admin/reset")
def reset_sandbox_db() -> dict:
    """Restore working DuckDB copy from pristine synthetic_crm.duckdb."""
    path = ensure_working_db(force_reset=True)
    return {"status": "reset", "working_db": str(path)}


@router.get("/home")
def get_home_dashboard() -> dict:
    with get_conn(read_only=True) as con:
        snap = con.execute("SELECT MAX(event_date) FROM opportunity_line_item_history").fetchone()[0]
        arr_row = rows_to_dicts(
            con,
            "SELECT * FROM vw_arr_monthly_waterfall ORDER BY month_start DESC LIMIT 1",
        )[0]
        ltm_row = rows_to_dicts(
            con,
            "SELECT * FROM ltm_arr_bridge_summary(DATE '2025-11-30', DATE '2026-11-30') WHERE grain = 'Account x Pillar'",
        )[0]
        hygiene = rows_to_dicts(
            con,
            """
            SELECT
                COUNT(*) AS open_opps,
                ROUND(SUM(total_arr), 2) AS open_arr,
                SUM(CASE WHEN flag_past_due_close_date THEN 1 ELSE 0 END) AS past_due,
                SUM(CASE WHEN flag_missing_or_stale_next_step THEN 1 ELSE 0 END) AS bad_next_step,
                SUM(CASE WHEN flag_excessive_pushes THEN 1 ELSE 0 END) AS excessive_pushes,
                SUM(CASE WHEN flag_no_primary_quote THEN 1 ELSE 0 END) AS no_primary_quote,
                SUM(CASE WHEN flag_stage2_no_quote THEN 1 ELSE 0 END) AS stage2_no_quote,
                SUM(CASE WHEN flag_quote_oli_sync_drift THEN 1 ELSE 0 END) AS sync_drift
            FROM vw_crm_hygiene_audit
            """,
        )[0]
        arr_trend = rows_to_dicts(
            con,
            """
            SELECT strftime(month_start, '%Y-%m') AS month, ending_arr, active_customers
            FROM vw_arr_monthly_waterfall
            ORDER BY month_start
            """,
        )
        closing_soon = rows_to_dicts(
            con,
            """
            SELECT
                o.opportunity_id, o.opportunity_name, a.account_name, o.account_id,
                o.segment, o.opportunity_type, o.stage_name, o.close_date, o.total_arr,
                o.push_count, o.next_step, u.full_name AS owner_name,
                (o.close_date < ?) AS is_past_due
            FROM opportunities o
            JOIN accounts a ON a.account_id = o.account_id
            JOIN users u ON u.user_id = o.owner_id
            WHERE o.is_closed = FALSE AND o.close_date <= DATE '2026-12-31'
            ORDER BY o.total_arr DESC
            LIMIT 10
            """,
            [snap],
        )
        recent_wins = rows_to_dicts(
            con,
            """
            SELECT
                o.opportunity_id, o.opportunity_name, a.account_name, o.account_id,
                o.segment, o.opportunity_type, o.close_date, o.total_arr, u.full_name AS owner_name
            FROM opportunities o
            JOIN accounts a ON a.account_id = o.account_id
            JOIN users u ON u.user_id = o.owner_id
            WHERE o.is_won = TRUE AND o.opportunity_type IN ('New Business', 'Expansion')
            ORDER BY o.close_date DESC, o.total_arr DESC
            LIMIT 8
            """,
        )
        pipe_by_stage = rows_to_dicts(
            con,
            """
            SELECT stage_name, COUNT(*) AS opp_count, ROUND(SUM(total_arr), 2) AS total_arr
            FROM opportunities
            WHERE is_closed = FALSE
            GROUP BY 1
            ORDER BY 1
            """,
        )
    return {
        "snapshot_date": str(snap),
        "kpis": {
            "ending_arr": arr_row["ending_arr"],
            "active_customers": arr_row["active_customers"],
            "open_pipeline_arr": hygiene["open_arr"],
            "open_opps": hygiene["open_opps"],
            "ltm_grr_pct": ltm_row["grr_pct"],
            "ltm_nrr_pct": ltm_row["nrr_pct"],
        },
        "hygiene": hygiene,
        "arr_trend": arr_trend,
        "pipe_by_stage": pipe_by_stage,
        "closing_soon": closing_soon,
        "recent_wins": recent_wins,
    }


@router.get("/search")
def global_search(q: str = Query(..., min_length=2)) -> dict:
    like = f"%{q.strip()}%"
    with get_conn(read_only=True) as con:
        accounts = rows_to_dicts(
            con,
            """
            SELECT account_id AS id, account_name AS title,
                   segment || ' · ' || cuisine_type || ' · ' || CAST(location_count AS VARCHAR) || ' locs' AS subtitle,
                   account_status AS badge
            FROM accounts
            WHERE account_name ILIKE ? OR account_id ILIKE ?
            ORDER BY location_count DESC LIMIT 6
            """,
            [like, like],
        )
        opps = rows_to_dicts(
            con,
            """
            SELECT o.opportunity_id AS id, o.opportunity_name AS title,
                   o.segment || ' · ' || o.stage_name || ' · $' || CAST(ROUND(o.total_arr, 0) AS VARCHAR) AS subtitle,
                   o.opportunity_type AS badge
            FROM opportunities o
            WHERE o.opportunity_name ILIKE ? OR o.opportunity_id ILIKE ?
            ORDER BY o.total_arr DESC LIMIT 6
            """,
            [like, like],
        )
        contacts = rows_to_dicts(
            con,
            """
            SELECT c.contact_id AS id, c.full_name AS title,
                   c.title || ' @ ' || a.account_name AS subtitle,
                   c.account_id AS account_id
            FROM contacts c JOIN accounts a ON a.account_id = c.account_id
            WHERE c.full_name ILIKE ? OR c.email ILIKE ?
            LIMIT 5
            """,
            [like, like],
        )
        products = rows_to_dicts(
            con,
            """
            SELECT product_id AS id, product_name AS title,
                   product_pillar || ' · ' || product_family || ' · ' || product_code AS subtitle,
                   revenue_type AS badge
            FROM products
            WHERE product_name ILIKE ? OR product_code ILIKE ? OR product_pillar ILIKE ?
            LIMIT 5
            """,
            [like, like, like],
        )
    return {"accounts": accounts, "opportunities": opps, "contacts": contacts, "products": products}


@router.get("/accounts")
def list_accounts(
    search: str = "",
    segment: str = "",
    status: str = "",
    cuisine: str = "",
    region: str = "",
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=5, le=100),
) -> dict:
    clauses = ["1=1"]
    params: list = []
    if search.strip():
        clauses.append("(a.account_name ILIKE ? OR a.account_id ILIKE ? OR a.billing_city ILIKE ?)")
        s = f"%{search.strip()}%"
        params.extend([s, s, s])
    if segment:
        clauses.append("a.segment = ?")
        params.append(segment)
    if status:
        clauses.append("a.account_status = ?")
        params.append(status)
    if cuisine:
        clauses.append("a.cuisine_type = ?")
        params.append(cuisine)
    if region:
        clauses.append("a.billing_region = ?")
        params.append(region)

    where_sql = " AND ".join(clauses)
    offset = (page - 1) * page_size

    with get_conn(read_only=True) as con:
        snap = con.execute("SELECT MAX(event_date) FROM opportunity_line_item_history").fetchone()[0]
        total = int(con.execute(f"SELECT COUNT(*) FROM accounts a WHERE {where_sql}", params).fetchone()[0])
        items = rows_to_dicts(
            con,
            f"""
            WITH cur_arr AS (
                SELECT account_id, ROUND(SUM(arr), 2) AS active_arr, COUNT(DISTINCT product_id) AS active_products
                FROM subscriptions
                WHERE start_date <= ? AND COALESCE(terminated_date, end_date) >= ?
                GROUP BY 1
            ),
            open_p AS (
                SELECT account_id, COUNT(*) AS open_opps, ROUND(SUM(total_arr), 2) AS open_pipe_arr
                FROM opportunities WHERE is_closed = FALSE GROUP BY 1
            )
            SELECT
                a.account_id, a.account_name, a.segment, a.cuisine_type, a.account_status,
                a.location_count, a.billing_region, a.billing_city, a.billing_state,
                u.full_name AS owner_name,
                COALESCE(c.active_arr, 0.0) AS active_arr,
                COALESCE(c.active_products, 0) AS active_products,
                COALESCE(op.open_opps, 0) AS open_opps,
                COALESCE(op.open_pipe_arr, 0.0) AS open_pipe_arr
            FROM accounts a
            LEFT JOIN users u ON u.user_id = a.owner_id
            LEFT JOIN cur_arr c ON c.account_id = a.account_id
            LEFT JOIN open_p op ON op.account_id = a.account_id
            WHERE {where_sql}
            ORDER BY COALESCE(c.active_arr, 0.0) DESC, a.location_count DESC
            LIMIT ? OFFSET ?
            """,
            [snap, snap, *params, page_size, offset],
        )
    return {"total": total, "page": page, "page_size": page_size, "items": items}


@router.get("/accounts/{account_id}")
def get_account_detail(account_id: str) -> dict:
    with get_conn(read_only=True) as con:
        snap = con.execute("SELECT MAX(event_date) FROM opportunity_line_item_history").fetchone()[0]
        accs = rows_to_dicts(
            con,
            """
            SELECT
                a.*,
                u.full_name AS owner_name, u.is_active AS owner_is_active,
                csm.full_name AS csm_name,
                pa.account_name AS parent_account_name
            FROM accounts a
            LEFT JOIN users u ON u.user_id = a.owner_id
            LEFT JOIN users csm ON csm.user_id = a.csm_owner_id
            LEFT JOIN accounts pa ON pa.account_id = a.parent_account_id
            WHERE a.account_id = ?
            """,
            [account_id],
        )
        if not accs:
            raise HTTPException(status_code=404, detail="Account not found")
        account = accs[0]

        children = rows_to_dicts(
            con,
            "SELECT account_id, account_name, segment, location_count, account_status FROM accounts WHERE parent_account_id = ? LIMIT 25",
            [account_id],
        )
        contacts = rows_to_dicts(
            con,
            "SELECT * FROM contacts WHERE account_id = ? ORDER BY is_primary_contact DESC, full_name",
            [account_id],
        )
        opps = rows_to_dicts(
            con,
            """
            SELECT o.*, u.full_name AS owner_name
            FROM opportunities o
            LEFT JOIN users u ON u.user_id = o.owner_id
            WHERE o.account_id = ?
            ORDER BY o.is_closed ASC, o.close_date DESC
            """,
            [account_id],
        )
        subs = rows_to_dicts(
            con,
            """
            SELECT s.*, p.product_code, p.product_name, p.product_pillar, p.product_family
            FROM subscriptions s
            JOIN products p ON p.product_id = s.product_id
            WHERE s.account_id = ?
            ORDER BY CASE s.status WHEN 'Active' THEN 1 WHEN 'Renewed' THEN 2 ELSE 3 END, s.arr DESC
            """,
            [account_id],
        )
        contracts = rows_to_dicts(
            con,
            "SELECT * FROM contracts WHERE account_id = ? ORDER BY start_date DESC",
            [account_id],
        )
        quotes = rows_to_dicts(
            con,
            """
            SELECT q.*, o.opportunity_name
            FROM quotes q
            LEFT JOIN opportunities o ON o.opportunity_id = q.opportunity_id
            WHERE q.account_id = ?
            ORDER BY q.created_date DESC
            """,
            [account_id],
        )
        whitespace = rows_to_dicts(
            con,
            """
            SELECT product_id, product_code, product_name, product_pillar, product_family,
                   whitespace_status, estimated_arr_potential
            FROM vw_account_whitespace
            WHERE account_id = ? AND whitespace_status != 'Owned'
            ORDER BY CASE whitespace_status WHEN 'In Open Pipeline' THEN 1 ELSE 2 END, estimated_arr_potential DESC
            LIMIT 25
            """,
            [account_id],
        )
        active_arr = con.execute(
            "SELECT COALESCE(ROUND(SUM(arr), 2), 0.0) FROM subscriptions WHERE account_id = ? AND start_date <= ? AND COALESCE(terminated_date, end_date) >= ?",
            [account_id, snap, snap],
        ).fetchone()[0]

    return {
        "account": account,
        "active_arr": float(active_arr),
        "children": children,
        "contacts": contacts,
        "opportunities": opps,
        "subscriptions": subs,
        "contracts": contracts,
        "quotes": quotes,
        "whitespace": whitespace,
    }


@router.get("/opportunities")
def list_opportunities(
    search: str = "",
    segment: str = "",
    opportunity_type: str = "",
    stage: str = "",
    owner_id: str = "",
    open_only: bool = False,
    hygiene_flag: str = "",
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=5, le=200),
) -> dict:
    clauses = ["1=1"]
    params: list = []
    if search.strip():
        s = f"%{search.strip()}%"
        clauses.append("(o.opportunity_name ILIKE ? OR a.account_name ILIKE ? OR o.opportunity_id ILIKE ?)")
        params.extend([s, s, s])
    if segment:
        clauses.append("o.segment = ?")
        params.append(segment)
    if opportunity_type:
        clauses.append("o.opportunity_type = ?")
        params.append(opportunity_type)
    if stage:
        clauses.append("o.stage_name = ?")
        params.append(stage)
    if owner_id:
        clauses.append("o.owner_id = ?")
        params.append(owner_id)
    if open_only or hygiene_flag:
        clauses.append("o.is_closed = FALSE")

    if hygiene_flag == "past_due":
        clauses.append("h.flag_past_due_close_date = TRUE")
    elif hygiene_flag == "excessive_push":
        clauses.append("h.flag_excessive_pushes = TRUE")
    elif hygiene_flag == "bad_next_step":
        clauses.append("h.flag_missing_or_stale_next_step = TRUE")
    elif hygiene_flag == "no_primary_quote":
        clauses.append("h.flag_no_primary_quote = TRUE")
    elif hygiene_flag == "stage2_no_quote":
        clauses.append("h.flag_stage2_no_quote = TRUE")
    elif hygiene_flag == "sync_drift":
        clauses.append("h.flag_quote_oli_sync_drift = TRUE")

    where_sql = " AND ".join(clauses)
    offset = (page - 1) * page_size

    with get_conn(read_only=True) as con:
        total = int(
            con.execute(
                f"""
                SELECT COUNT(*)
                FROM opportunities o
                JOIN accounts a ON a.account_id = o.account_id
                LEFT JOIN vw_crm_hygiene_audit h ON h.opportunity_id = o.opportunity_id
                WHERE {where_sql}
                """,
                params,
            ).fetchone()[0]
        )
        items = rows_to_dicts(
            con,
            f"""
            SELECT
                o.opportunity_id, o.opportunity_name, o.account_id, a.account_name,
                o.segment, o.opportunity_type, o.stage_name, o.forecast_category,
                o.close_date, o.created_date, o.total_arr, o.new_arr, o.expansion_arr, o.renewal_arr,
                o.amount_tcv, o.push_count, o.next_step, o.is_closed, o.is_won,
                o.primary_quote_id, o.owner_id, u.full_name AS owner_name,
                COALESCE(h.flag_past_due_close_date, FALSE) AS flag_past_due,
                COALESCE(h.flag_missing_or_stale_next_step, FALSE) AS flag_bad_next_step,
                COALESCE(h.flag_excessive_pushes, FALSE) AS flag_excessive_push,
                COALESCE(h.flag_no_primary_quote, FALSE) AS flag_no_primary_quote,
                COALESCE(h.flag_quote_oli_sync_drift, FALSE) AS flag_sync_drift,
                COALESCE(h.flag_stage2_no_quote, FALSE) AS flag_stage2_no_quote
            FROM opportunities o
            JOIN accounts a ON a.account_id = o.account_id
            LEFT JOIN users u ON u.user_id = o.owner_id
            LEFT JOIN vw_crm_hygiene_audit h ON h.opportunity_id = o.opportunity_id
            WHERE {where_sql}
            ORDER BY o.is_closed ASC, o.total_arr DESC
            LIMIT ? OFFSET ?
            """,
            [*params, page_size, offset],
        )
        owners = rows_to_dicts(
            con,
            "SELECT user_id, full_name, role, segment FROM users WHERE role IN ('Account Executive', 'Account Manager') AND is_active = TRUE ORDER BY full_name",
        )
    return {"total": total, "page": page, "page_size": page_size, "items": items, "owners": owners}


@router.get("/opportunities/{opportunity_id}")
def get_opportunity_detail(opportunity_id: str) -> dict:
    with get_conn(read_only=True) as con:
        opps = rows_to_dicts(
            con,
            """
            SELECT
                o.*,
                a.account_name, a.cuisine_type, a.location_count, a.billing_region,
                u.full_name AS owner_name, u.is_active AS owner_is_active, u.role AS owner_role,
                c.full_name AS primary_contact_name, c.title AS primary_contact_title, c.email AS primary_contact_email
            FROM opportunities o
            JOIN accounts a ON a.account_id = o.account_id
            LEFT JOIN users u ON u.user_id = o.owner_id
            LEFT JOIN contacts c ON c.contact_id = o.primary_contact_id
            WHERE o.opportunity_id = ?
            """,
            [opportunity_id],
        )
        if not opps:
            raise HTTPException(status_code=404, detail="Opportunity not found")
        opp = opps[0]

        hyg = rows_to_dicts(
            con,
            "SELECT * FROM vw_crm_hygiene_audit WHERE opportunity_id = ?",
            [opportunity_id],
        )
        olis = rows_to_dicts(
            con,
            """
            SELECT oli.*, p.product_code, p.product_name, p.product_pillar, p.product_family, p.revenue_type
            FROM opportunity_line_items oli
            JOIN products p ON p.product_id = oli.product_id
            WHERE oli.opportunity_id = ?
            ORDER BY oli.total_arr DESC, oli.one_time_amount DESC
            """,
            [opportunity_id],
        )
        quotes = rows_to_dicts(
            con,
            "SELECT * FROM quotes WHERE opportunity_id = ? ORDER BY version_number DESC",
            [opportunity_id],
        )
        history = rows_to_dicts(
            con,
            """
            SELECT
                h.history_id, h.event_date, h.change_type, h.stage_name, h.old_stage_name,
                h.close_date, h.old_close_date, h.push_count,
                h.new_arr, h.expansion_arr, h.renewal_arr, h.total_arr, h.arr_delta,
                h.is_current, p.product_name
            FROM opportunity_line_item_history h
            JOIN products p ON p.product_id = h.product_id
            WHERE h.opportunity_id = ?
            ORDER BY h.event_date DESC, h.history_id DESC
            LIMIT 120
            """,
            [opportunity_id],
        )
    return {
        "opportunity": opp,
        "hygiene": hyg[0] if hyg else None,
        "line_items": olis,
        "quotes": quotes,
        "history": history,
    }


@router.patch("/opportunities/{opportunity_id}")
def update_opportunity(opportunity_id: str, payload: OpportunityUpdate) -> dict:
    """Live Salesforce-style deal update: updates opportunities & appends SCD2 OLI history rows."""
    with get_conn(read_only=False) as con:
        cur_rows = rows_to_dicts(
            con,
            "SELECT * FROM opportunities WHERE opportunity_id = ?",
            [opportunity_id],
        )
        if not cur_rows:
            raise HTTPException(status_code=404, detail="Opportunity not found")
        cur = cur_rows[0]

        snap_date = con.execute("SELECT MAX(event_date) FROM opportunity_line_item_history").fetchone()[0]
        new_stage = payload.stage_name if payload.stage_name is not None else cur["stage_name"]
        if new_stage not in STAGE_META:
            raise HTTPException(status_code=400, detail=f"Invalid stage_name: {new_stage}")
        prob, fcat, is_closed, is_won = STAGE_META[new_stage]

        old_cd_str = str(cur["close_date"])[:10]
        new_cd_str = payload.close_date if payload.close_date is not None else old_cd_str
        try:
            old_cd = date.fromisoformat(old_cd_str)
            new_cd = date.fromisoformat(new_cd_str)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=f"Invalid close_date: {exc}") from exc

        new_next_step = payload.next_step if payload.next_step is not None else cur["next_step"]
        push_inc = 1 if new_cd > old_cd else 0
        new_push_count = int(cur["push_count"]) + push_inc

        con.execute(
            """
            UPDATE opportunities
            SET stage_name = ?, probability = ?, forecast_category = ?,
                is_closed = ?, is_won = ?, close_date = ?, next_step = ?, push_count = ?
            WHERE opportunity_id = ?
            """,
            [new_stage, prob, fcat, is_closed, is_won, new_cd, new_next_step, new_push_count, opportunity_id],
        )

        # Append SCD2 history event if stage or close_date changed
        stage_changed = new_stage != cur["stage_name"]
        date_changed = new_cd != old_cd
        if stage_changed or date_changed:
            if is_closed:
                ctype = "Closed Won" if is_won else "Closed Lost"
            elif date_changed and new_cd > old_cd:
                ctype = "CloseDate Push"
            elif date_changed and new_cd < old_cd:
                ctype = "CloseDate Pull-In"
            else:
                ctype = "Stage Change"

            current_hist = rows_to_dicts(
                con,
                "SELECT * FROM opportunity_line_item_history WHERE opportunity_id = ? AND is_current = TRUE",
                [opportunity_id],
            )
            con.execute(
                "UPDATE opportunity_line_item_history SET valid_to = ?, is_current = FALSE WHERE opportunity_id = ? AND is_current = TRUE",
                [snap_date, opportunity_id],
            )
            for h in current_hist:
                hid = f"a0HUI{uuid.uuid4().hex[:13].upper()}"
                con.execute(
                    """
                    INSERT INTO opportunity_line_item_history (
                        history_id, opportunity_line_item_id, opportunity_id, account_id, product_id,
                        owner_id, opportunity_type, segment, event_date, valid_from, valid_to,
                        is_current, change_type, stage_name, old_stage_name, close_date, old_close_date,
                        push_count, new_arr, expansion_arr, renewal_arr, total_arr, old_total_arr,
                        arr_delta, one_time_amount, quantity, discount_pct, is_closed, is_won, is_active_line
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, TRUE, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0.0, ?, ?, ?, ?, ?, TRUE)
                    """,
                    [
                        hid, h["opportunity_line_item_id"], opportunity_id, h["account_id"], h["product_id"],
                        h["owner_id"], h["opportunity_type"], h["segment"], snap_date, snap_date,
                        ctype, new_stage, cur["stage_name"] if stage_changed else None,
                        new_cd, old_cd if date_changed else None,
                        new_push_count, h["new_arr"], h["expansion_arr"], h["renewal_arr"],
                        h["total_arr"], h["total_arr"], h["one_time_amount"], h["quantity"],
                        h["discount_pct"], is_closed, is_won,
                    ],
                )

    return get_opportunity_detail(opportunity_id)


OBJECT_CONFIGS = {
    "leads": {
        "sql": "SELECT lead_id, first_name || ' ' || last_name AS full_name, company_name, segment, cuisine_type, lead_source, status, is_mql, is_converted, created_date, converted_opportunity_id FROM leads",
        "search_cols": ["first_name", "last_name", "company_name", "email", "lead_source"],
        "order": "created_date DESC",
    },
    "contacts": {
        "sql": "SELECT c.contact_id, c.full_name, c.title, c.buying_role, c.email, c.phone, c.is_primary_contact, c.account_id, a.account_name, a.segment FROM contacts c JOIN accounts a ON a.account_id = c.account_id",
        "search_cols": ["c.full_name", "c.title", "c.email", "a.account_name"],
        "order": "c.is_primary_contact DESC, c.full_name ASC",
    },
    "quotes": {
        "sql": "SELECT q.quote_id, q.quote_number, q.opportunity_id, o.opportunity_name, q.account_id, a.account_name, q.version_number, q.is_primary, q.status, q.created_date, q.net_arr, q.net_amount_tcv, q.avg_discount_pct FROM quotes q LEFT JOIN opportunities o ON o.opportunity_id = q.opportunity_id LEFT JOIN accounts a ON a.account_id = q.account_id",
        "search_cols": ["q.quote_number", "o.opportunity_name", "a.account_name", "q.status"],
        "order": "q.created_date DESC",
    },
    "contracts": {
        "sql": "SELECT c.contract_id, c.account_id, a.account_name, a.segment, c.start_date, c.end_date, c.contract_term_months, c.status, c.auto_renew, c.annual_uplift_pct, c.contract_arr, c.renewal_opportunity_id FROM contracts c JOIN accounts a ON a.account_id = c.account_id",
        "search_cols": ["c.contract_id", "a.account_name", "c.status"],
        "order": "c.contract_arr DESC",
    },
    "products": {
        "sql": "SELECT product_id, product_code, product_name, product_pillar, product_family, product_subfamily, revenue_type, is_recurring, pricing_model, list_price, target_segments, applicable_cuisines, launch_date FROM products",
        "search_cols": ["product_code", "product_name", "product_pillar", "product_family"],
        "order": "product_pillar ASC, product_family ASC, list_price DESC",
    },
    "users": {
        "sql": "SELECT user_id, full_name, email, role, department, segment, region, annual_quota, hire_date, is_active, performance_multiplier FROM users",
        "search_cols": ["full_name", "email", "role", "segment", "region"],
        "order": "is_active DESC, annual_quota DESC, full_name ASC",
    },
    "subscriptions": {
        "sql": "SELECT s.subscription_id, s.account_id, a.account_name, a.segment, p.product_code, p.product_name, p.product_pillar, s.subscription_type, s.status, s.start_date, s.end_date, s.quantity, s.arr FROM subscriptions s JOIN accounts a ON a.account_id = s.account_id JOIN products p ON p.product_id = s.product_id",
        "search_cols": ["a.account_name", "p.product_name", "p.product_pillar", "s.status"],
        "order": "s.arr DESC",
    },
}


@router.get("/objects/{object_name}")
def browse_object(
    object_name: str,
    search: str = "",
    page: int = Query(1, ge=1),
    page_size: int = Query(30, ge=5, le=100),
) -> dict:
    if object_name not in OBJECT_CONFIGS:
        raise HTTPException(status_code=404, detail=f"Unknown object: {object_name}")
    cfg = OBJECT_CONFIGS[object_name]
    base_sql = cfg["sql"]
    where_clause = ""
    params: list = []
    if search.strip():
        like = f"%{search.strip()}%"
        ors = " OR ".join(f"CAST({col} AS VARCHAR) ILIKE ?" for col in cfg["search_cols"])
        where_clause = f" WHERE ({ors})"
        params = [like] * len(cfg["search_cols"])

    offset = (page - 1) * page_size
    with get_conn(read_only=True) as con:
        total = int(con.execute(f"SELECT COUNT(*) FROM ({base_sql}{where_clause}) sub", params).fetchone()[0])
        items = rows_to_dicts(
            con,
            f"{base_sql}{where_clause} ORDER BY {cfg['order']} LIMIT ? OFFSET ?",
            [*params, page_size, offset],
        )
    return {"object": object_name, "total": total, "page": page, "page_size": page_size, "items": items}
