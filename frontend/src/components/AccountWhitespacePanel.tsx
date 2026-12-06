import { Fragment, useMemo, useState } from "react";
import {
  AlertTriangle,
  Calculator,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  Flame,
  History,
  Info,
  RotateCcw,
  Search,
  Sparkles,
  Target,
  TrendingUp,
} from "lucide-react";
import { fmtCompact, fmtMoney } from "../api/client";
import type { Route } from "./TopNav";

type StatusFilter =
  | "ALL"
  | "In Open Pipeline"
  | "Previously Churned"
  | "Previously Pitched (Lost)"
  | "Untouched";

type SortKey = "priority" | "arr_desc" | "peer_desc" | "recent_pitch";

const STATUS_STYLE: Record<string, { pill: string; border: string; accent: string }> = {
  "In Open Pipeline": {
    pill: "bg-[#FEF5E7] text-[#B87212] border border-[#F5D8A7]",
    border: "border-t-[#D98A1C]",
    accent: "text-[#D98A1C]",
  },
  "Previously Churned": {
    pill: "bg-[#FDECEC] text-[#C93B3B] border border-[#F5C2C2]",
    border: "border-t-[#C93B3B]",
    accent: "text-[#C93B3B]",
  },
  "Previously Pitched (Lost)": {
    pill: "bg-[#EEF2F6] text-[#3B526B] border border-[#CFD8E3]",
    border: "border-t-[#3B526B]",
    accent: "text-[#3B526B]",
  },
  Untouched: {
    pill: "bg-[#E8F5F0] text-[#1F8A65] border border-[#BFE6D7]",
    border: "border-t-[#1F8A65]",
    accent: "text-[#1F8A65]",
  },
};

function fmtDaysAgo(days: number | null | undefined): string {
  if (days === null || days === undefined) return "";
  if (days < 0) return `in ${Math.abs(days)}d`;
  if (days === 0) return "today";
  if (days < 45) return `${days}d ago`;
  const months = Math.round(days / 30);
  if (months < 18) return `${months}mo ago`;
  return `${(days / 365).toFixed(1)}yr ago`;
}

