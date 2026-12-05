import { useEffect, useState } from "react";
import { AlertTriangle, ArrowRight, TrendingUp } from "lucide-react";
import { Area, AreaChart, Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { apiGet, fmtCompact, fmtMoney } from "../api/client";
import type { Route } from "../components/TopNav";

interface HomeData {
  snapshot_date: string;
  kpis: {
    ending_arr: number;
    active_customers: number;
    open_pipeline_arr: number;
    open_opps: number;
    ltm_grr_pct: number;
    ltm_nrr_pct: number;
  };
  hygiene: {
    open_opps: number;
    past_due: number;
    bad_next_step: number;
    excessive_pushes: number;
    no_primary_quote: number;
    stage2_no_quote: number;
    sync_drift: number;
  };
  arr_trend: { month: string; ending_arr: number; active_customers: number }[];
  pipe_by_stage: { stage_name: string; opp_count: number; total_arr: number }[];
  closing_soon: any[];
  recent_wins: any[];
}

export function HomePage({ onNavigate, refreshKey }: { onNavigate: (r: Route) => void; refreshKey: number }) {
  const [data, setData] = useState<HomeData | null>(null);

  useEffect(() => {
    apiGet<HomeData>("/api/home").then(setData);
  }, [refreshKey]);

  if (!data) {
    return <div className="p-10 text-center text-sm text-[#5F6B7A]">Loading TableStack CRM Command Center...</div>;
  }

  const { kpis, hygiene } = data;
  const hygPills = [
    { label: "Past-Due Close Dates", count: hygiene.past_due, flag: "past_due", tone: "red" },
    { label: "Zombie Deals (Push ≥ 3)", count: hygiene.excessive_pushes, flag: "excessive_push", tone: "red" },
    { label: "Missing / Stale Next Steps", count: hygiene.bad_next_step, flag: "bad_next_step", tone: "amber" },
    { label: "Missing Primary Quote", count: hygiene.no_primary_quote, flag: "no_primary_quote", tone: "amber" },
    { label: "Stage 2 With No Quote", count: hygiene.stage2_no_quote, flag: "stage2_no_quote", tone: "amber" },
    { label: "Quote ↔ OLI Sync Drift", count: hygiene.sync_drift, flag: "sync_drift", tone: "red" },
  ];

  return (
    <div className="space-y-5">
      {/* Page Title */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-widest text-[#E85D2A]">
            Executive &amp; Sales Command Center
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight">TableStack Revenue Snapshot</h1>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs font-mono px-3 py-1 rounded-full bg-white border border-[#E6E0D6] text-[#5F6B7A]">
            As of {data.snapshot_date}
          </span>
          <button
            onClick={() => onNavigate({ page: "opportunities", initialView: "kanban" })}
            className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-[#E85D2A] text-white hover:bg-[#d45020] cursor-pointer"
          >
            Open Pipeline Kanban
          </button>
          <button
            onClick={() => onNavigate({ page: "reports" })}
            className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-[#14191F] text-white hover:bg-[#26313d] cursor-pointer"
          >
            Self-Serve EDA Studio
          </button>
        </div>
      </div>

      {/* Hero KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3.5">
        {[
          { lbl: "Active ARR", val: fmtCompact(kpis.ending_arr), sub: `${kpis.active_customers.toLocaleString()} active logos` },
          { lbl: "Open Pipeline", val: fmtCompact(kpis.open_pipeline_arr), sub: `${kpis.open_opps.toLocaleString()} open opps` },
          { lbl: "LTM GRR (Pillar)", val: `${kpis.ltm_grr_pct.toFixed(2)}%`, sub: "Account × Pillar grain" },
          { lbl: "LTM NRR (Pillar)", val: `${kpis.ltm_nrr_pct.toFixed(2)}%`, sub: "Includes cross-sell + upsell" },
          { lbl: "Avg ARR / Logo", val: fmtCompact(kpis.ending_arr / Math.max(1, kpis.active_customers)), sub: "Blended across segments" },
        ].map((c) => (
          <div
            key={c.lbl}
            className="bg-white rounded-xl border border-[#E6E0D6] border-t-[3px] border-t-[#E85D2A] p-4 shadow-xs"
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#5F6B7A]">{c.lbl}</div>
            <div className="text-2xl font-extrabold tabular-nums mt-1">{c.val}</div>
            <div className="text-xs text-[#5F6B7A] mt-1">{c.sub}</div>
          </div>
        ))}
      </div>

      {/* Clickable CRM Hygiene Watchlist */}
      <div className="bg-white rounded-xl border border-[#E6E0D6] p-4 shadow-xs">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-[#E85D2A]" />
            <h2 className="text-sm font-extrabold">Live CRM Hygiene Watchlist — Click any tile to inspect deals</h2>
          </div>
          <span className="text-xs text-[#5F6B7A]">Updates live as you edit deals</span>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-6 gap-2.5">
          {hygPills.map((h) => (
            <button
              key={h.flag}
              onClick={() => onNavigate({ page: "opportunities", initialHygiene: h.flag, initialView: "list" })}
              className={`text-left p-3 rounded-lg border transition-all hover:shadow-sm cursor-pointer ${
                h.tone === "red"
                  ? "bg-[#FDECEC] border-[#F3C6C6] hover:border-[#C93B3B]"
                  : "bg-[#FEF5E7] border-[#F5D9A6] hover:border-[#D98A1C]"
              }`}
            >
              <div className="text-[10px] font-bold uppercase tracking-wide text-[#14191F]">{h.label}</div>
              <div
                className={`text-xl font-extrabold tabular-nums mt-1 ${
                  h.tone === "red" ? "text-[#C93B3B]" : "text-[#D98A1C]"
                }`}
              >
                {h.count.toLocaleString()}
              </div>
              <div className="text-[11px] text-[#5F6B7A] flex items-center gap-1 mt-0.5">
                Inspect <ArrowRight className="w-3 h-3" />
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-[#E6E0D6] p-4 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-sm font-extrabold flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-[#1F8A65]" /> Active ARR Trajectory (2024 – 2026)
            </h2>
            <span className="text-xs text-[#5F6B7A]">Temporal Subscription Ledger</span>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.arr_trend}>
                <XAxis dataKey="month" tick={{ fontSize: 10, fill: "#5F6B7A" }} interval={5} />
                <YAxis
                  tick={{ fontSize: 10, fill: "#5F6B7A" }}
                  tickFormatter={(v) => `$${(v / 1e6).toFixed(0)}M`}
                  width={54}
                />
                <Tooltip formatter={(v: number) => fmtMoney(v)} />
                <Area type="monotone" dataKey="ending_arr" stroke="#E85D2A" fill="#E85D2A" fillOpacity={0.14} strokeWidth={2.5} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-[#E6E0D6] p-4 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-sm font-extrabold">Open Pipeline by Sales Stage</h2>
            <span className="text-xs text-[#5F6B7A]">Total ARR across open opps</span>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.pipe_by_stage}>
                <XAxis dataKey="stage_name" tick={{ fontSize: 10, fill: "#5F6B7A" }} />
                <YAxis
                  tick={{ fontSize: 10, fill: "#5F6B7A" }}
                  tickFormatter={(v) => `$${(v / 1e6).toFixed(0)}M`}
                  width={54}
                />
                <Tooltip formatter={(v: number) => fmtMoney(v)} />
                <Bar dataKey="total_arr" fill="#3B526B" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Bottom Tables: Top In-Quarter Deals & Recent Wins */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-[#E6E0D6] p-4 shadow-xs">
          <h2 className="text-sm font-extrabold mb-2.5">Top Open Opportunities Closing Q4 2026</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#E6E0D6] text-[10px] uppercase text-[#5F6B7A]">
                  <th className="text-left py-2">Opportunity</th>
                  <th className="text-left py-2">Stage</th>
                  <th className="text-left py-2">Close</th>
                  <th className="text-right py-2">ARR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0ECE4]">
                {data.closing_soon.map((o) => (
                  <tr key={o.opportunity_id} className="hover:bg-[#FAF8F5]">
                    <td className="py-2 pr-2">
                      <button
                        onClick={() => onNavigate({ page: "opportunity_detail", id: o.opportunity_id })}
                        className="font-semibold text-[#14191F] hover:text-[#E85D2A] text-left cursor-pointer"
                      >
                        {o.opportunity_name}
                      </button>
                      <div className="text-[11px] text-[#5F6B7A]">{o.owner_name} · {o.segment}</div>
                    </td>
                    <td className="py-2 pr-2 whitespace-nowrap">{o.stage_name.replace(/^\d-/, "")}</td>
                    <td className={`py-2 pr-2 tabular-nums whitespace-nowrap ${o.is_past_due ? "text-[#C93B3B] font-bold" : ""}`}>
                      {String(o.close_date).slice(0, 10)}
                    </td>
                    <td className="py-2 text-right tabular-nums font-bold">{fmtCompact(o.total_arr)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-[#E6E0D6] p-4 shadow-xs">
          <h2 className="text-sm font-extrabold mb-2.5">Recent Closed-Won Bookings (New + Expansion)</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#E6E0D6] text-[10px] uppercase text-[#5F6B7A]">
                  <th className="text-left py-2">Opportunity</th>
                  <th className="text-left py-2">Type</th>
                  <th className="text-left py-2">Won Date</th>
                  <th className="text-right py-2">ARR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0ECE4]">
                {data.recent_wins.map((o) => (
                  <tr key={o.opportunity_id} className="hover:bg-[#FAF8F5]">
                    <td className="py-2 pr-2">
                      <button
                        onClick={() => onNavigate({ page: "opportunity_detail", id: o.opportunity_id })}
                        className="font-semibold text-[#14191F] hover:text-[#E85D2A] text-left cursor-pointer"
                      >
                        {o.opportunity_name}
                      </button>
                      <div className="text-[11px] text-[#5F6B7A]">{o.owner_name} · {o.segment}</div>
                    </td>
                    <td className="py-2 pr-2 whitespace-nowrap">{o.opportunity_type}</td>
                    <td className="py-2 pr-2 tabular-nums whitespace-nowrap">{String(o.close_date).slice(0, 10)}</td>
                    <td className="py-2 text-right tabular-nums font-bold text-[#1F8A65]">{fmtCompact(o.total_arr)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
