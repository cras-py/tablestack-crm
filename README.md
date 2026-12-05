# `tablestack-crm`

A **Salesforce Lightning–style Mini CRM & Self-Serve EDA Studio** built with **Vite + React + Tailwind CSS** on top of a thin **FastAPI + DuckDB** backend consuming [`synthetic-crm`](https://github.com/cras-py/synthetic-crm)'s `synthetic_crm.duckdb`.

Styled strictly to the **TableStack** brand identity (`#14191F` Cast Iron Slate, `#E85D2A` Ember Orange, `#FAF8F5` Linen Cream, `#1F8A65` Sage Basil, `#C93B3B` Cayenne Red).

---

## Features

* **Executive & Rep Command Center (`Home`):** Active ARR, Open Pipeline, LTM Account × Pillar GRR/NRR, clickable live **CRM Hygiene Watchlist**, ARR trend chart, Stage breakdown, and Top In-Quarter Deals / Recent Wins.
* **Global Salesforce Search:** Instant search across Accounts, Opportunities, Contacts, and Products from the top utility bar.
* **Account 360 (`Accounts` → Detail):** Highlights panel (ARR, Locations, GMV, Parent/Subsidiary hierarchy, Owner/CSM) + Related Lists for **Opportunities, Subscriptions, Contacts, Quotes, and Whitespace Cross-Sell TAM**.
* **Interactive Pipeline List & Drag-and-Drop Kanban (`Opportunities`):** Filter by Segment, Type, Rep, or CRM Hygiene Flags (*Past-Due*, *Push ≥ 3*, *No Next Step*, *No Primary Quote*, *Quote Sync Drift*) — drag deals across stages or edit Close Date / Next Step live on the Opportunity Record Page (writes to a working copy of DuckDB and appends real SCD Type 2 events to `opportunity_line_item_history`!).
* **All Salesforce Object Tabs:** Leads, Contacts, Quotes, Contracts, Products (100-SKU hierarchy).
* **Self-Serve Reports & EDA Studio (`Reports & EDA`):**
  1. **No-Code Visual Report Builder:** Pick any object/view → Filter → Group By → `SUM`/`COUNT`/`AVG` → Instant Bar Chart (with peak-bar green highlight toggle) + Table + **1-Click Export CSV**.
  2. **Interactive Pipeline Bridge Inspector:** Answer *"Why did open pipeline for Period X change between Date C and Date D?"* live with `$0.00` tie-out verification.
  3. **Interactive Account × Pillar LTM Retention Bridge:** Explore Logo Churn, Product Churn, Downsell, GRR, Cross-sell, Upsell, NRR, and New Logos for any date window.
* **1-Click Sandbox Reset:** Clones a fresh working copy (`backend/data/working_crm.duckdb`) from `../synthetic-crm/data/synthetic_crm.duckdb` without ever mutating the pristine source database.

---

## Quick Start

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