export function AccountWhitespacePanel({
  account,
  whitespace,
  summary,
  onNavigate,
}: {
  account: any;
  whitespace: any[];
  summary: any;
  onNavigate: (r: Route) => void;
}) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [pillarFilter, setPillarFilter] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<SortKey>("priority");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showFormulaDetails, setShowFormulaDetails] = useState(true);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = (whitespace ?? []).filter((w) => {
      if (statusFilter !== "ALL" && w.commercial_status !== statusFilter) return false;
      if (pillarFilter !== "ALL" && w.product_pillar !== pillarFilter) return false;
      if (q) {
        const haystack = [
          w.product_name,
          w.product_code,
          w.product_pillar,
          w.product_family,
          w.pricing_model,
          w.commercial_status,
          w.primary_open_opp?.opportunity_name,
          w.primary_open_opp?.stage_name,
          w.primary_open_opp?.owner_name,
          w.latest_lost_opp?.closed_lost_reason,
          w.latest_lost_opp?.opportunity_name,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    if (sortBy === "arr_desc") {
      sorted.sort((a, b) => Number(b.estimated_arr_potential) - Number(a.estimated_arr_potential));
    } else if (sortBy === "peer_desc") {
      sorted.sort(
        (a, b) =>
          Number(b.peer_attach_pct) - Number(a.peer_attach_pct) ||
          Number(b.estimated_arr_potential) - Number(a.estimated_arr_potential)
      );
    } else if (sortBy === "recent_pitch") {
      sorted.sort((a, b) => {
        const da = a.latest_attempt_date || "0000-00-00";
        const db = b.latest_attempt_date || "0000-00-00";
        if (db !== da) return db.localeCompare(da);
        return Number(b.estimated_arr_potential) - Number(a.estimated_arr_potential);
      });
    } else {
      sorted.sort(
        (a, b) =>
          Number(a.priority_rank) - Number(b.priority_rank) ||
          Number(b.estimated_arr_potential) - Number(a.estimated_arr_potential)
      );
    }
    return sorted;
  }, [whitespace, statusFilter, pillarFilter, search, sortBy]);

  const exportCsv = () => {
    const headers = [
      "Account",
      "Product Code",
      "Product Name",
      "Pillar",
      "Family",
      "Commercial Status",
      "Est Cross-Sell ARR",
      "Pricing Model",
      "List Price",
      "Unit Basis",
      "Unit Count",
      "Gross List ARR",
      "Segment Net Factor",
      "Formula",
      "Open Opp",
      "Open Stage",
      "Open Close Date",
      "Open Quoted ARR",
      "Open Owner",
      "Prior Attempts",
      "Last Lost Date",
      "Last Lost Reason",
      "Last Lost Quoted ARR",
      "Prior Churn Date",
      "Prior Churned ARR",
      "Segment Peer Attach %",
      "Recommended Action",
    ];
    const esc = (v: unknown) => {
      const s = v === null || v === undefined ? "" : String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [
      headers.join(","),
      ...filtered.map((w) =>
        [
          account.account_name,
          w.product_code,
          w.product_name,
          w.product_pillar,
          w.product_family,
          w.commercial_status,
          w.estimated_arr_potential,
          w.pricing_model,
          w.list_price,
          w.unit_basis,
          w.unit_count,
          w.gross_list_arr,
          w.segment_net_factor,
          w.formula_text,
          w.primary_open_opp?.opportunity_name ?? "",
          w.primary_open_opp?.stage_name ?? "",
          w.primary_open_opp?.close_date ?? "",
          w.primary_open_opp?.line_arr ?? "",
          w.primary_open_opp?.owner_name ?? "",
          w.all_attempts_count,
          w.latest_lost_opp?.close_date ?? "",
          w.latest_lost_opp?.closed_lost_reason ?? "",
          w.latest_lost_opp?.line_arr ?? "",
          w.latest_churn?.churn_date ?? "",
          w.latest_churn?.arr ?? "",
          w.peer_attach_pct,
          w.recommended_action,
        ]
          .map(esc)
          .join(",")
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${String(account.account_name || "account")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")}-whitespace-playbook.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  if (!summary?.is_eligible_account || (whitespace ?? []).length === 0) {
    return (
      <div className="rounded-xl border border-[#E6E0D6] bg-[#FAF8F5] p-6 text-center">
        <Sparkles className="w-6 h-6 text-[#E85D2A] mx-auto mb-2" />
        <div className="text-sm font-bold text-[#14191F]">
          Whitespace Cross-Sell Playbook Unavailable
        </div>
        <p className="text-xs text-[#5F6B7A] mt-1 max-w-md mx-auto">
          Whitespace cross-sell modeling applies to active <strong>Customer</strong> accounts with
          unowned recurring add-on SKUs matching their segment and cuisine. This account is
          currently <strong>{account.account_status}</strong>.
        </p>
      </div>
    );
  }

  const netPct = Math.round(Number(summary.segment_net_factor || 0.86) * 100);
  const discPct = Number(summary.segment_discount_pct || 14);
  const filteredTam = filtered.reduce((s, r) => s + Number(r.estimated_arr_potential || 0), 0);

  return (
    <div className="space-y-4">
      {/* 1. Transparent Calculation Methodology Banner */}
      <div className="rounded-xl border border-[#E6E0D6] bg-[#FAF8F5] p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calculator className="w-4 h-4 text-[#E85D2A] shrink-0" />
            <span className="text-xs font-extrabold text-[#14191F]">
              How Whitespace TAM Is Calculated for {account.account_name}
            </span>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-white border border-[#E6E0D6] text-[#5F6B7A]">
              as of {summary.as_of_date}
            </span>
          </div>
          <button
            onClick={() => setShowFormulaDetails((v) => !v)}
            className="text-[11px] font-semibold text-[#5F6B7A] hover:text-[#E85D2A] inline-flex items-center gap-1 cursor-pointer"
          >
            {showFormulaDetails ? "Hide math" : "Show math"}
            {showFormulaDetails ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        {showFormulaDetails && (
          <div className="mt-2.5 pt-2.5 border-t border-[#E6E0D6] grid grid-cols-1 lg:grid-cols-3 gap-3 text-[11px]">
            <div className="bg-white rounded-lg border border-[#E6E0D6] p-2.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#5F6B7A] mb-1">
                1. SKU Eligibility Scope
              </div>
              <p className="text-[#14191F] leading-relaxed">
                Active recurring add-on SKUs matching{" "}
                <strong>{summary.account_segment}</strong> &amp;{" "}
                <strong>{summary.account_cuisine}</strong> (or All cuisines), excluding Core POS /
                Card-Present landing SKUs.
              </p>
              <div className="mt-1.5 text-[10px] text-[#5F6B7A] tabular-nums">
                Catalog penetration:{" "}
                <strong className="text-[#14191F]">
                  {summary.owned_eligible_skus} of {summary.total_eligible_skus}
                </strong>{" "}
                eligible add-ons owned ({summary.penetration_pct}%) ·{" "}
                <strong className="text-[#E85D2A]">{summary.unowned_sku_count} unowned</strong>
              </div>
            </div>

            <div className="bg-white rounded-lg border border-[#E6E0D6] p-2.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#5F6B7A] mb-1">
                2. Account Sizing Multiplier
              </div>
              <ul className="space-y-0.5 text-[#14191F] tabular-nums">
                <li>
                  • <strong>Per Location / Tiered GMV:</strong> List Price ×{" "}
                  <span className="font-mono font-bold text-[#E85D2A]">
                    {Number(summary.location_count).toLocaleString()} locations
                  </span>
                </li>
                <li>
                  • <strong>Per Employee:</strong> List Price ×{" "}
                  <span className="font-mono font-bold text-[#E85D2A]">
                    {Number(summary.employee_count).toLocaleString()} employees
                  </span>
                </li>
                <li>
                  • <strong>Flat:</strong> List Price × <span className="font-mono font-bold">1</span>
                </li>
              </ul>
            </div>

            <div className="bg-white rounded-lg border border-[#E6E0D6] p-2.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#5F6B7A] mb-1">
                3. Segment Net Realization Factor
              </div>
              <p className="text-[#14191F] leading-relaxed">
                Gross List ARR ×{" "}
                <span className="font-mono font-bold text-[#1F8A65]">{netPct}%</span> (assumes{" "}
                <strong>{discPct}%</strong> standard {summary.account_segment} discount; SMB 8% ·
                Mid-Market 14% · Enterprise 22%).
              </p>
              <div className="mt-1.5 text-[10px] text-[#5F6B7A] flex items-center gap-1">
                <Info className="w-3 h-3 text-[#E85D2A] shrink-0" />
                Hover any row&apos;s Est. ARR or click a row to see exact SKU math &amp; pitch history.
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 2. Clickable Status KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
        <button
          onClick={() => setStatusFilter("ALL")}
          className={`text-left rounded-xl border p-3 transition cursor-pointer ${
            statusFilter === "ALL"
              ? "border-[#E85D2A] bg-[#FFF8F5] ring-1 ring-[#E85D2A]"
              : "border-[#E6E0D6] bg-white hover:border-[#D3C8B8]"
          }`}
        >
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#5F6B7A] flex items-center justify-between">
            <span>Total Whitespace TAM</span>
            <Target className="w-3.5 h-3.5 text-[#E85D2A]" />
          </div>
          <div className="text-lg font-extrabold tabular-nums text-[#E85D2A] mt-0.5">
            {fmtCompact(summary.total_whitespace_tam)}
          </div>
          <div className="text-[10px] text-[#5F6B7A] tabular-nums">
            {summary.unowned_sku_count} unowned SKUs
          </div>
        </button>

        <button
          onClick={() =>
            setStatusFilter(statusFilter === "In Open Pipeline" ? "ALL" : "In Open Pipeline")
          }
          className={`text-left rounded-xl border p-3 transition cursor-pointer ${
            statusFilter === "In Open Pipeline"
              ? "border-[#D98A1C] bg-[#FFFBF2] ring-1 ring-[#D98A1C]"
              : "border-[#E6E0D6] bg-white hover:border-[#D3C8B8]"
          }`}
        >
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#5F6B7A] flex items-center justify-between">
            <span>In Open Pipeline</span>
            <Flame className="w-3.5 h-3.5 text-[#D98A1C]" />
          </div>
          <div className="text-lg font-extrabold tabular-nums text-[#D98A1C] mt-0.5">
            {fmtCompact(summary.in_pipeline_tam)}
          </div>
          <div className="text-[10px] text-[#5F6B7A] tabular-nums">
            {summary.in_pipeline_sku_count} SKUs · {fmtCompact(summary.in_pipeline_quoted_arr)} quoted
          </div>
        </button>

        <button
          onClick={() =>
            setStatusFilter(statusFilter === "Previously Churned" ? "ALL" : "Previously Churned")
          }
          className={`text-left rounded-xl border p-3 transition cursor-pointer ${
            statusFilter === "Previously Churned"
              ? "border-[#C93B3B] bg-[#FFF5F5] ring-1 ring-[#C93B3B]"
              : "border-[#E6E0D6] bg-white hover:border-[#D3C8B8]"
          }`}
        >
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#5F6B7A] flex items-center justify-between">
            <span>Previously Churned</span>
            <RotateCcw className="w-3.5 h-3.5 text-[#C93B3B]" />
          </div>
          <div className="text-lg font-extrabold tabular-nums text-[#C93B3B] mt-0.5">
            {fmtCompact(summary.previously_churned_tam)}
          </div>
          <div className="text-[10px] text-[#5F6B7A] tabular-nums">
            {summary.previously_churned_sku_count} win-back SKUs
          </div>
        </button>

        <button
          onClick={() =>
            setStatusFilter(
              statusFilter === "Previously Pitched (Lost)" ? "ALL" : "Previously Pitched (Lost)"
            )
          }
          className={`text-left rounded-xl border p-3 transition cursor-pointer ${
            statusFilter === "Previously Pitched (Lost)"
              ? "border-[#3B526B] bg-[#F5F8FB] ring-1 ring-[#3B526B]"
              : "border-[#E6E0D6] bg-white hover:border-[#D3C8B8]"
          }`}
        >
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#5F6B7A] flex items-center justify-between">
            <span>Pitched &amp; Lost</span>
            <History className="w-3.5 h-3.5 text-[#3B526B]" />
          </div>
          <div className="text-lg font-extrabold tabular-nums text-[#3B526B] mt-0.5">
            {fmtCompact(summary.previously_lost_tam)}
          </div>
          <div className="text-[10px] text-[#5F6B7A] tabular-nums">
            {summary.previously_lost_sku_count} SKUs w/ prior loss
          </div>
        </button>

        <button
          onClick={() => setStatusFilter(statusFilter === "Untouched" ? "ALL" : "Untouched")}
          className={`text-left rounded-xl border p-3 transition cursor-pointer ${
            statusFilter === "Untouched"
              ? "border-[#1F8A65] bg-[#F2FBF7] ring-1 ring-[#1F8A65]"
              : "border-[#E6E0D6] bg-white hover:border-[#D3C8B8]"
          }`}
        >
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#5F6B7A] flex items-center justify-between">
            <span>Untouched Greenfield</span>
            <Sparkles className="w-3.5 h-3.5 text-[#1F8A65]" />
          </div>
          <div className="text-lg font-extrabold tabular-nums text-[#1F8A65] mt-0.5">
            {fmtCompact(summary.untouched_tam)}
          </div>
          <div className="text-[10px] text-[#5F6B7A] tabular-nums">
            {summary.untouched_sku_count} never pitched
          </div>
        </button>
      </div>

      {/* 3. Filter / Sort / Export Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 bg-[#FAF8F5] rounded-xl border border-[#E6E0D6] p-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#5F6B7A] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search SKU, code, stage, lost reason..."
              className="pl-8 pr-3 py-1.5 text-xs bg-white border border-[#E6E0D6] rounded-lg w-60 focus:outline-none focus:border-[#E85D2A]"
            />
          </div>

          <select
            value={pillarFilter}
            onChange={(e) => setPillarFilter(e.target.value)}
            className="text-xs bg-white border border-[#E6E0D6] rounded-lg px-2.5 py-1.5 font-semibold text-[#14191F]"
          >
            <option value="ALL">All Pillars ({summary.unowned_sku_count})</option>
            {(summary.pillar_breakdown ?? []).map((p: any) => (
              <option key={p.pillar} value={p.pillar}>
                {p.pillar} ({p.sku_count} · {fmtCompact(p.tam)})
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            className="text-xs bg-white border border-[#E6E0D6] rounded-lg px-2.5 py-1.5 font-semibold text-[#14191F]"
          >
            <option value="priority">Sort: Seller Priority</option>
            <option value="arr_desc">Sort: Highest Est. ARR</option>
            <option value="peer_desc">Sort: Highest Peer Attach %</option>
            <option value="recent_pitch">Sort: Most Recently Pitched</option>
          </select>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-[11px] text-[#5F6B7A] tabular-nums">
            Showing <strong className="text-[#14191F]">{filtered.length}</strong> SKUs ·{" "}
            <strong className="text-[#E85D2A]">{fmtMoney(filteredTam)}</strong>
          </span>
          <button
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#14191F] text-white text-xs font-bold hover:bg-[#2A333E] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Export Playbook CSV
          </button>
        </div>
      </div>

      {/* 4. Seller-Ready Whitespace Table */}
      <div className="overflow-x-visible">
        <table className="w-full text-xs">
          <thead className="text-[10px] uppercase text-[#5F6B7A] border-b border-[#E6E0D6]">
            <tr>
              <th className="w-6 py-2"></th>
              <th className="text-left py-2 pr-2">Eligible Unowned SKU</th>
              <th className="text-left py-2 pr-2">Commercial Status</th>
              <th className="text-left py-2 pr-2">Pipeline &amp; Pitch History</th>
              <th className="text-right py-2 pr-3">Peer Attach</th>
              <th className="text-right py-2">
                <span className="inline-flex items-center gap-1">
                  Est. Cross-Sell ARR
                  <Calculator className="w-3 h-3 text-[#E85D2A]" />
                </span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F0ECE4]">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-xs text-[#5F6B7A]">
                  No whitespace SKUs match your current filter.
                </td>
              </tr>
            ) : (
              filtered.map((w) => {
                const isOpen = expandedId === w.product_id;
                const st = STATUS_STYLE[w.commercial_status] ?? STATUS_STYLE.Untouched;
                const openOpp = w.primary_open_opp;
                const lostOpp = w.latest_lost_opp;
                const churn = w.latest_churn;

                return (
                  <Fragment key={w.product_id}>
                    <tr
                      onClick={() => setExpandedId(isOpen ? null : w.product_id)}
                      className={`cursor-pointer transition ${
                        isOpen ? "bg-[#FFF8F5]" : "hover:bg-[#FAF8F5]"
                      }`}
                    >
                      <td className="py-2.5 pl-1 text-[#5F6B7A] align-top">
                        {isOpen ? (
                          <ChevronDown className="w-4 h-4 text-[#E85D2A]" />
                        ) : (
                          <ChevronRight className="w-4 h-4" />
                        )}
                      </td>

                      {/* SKU & Pillar */}
                      <td className="py-2.5 pr-3 align-top">
                        <div className="font-bold text-[#14191F] leading-snug">
                          {w.product_name}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-[#5F6B7A]">
                          <span className="font-mono font-semibold text-[#14191F]">
                            {w.product_code}
                          </span>
                          <span>·</span>
                          <span>{w.product_pillar}</span>
                          <span>·</span>
                          <span className="px-1.5 py-0.2 rounded bg-[#F3EFE9] text-[#5F6B7A] font-semibold">
                            {w.pricing_model}
                          </span>
                        </div>
                      </td>

                      {/* Commercial Status + secondary history flags */}
                      <td className="py-2.5 pr-3 align-top whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${st.pill}`}
                        >
                          {w.commercial_status}
                        </span>
                        {w.in_open_pipeline && w.previously_owned_churned && (
                          <div className="mt-1 text-[10px] font-semibold text-[#C93B3B]">
                            Win-back in progress
                          </div>
                        )}
                        {w.in_open_pipeline && w.previously_pitched_lost && (
                          <div className="mt-1 text-[10px] font-semibold text-[#3B526B]">
                            Re-pitch ({w.past_lost_opps.length} prior{" "}
                            {w.past_lost_opps.length === 1 ? "loss" : "losses"})
                          </div>
                        )}
                        {!w.in_open_pipeline && w.all_attempts_count > 1 && (
                          <div className="mt-1 text-[10px] text-[#5F6B7A]">
                            {w.all_attempts_count} total attempts
                          </div>
                        )}
                      </td>

                      {/* Pipeline & Pitch History — everything the seller needs immediately */}
                      <td className="py-2.5 pr-3 align-top max-w-md">
                        {openOpp ? (
                          <div className="space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onNavigate({
                                    page: "opportunity_detail",
                                    id: openOpp.opportunity_id,
                                  });
                                }}
                                className="font-bold text-[#14191F] hover:text-[#E85D2A] inline-flex items-center gap-1 cursor-pointer text-left"
                              >
                                {openOpp.opportunity_name}
                                <ExternalLink className="w-3 h-3 text-[#E85D2A]" />
                              </button>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                              <span className="px-1.5 py-0.5 rounded bg-[#14191F] text-white font-bold">
                                {openOpp.stage_name} ({openOpp.probability}%)
                              </span>
                              <span
                                className={`tabular-nums font-semibold ${
                                  openOpp.is_overdue ? "text-[#C93B3B]" : "text-[#5F6B7A]"
                                }`}
                              >
                                Closes {openOpp.close_date}
                                {openOpp.is_overdue ? " (Overdue)" : ""}
                              </span>
                              {openOpp.push_count > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-[#FEF5E7] text-[#B87212] font-bold">
                                  Pushed {openOpp.push_count}×
                                </span>
                              )}
                              <span className="text-[#1F8A65] font-bold tabular-nums">
                                Quoted {fmtMoney(openOpp.line_arr)}
                              </span>
                              <span className="text-[#5F6B7A]">· {openOpp.owner_name}</span>
                            </div>
                          </div>
                        ) : churn ? (
                          <div className="space-y-0.5">
                            <div className="text-[11px] font-bold text-[#C93B3B] flex items-center gap-1">
                              <RotateCcw className="w-3 h-3" />
                              Churned {churn.churn_date} ({fmtDaysAgo(churn.days_since_churn)}) ·
                              Prior ARR {fmtMoney(churn.arr)}
                            </div>
                            <div className="text-[10px] text-[#5F6B7A]">
                              Owned {churn.start_date} → {churn.churn_date} (qty {churn.quantity})
                              {lostOpp
                                ? ` · Also lost re-pitch on ${lostOpp.close_date} (${lostOpp.closed_lost_reason})`
                                : ""}
                            </div>
                          </div>
                        ) : lostOpp ? (
                          <div className="space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                              <span className="font-bold text-[#3B526B]">
                                Pitched &amp; Lost {lostOpp.close_date} (
                                {fmtDaysAgo(lostOpp.days_since_close)})
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-[#FDECEC] text-[#C93B3B] text-[10px] font-bold">
                                {lostOpp.closed_lost_reason}
                              </span>
                            </div>
                            <div className="text-[10px] text-[#5F6B7A] flex flex-wrap items-center gap-1.5">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onNavigate({
                                    page: "opportunity_detail",
                                    id: lostOpp.opportunity_id,
                                  });
                                }}
                                className="hover:text-[#E85D2A] underline font-semibold cursor-pointer"
                              >
                                {lostOpp.opportunity_name}
                              </button>
                              <span className="tabular-nums">
                                · Quoted {fmtMoney(lostOpp.line_arr)} (
                                {(lostOpp.discount_pct * 100).toFixed(0)}% disc.) ·{" "}
                                {lostOpp.owner_name}
                              </span>
                            </div>
                          </div>
                        ) : (
                          <div className="text-[11px] text-[#5F6B7A]">
                            <span className="font-semibold text-[#1F8A65]">Never pitched</span>
                            <span className="text-[10px] block">
                              No prior opp or subscription history on this account
                            </span>
                          </div>
                        )}
                      </td>

                      {/* Peer Attach Benchmark */}
                      <td className="py-2.5 pr-3 align-top text-right whitespace-nowrap">
                        <div className="font-bold tabular-nums text-[#14191F]">
                          {Number(w.peer_attach_pct).toFixed(1)}%
                        </div>
                        <div className="text-[10px] text-[#5F6B7A] tabular-nums">
                          {w.peer_owned_count} {summary.account_segment} peers
                        </div>
                      </td>

                      {/* Est. Cross-Sell ARR with Hover Formula Popover */}
                      <td
                        className="py-2.5 align-top text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="relative inline-block group">
                          <button
                            type="button"
                            onClick={() => setExpandedId(isOpen ? null : w.product_id)}
                            className="inline-flex items-center gap-1 font-extrabold tabular-nums text-[#E85D2A] border-b border-dashed border-[#E85D2A]/60 hover:border-[#E85D2A] cursor-pointer"
                          >
                            {fmtMoney(w.estimated_arr_potential)}
                          </button>

                          {/* Hover Formula Popover */}
                          <div className="hidden group-hover:block absolute right-0 top-full mt-1.5 z-40 w-80 text-left rounded-xl bg-[#14191F] text-white p-3.5 shadow-xl border border-[#2C3540] pointer-events-none">
                            <div className="text-[10px] font-bold uppercase tracking-wider text-[#F29B74] mb-2 flex items-center justify-between">
                              <span>Whitespace Calculation</span>
                              <span className="font-mono text-[#9AA5B4]">{w.product_code}</span>
                            </div>
                            <div className="space-y-1 text-[11px] tabular-nums">
                              <div className="flex justify-between">
                                <span className="text-[#9AA5B4]">Pricing Model</span>
                                <span className="font-semibold">{w.pricing_model}</span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-[#9AA5B4]">Annual List Price</span>
                                <span className="font-mono">
                                  {fmtMoney(w.list_price)}
                                  {w.unit_basis === "flat" ? " flat" : ` / ${w.unit_label}`}
                                </span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-[#9AA5B4]">Account Multiplier</span>
                                <span className="font-mono">
                                  × {Number(w.unit_count).toLocaleString()}{" "}
                                  {w.unit_basis === "flat" ? "(flat)" : w.unit_basis}
                                </span>
                              </div>
                              <div className="flex justify-between pt-1 border-t border-white/10">
                                <span className="text-[#9AA5B4]">Gross List ARR</span>
                                <span className="font-mono font-semibold">
                                  {fmtMoney(w.gross_list_arr)}
                                </span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-[#9AA5B4]">
                                  {summary.account_segment} Net Factor
                                </span>
                                <span className="font-mono text-[#6EE7B7]">
                                  × {netPct}% (-{discPct}% disc.)
                                </span>
                              </div>
                              <div className="flex justify-between pt-1.5 mt-1 border-t border-white/20 text-xs font-extrabold">
                                <span>Est. Cross-Sell ARR</span>
                                <span className="text-[#F29B74] font-mono">
                                  {fmtMoney(w.estimated_arr_potential)}
                                </span>
                              </div>
                              {openOpp && (
                                <div className="flex justify-between pt-1 text-[10px] text-[#FCD34D]">
                                  <span>Active Quoted ARR</span>
                                  <span className="font-mono font-bold">
                                    {fmtMoney(openOpp.line_arr)} (
                                    {openOpp.line_arr >= w.estimated_arr_potential ? "+" : ""}
                                    {fmtMoney(openOpp.line_arr - w.estimated_arr_potential)} vs.
                                    model)
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="text-[10px] text-[#5F6B7A] tabular-nums mt-0.5">
                          {w.unit_basis === "flat"
                            ? `${fmtMoney(w.list_price)} flat × ${netPct}%`
                            : `${fmtMoney(w.list_price)}/${w.unit_label} × ${Number(
                                w.unit_count
                              ).toLocaleString()} × ${netPct}%`}
                        </div>
                      </td>
                    </tr>

                    {/* Expanded Full Seller Dossier */}
                    {isOpen && (
                      <tr className="bg-[#FAF8F5]">
                        <td colSpan={6} className="p-4 border-b border-[#E6E0D6]">
                          <div className="space-y-3">
                            {/* Recommended Action Callout */}
                            <div className="rounded-lg bg-white border border-[#E6E0D6] border-l-4 border-l-[#E85D2A] p-3 flex items-start gap-2.5">
                              <TrendingUp className="w-4 h-4 text-[#E85D2A] shrink-0 mt-0.5" />
                              <div>
                                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#E85D2A]">
                                  Seller Action &amp; Context
                                </div>
                                <div className="text-xs font-semibold text-[#14191F] mt-0.5">
                                  {w.recommended_action}
                                </div>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                              {/* Formula Card */}
                              <div className="rounded-lg bg-white border border-[#E6E0D6] p-3">
                                <div className="text-[10px] font-bold uppercase tracking-wider text-[#5F6B7A] mb-2 flex items-center gap-1">
                                  <Calculator className="w-3.5 h-3.5 text-[#E85D2A]" />
                                  Valuation Formula Breakdown
                                </div>
                                <div className="space-y-1 text-[11px] tabular-nums">
                                  <div className="flex justify-between">
                                    <span className="text-[#5F6B7A]">Family / Subfamily</span>
                                    <span className="font-semibold text-right">
                                      {w.product_family}
                                    </span>
                                  </div>
                                  <div className="flex justify-between">
                                    <span className="text-[#5F6B7A]">Pricing Model</span>
                                    <span className="font-semibold">{w.pricing_model}</span>
                                  </div>
                                  <div className="flex justify-between">
                                    <span className="text-[#5F6B7A]">List Price</span>
                                    <span className="font-mono">
                                      {fmtMoney(w.list_price)}
                                      {w.unit_basis === "flat" ? " flat" : ` / ${w.unit_label}`}
                                    </span>
                                  </div>
                                  <div className="flex justify-between">
                                    <span className="text-[#5F6B7A]">Account Volume</span>
                                    <span className="font-mono">
                                      {Number(w.unit_count).toLocaleString()}{" "}
                                      {w.unit_basis === "flat" ? "flat" : w.unit_basis}
                                    </span>
                                  </div>
                                  <div className="flex justify-between">
                                    <span className="text-[#5F6B7A]">Gross List ARR</span>
                                    <span className="font-mono font-semibold">
                                      {fmtMoney(w.gross_list_arr)}
                                    </span>
                                  </div>
                                  <div className="flex justify-between">
                                    <span className="text-[#5F6B7A]">
                                      {summary.account_segment} Net Factor
                                    </span>
                                    <span className="font-mono">
                                      {netPct}% (-{discPct}% disc.)
                                    </span>
                                  </div>
                                  <div className="flex justify-between pt-1.5 border-t border-[#E6E0D6] font-extrabold text-[#E85D2A]">
                                    <span>Est. Cross-Sell ARR</span>
                                    <span className="font-mono">
                                      {fmtMoney(w.estimated_arr_potential)}
                                    </span>
                                  </div>
                                  <div className="pt-1.5 text-[10px] text-[#5F6B7A]">
                                    Peer Adoption: <strong>{w.peer_attach_pct}%</strong> of{" "}
                                    {summary.account_segment} ({w.peer_owned_count}/
                                    {summary.peer_segment_customer_count}) ·{" "}
                                    <strong>{w.cuisine_attach_pct}%</strong> in{" "}
                                    {summary.account_cuisine} ({w.cuisine_owned_count}/
                                    {summary.peer_cuisine_customer_count})
                                  </div>
                                </div>
                              </div>

                              {/* Pitch & Pipeline Timeline */}
                              <div className="lg:col-span-2 rounded-lg bg-white border border-[#E6E0D6] p-3 space-y-2.5">
                                <div className="text-[10px] font-bold uppercase tracking-wider text-[#5F6B7A] flex items-center justify-between">
                                  <span className="inline-flex items-center gap-1">
                                    <Clock className="w-3.5 h-3.5 text-[#3B526B]" />
                                    Complete Opportunity &amp; Ownership History on This SKU
                                  </span>
                                  <span className="font-mono">
                                    {w.all_attempts_count} opp{" "}
                                    {w.all_attempts_count === 1 ? "attempt" : "attempts"} ·{" "}
                                    {w.prior_subs.length} prior{" "}
                                    {w.prior_subs.length === 1 ? "sub" : "subs"}
                                  </span>
                                </div>

                                {w.open_opps.length === 0 &&
                                w.past_lost_opps.length === 0 &&
                                w.prior_subs.length === 0 ? (
                                  <div className="text-xs text-[#5F6B7A] py-3">
                                    Clean greenfield — this SKU has never been quoted on an
                                    opportunity or owned on a subscription for{" "}
                                    <strong>{account.account_name}</strong>.
                                  </div>
                                ) : (
                                  <div className="space-y-2">
                                    {/* Open Pipeline Opps */}
                                    {w.open_opps.map((o: any) => (
                                      <div
                                        key={o.opportunity_id}
                                        className="rounded-lg border border-[#F5D8A7] bg-[#FFFDF7] p-2.5 text-[11px]"
                                      >
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                          <button
                                            onClick={() =>
                                              onNavigate({
                                                page: "opportunity_detail",
                                                id: o.opportunity_id,
                                              })
                                            }
                                            className="font-bold text-[#14191F] hover:text-[#E85D2A] inline-flex items-center gap-1 cursor-pointer"
                                          >
                                            <span className="px-1.5 py-0.5 rounded bg-[#D98A1C] text-white text-[9px] uppercase">
                                              Open Pipe
                                            </span>
                                            {o.opportunity_name}
                                            <ExternalLink className="w-3 h-3 text-[#E85D2A]" />
                                          </button>
                                          <span className="font-mono font-extrabold text-[#1F8A65]">
                                            {fmtMoney(o.line_arr)} (
                                            {(o.discount_pct * 100).toFixed(1)}% disc.)
                                          </span>
                                        </div>
                                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-[#5F6B7A]">
                                          <span>
                                            Stage: <strong className="text-[#14191F]">{o.stage_name}</strong>{" "}
                                            ({o.probability}% · {o.forecast_category})
                                          </span>
                                          <span>·</span>
                                          <span>Opened {o.created_date} ({o.days_open}d ago)</span>
                                          <span>·</span>
                                          <span className={o.is_overdue ? "text-[#C93B3B] font-bold" : ""}>
                                            Close {o.close_date}
                                          </span>
                                          <span>·</span>
                                          <span>Owner: {o.owner_name}</span>
                                          <span>·</span>
                                          <span>Qty: {o.quantity}</span>
                                        </div>
                                        {o.next_step && (
                                          <div className="mt-1 text-[10px] text-[#14191F]">
                                            <strong>Next Step:</strong> {o.next_step}
                                          </div>
                                        )}
                                      </div>
                                    ))}

                                    {/* Prior Closed-Lost Pitches */}
                                    {w.past_lost_opps.map((o: any) => (
                                      <div
                                        key={o.opportunity_id}
                                        className="rounded-lg border border-[#CFD8E3] bg-[#F8FAFC] p-2.5 text-[11px]"
                                      >
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                          <button
                                            onClick={() =>
                                              onNavigate({
                                                page: "opportunity_detail",
                                                id: o.opportunity_id,
                                              })
                                            }
                                            className="font-bold text-[#14191F] hover:text-[#E85D2A] inline-flex items-center gap-1 cursor-pointer"
                                          >
                                            <span className="px-1.5 py-0.5 rounded bg-[#3B526B] text-white text-[9px] uppercase">
                                              Closed Lost
                                            </span>
                                            {o.opportunity_name}
                                            <ExternalLink className="w-3 h-3 text-[#E85D2A]" />
                                          </button>
                                          <span className="font-mono font-bold text-[#3B526B]">
                                            Quoted {fmtMoney(o.line_arr)} (
                                            {(o.discount_pct * 100).toFixed(1)}% disc.)
                                          </span>
                                        </div>
                                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-[#5F6B7A]">
                                          <span className="inline-flex items-center gap-1 text-[#C93B3B] font-bold">
                                            <AlertTriangle className="w-3 h-3" />
                                            Loss Reason: {o.closed_lost_reason}
                                          </span>
                                          <span>·</span>
                                          <span>
                                            Pitched {o.created_date} → Lost {o.close_date} (
                                            {fmtDaysAgo(o.days_since_close)})
                                          </span>
                                          <span>·</span>
                                          <span>Rep: {o.owner_name}</span>
                                        </div>
                                      </div>
                                    ))}

                                    {/* Prior Subscriptions / Churn History */}
                                    {w.prior_subs.map((ps: any) => (
                                      <div
                                        key={ps.subscription_id}
                                        className="rounded-lg border border-[#F5C2C2] bg-[#FFF8F8] p-2.5 text-[11px]"
                                      >
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                          <div className="font-bold text-[#C93B3B] flex items-center gap-1.5">
                                            <span className="px-1.5 py-0.5 rounded bg-[#C93B3B] text-white text-[9px] uppercase">
                                              Prior Sub ({ps.status})
                                            </span>
                                            <span className="font-mono text-[#14191F]">
                                              {ps.subscription_id}
                                            </span>
                                          </div>
                                          <span className="font-mono font-bold text-[#C93B3B]">
                                            Prior ARR {fmtMoney(ps.arr)} (qty {ps.quantity})
                                          </span>
                                        </div>
                                        <div className="mt-1 text-[10px] text-[#5F6B7A]">
                                          Term: {ps.start_date} → {ps.churn_date} (ended{" "}
                                          {fmtDaysAgo(ps.days_since_churn)}) · Discount{" "}
                                          {(ps.discount_pct * 100).toFixed(1)}%
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
