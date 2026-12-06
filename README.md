# `tablestack-crm`

A **Salesforce Lightning–style Mini CRM & Self-Serve EDA Studio** built with **Vite + React + Tailwind CSS** on top of a thin **FastAPI + DuckDB** backend consuming [`synthetic-crm`](https://github.com/cras-py/synthetic-crm)'s `synthetic_crm.duckdb`.

Styled strictly to the **TableStack** brand identity (`#14191F` Cast Iron Slate, `#E85D2A` Ember Orange, `#FAF8F5` Linen Cream, `#1F8A65` Sage Basil, `#C93B3B` Cayenne Red).

---

## Features

* **Executive & Rep Command Center (`Home`):** Active ARR, Open Pipeline, LTM Account × Pillar GRR/NRR, clickable live **CRM Hygiene Watchlist**, ARR trend chart, Stage breakdown, and Top In-Quarter Deals / Recent Wins.
* **Global Salesforce Search:** Instant search across Accounts, Opportunities, Contacts, and Products from the top utility bar.
* **Account 360 & Whitespace Playbook (`Accounts` → Detail):** Highlights panel (ARR, Locations, GMV, Parent/Subsidiary hierarchy, Owner/CSM, hoverable **Whitespace TAM** math) + Related Lists for **Opportunities, Subscriptions, Contacts, Quotes, and Whitespace Cross-Sell Playbook** (transparent per-SKU valuation formulas on hover & summary, active pipeline stage/close/next-step, prior Closed-Lost pitch history & reasons, previously churned win-back flags, peer attach rates, and CSV export).
* **Interactive Pipeline List & Drag-and-Drop Kanban (`Opportunities`):** Filter by Segment, Type, Rep, or CRM Hygiene Flags (*Past-Due*, *Push ≥ 3*, *No Next Step*, *No Primary Quote*, *Quote Sync Drift*) — drag deals across stages or edit Close Date / Next Step live on the Opportunity Record Page (writes to a working copy of DuckDB and appends real SCD Type 2 events to `opportunity_line_item_history`!).
* **All Salesforce Object Tabs:** Leads, Contacts, Quotes, Contracts, Products (100-SKU hierarchy).
* **Self-Serve Reports & EDA Studio (`Reports & EDA`):**
  1. **No-Code Visual Report Builder:** 11 introspected CRM objects/views, up to **8 dtype-aware filters** (`string`, `number`, `boolean`, `date` with `AND`/`OR` logic), **7 visual types** (Bar, Horizontal Bar, Stacked Bar, Line, Area, Donut, Table), underlying record drill-down, and **dual CSV exports** (grouped summary + raw filtered rows).
  2. **Interactive Pipeline Bridge Waterfall:** 11-bar floating SVG waterfall with Segment & Opportunity Type filters, `$0.00` tie-outs, and click-any-bar opportunity drill-down.
  3. **Interactive LTM Retention Waterfall (Account × Product Pillar):** 10-bar floating SVG waterfall with Segment & Pillar filters, `$0.00` tie-outs, and click-any-bar account + per-pillar `$` drill-down.
* **1-Click & Scheduled Sandbox Reset:** Clones a fresh working copy (`working_crm.duckdb`) from the pristine `synthetic_crm.duckdb` without ever mutating the source database.

---

## Deploy Free ($0) to Render (Public Interactive Sandbox)

This repository ships with a multi-stage [`Dockerfile`](./Dockerfile) and [`render.yaml`](./render.yaml) Blueprint tuned for **Render's Free Tier** (**$0 hard cap, no credit card required**, 512 MB RAM with DuckDB capped to `180MB` / ~190 MB peak RSS):

1. Sign in to [render.com](https://render.com) with GitHub (**no credit card required**).
2. Click **New → Blueprint**, select **`cras-py/tablestack-crm`**, and click **Apply**.
3. Render automatically builds the Vite frontend, pulls the pinned `synthetic_crm.duckdb` (`v1.0.0`) from `cras-py/synthetic-crm` GitHub Releases, and deploys your live public sandbox URL!

> **Note:** Render's free tier spins down after 15 minutes of inactivity (~30–50s cold start on the next visit). Every push to `main` redeploys automatically, and the sandbox auto-resets every 6 hours while awake.

---

## Local Quick Start

Make sure `../synthetic-crm/data/synthetic_crm.duckdb` has been generated (or set `SYNTHETIC_CRM_DB=/path/to/synthetic_crm.duckdb`).

```bash
# 1. Install backend & frontend dependencies
cd backend && uv sync && cd ..
cd frontend && npm install && cd ..

# 2. Launch both servers together
chmod +x start.sh
./start.sh
```

Open **http://localhost:5173** in your browser!
