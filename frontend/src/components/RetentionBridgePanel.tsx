import { useEffect, useState } from "react";
import { Download, MousePointerClick, Search, Sparkles } from "lucide-react";
import { apiGet, fmtCompact, fmtMoney } from "../api/client";
import type { Route } from "./TopNav";

interface WfBar {
  bucket: string;
  label: string;
  kind: "base" | "total" | "pos" | "neg";
  arr: number;
  account_count: number;
}

interface RetBridgeResp {
  rows: any[];
  waterfall: WfBar[];
  tie_out_diff: number;
  summary: {
    prior_arr: number;
    ending_arr: number;
    net_arr_delta: number;
    yoy_growth_pct: number;
    grr_pct: number;
    account_grr_pct: number;
    grr_spread_bps: number;
    nrr_pct: number;
    logo_churn: number;
    product_churn: number;
    downsell: number;
    cross_sell: number;
    upsell: number;
    new_logos: number;
  };
}

interface AccDrillResp {
  bucket: string;
  account_count: number;
  total_bucket_arr: number;
  accounts: any[];
}

const ALL_PILLARS = [
  "Core POS & Hardware",
  "Payments & FinTech",
  "Digital Ordering & Guest",
  "Back-of-House & Ops",
  "Team & Payroll",
  "Analytics, API & Services",
];

function downloadCsv(rows: Record<string, any>[], filename: string) {
  if (!rows.length) return;
  const cols = Object.keys(rows[0]).filter((c) => c !== "pillar_details");
  const esc = (v: any) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function RetentionBridgePanel({ onNavigate }: { onNavigate?: (r: Route) => void }) {
  const [startDate, setStartDate] = useState("2025-11-30");
  const [endDate, setEndDate] = useState("2026-11-30");
  const [segment, setSegment] = useState("");
  const [pillar, setPillar] = useState("");

  const [bridge, setBridge] = useState<RetBridgeResp | null>(null);
  const [selectedBucket, setSelectedBucket] = useState<string>("product_churn");
  const [hoveredBucket, setHoveredBucket] = useState<string | null>(null);
  const [accountsData, setAccountsData] = useState<AccDrillResp | null>(null);
  const [loadingAccounts, setLoadingAccounts] = useState(false);
  const [acctSearch, setAcctSearch] = useState("");

  useEffect(() => {
    const qs = new URLSearchParams({
      start_date: startDate,
      end_date: endDate,
      segment,
      product_pillar: pillar,
    });
    apiGet<RetBridgeResp>(`/api/eda/retention-bridge?${qs}`).then((res) => {
      setBridge(res);
      const cur = res.waterfall.find((b) => b.bucket === selectedBucket);
      if (!cur || cur.account_count === 0) {
        const fallback =
          res.waterfall.find((b) => b.bucket === "product_churn" && b.account_count > 0) ||
          res.waterfall.find((b) => b.bucket === "logo_churn" && b.account_count > 0) ||
          res.waterfall.find((b) => b.account_count > 0) ||
          res.waterfall[0];
        if (fallback) setSelectedBucket(fallback.bucket);
      }
    });
  }, [startDate, endDate, segment, pillar]);

  useEffect(() => {
    if (!selectedBucket) return;
    setLoadingAccounts(true);
    const qs = new URLSearchParams({
      bucket: selectedBucket,
      start_date: startDate,
      end_date: endDate,
      segment,
      product_pillar: pillar,
    });
    apiGet<AccDrillResp>(`/api/eda/retention-bridge/accounts?${qs}`)
      .then(setAccountsData)
      .finally(() => setLoadingAccounts(false));
  }, [selectedBucket, startDate, endDate, segment, pillar]);

  function applyPreset(id: string) {
    if (id === "ltm_26") {
      setStartDate("2025-11-30");
      setEndDate("2026-11-30");
    } else if (id === "ltm_25") {
      setStartDate("2024-11-30");
      setEndDate("2025-11-30");
    } else if (id === "fy26_ytd") {
      setStartDate("2025-12-31");
      setEndDate("2026-12-05");
    } else if (id === "cohort_24m") {
      setStartDate("2024-11-30");
      setEndDate("2026-11-30");
    }
  }

  // Compute floating SVG waterfall geometry
  const bars = (() => {
    if (!bridge) return [];
    let running = 0;
    return bridge.waterfall.map((b) => {
      const val = Number(b.arr);
      let lo = 0;
      let hi = 0;
      if (b.kind === "base" || b.kind === "total") {
        lo = 0;
        hi = Math.max(0, val);
        running = val;
      } else {
        lo = Math.min(running, running + val);
        hi = Math.max(running, running + val);
        running += val;
      }
      return { ...b, val, lo, hi, runAfter: running };
    });
  })();

  const yMax = Math.max(1, ...bars.map((b) => b.hi)) * 1.18;
  const W = 1080;
  const H = 305;
  const padL = 66;
  const padR = 20;
  const padT = 34;
  const padB = 64;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const slotW = plotW / Math.max(1, bars.length);
  const barW = Math.min(64, slotW * 0.62);
  const yPx = (v: number) => padT + plotH * (1 - Math.max(0, v) / yMax);

  const colorFor = (kind: string) => {
    if (kind === "base") return "#3B526B";
    if (kind === "total") return "#14191F";
    if (kind === "pos") return "#1F8A65";
    return "#C93B3B";
  };

  const selectedMeta = bridge?.waterfall.find((b) => b.bucket === selectedBucket);
  const isDeltaBucket = selectedMeta?.kind === "pos" || selectedMeta?.kind === "neg";

  const filteredAccounts = (accountsData?.accounts ?? []).filter((a) => {
    if (!acctSearch.trim()) return true;
    const q = acctSearch.toLowerCase();
    return (
      String(a.account_name || "").toLowerCase().includes(q) ||
      String(a.relevant_pillars || "").toLowerCase().includes(q) ||
      String(a.csm_name || "").toLowerCase().includes(q) ||
      String(a.owner_name || "").toLowerCase().includes(q) ||
      String(a.cuisine_type || "").toLowerCase().includes(q)
    );
  });

  const grossLossTotal = bridge
    ? bridge.summary.logo_churn + bridge.summary.product_churn + bridge.summary.downsell
    : 0;

  return (
    <div className="space-y-4">
      {/* Window Presets */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-[#5F6B7A] flex items-center gap-1 mr-1">
          <Sparkles className="w-3.5 h-3.5 text-[#E85D2A]" /> Retention Windows:
        </span>
        {[
          { id: "ltm_26", label: "LTM Nov 2026 (25-11 → 26-11)" },
          { id: "ltm_25", label: "LTM Nov 2025 (24-11 → 25-11)" },
          { id: "fy26_ytd", label: "FY26 YTD (Dec 25 → Dec 26)" },
          { id: "cohort_24m", label: "24-Month Cohort (24-11 → 26-11)" },
        ].map((p) => (
          <button
            key={p.id}
            onClick={() => applyPreset(p.id)}
            className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-white border border-[#E6E0D6] hover:border-[#E85D2A] hover:text-[#E85D2A] cursor-pointer"
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Controls */}
      <div className="bg-white rounded-xl border border-[#E6E0D6] p-3.5 flex flex-wrap items-end gap-3 shadow-xs">
        <div>
          <label className="block text-[10px] font-bold uppercase text-[#5F6B7A] mb-1">Prior Snapshot Date</label>
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-[#E6E0D6] text-xs font-mono" />
        </div>
        <div>
          <label className="block text-[10px] font-bold uppercase text-[#5F6B7A] mb-1">Ending Snapshot Date</label>
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-[#E6E0D6] text-xs font-mono" />
        </div>
        <div>
          <label className="block text-[10px] font-bold uppercase text-[#5F6B7A] mb-1">Segment</label>
          <select value={segment} onChange={(e) => setSegment(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-[#E6E0D6] text-xs bg-white font-semibold">
            <option value="">All Segments</option>
            <option value="Enterprise">Enterprise</option>
            <option value="Mid-Market">Mid-Market</option>
            <option value="SMB">SMB</option>
          </select>
        </div>
        <div>
          <label className="block text-[10px] font-bold uppercase text-[#5F6B7A] mb-1">Product Pillar</label>
          <select value={pillar} onChange={(e) => setPillar(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-[#E6E0D6] text-xs bg-white font-semibold">
            <option value="">All 6 Product Pillars</option>
            {ALL_PILLARS.map((pl) => (
              <option key={pl} value={pl}>{pl}</option>
            ))}
          </select>
        </div>

        {bridge && (
          <div className="ml-auto flex items-center gap-2">
            <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#E8F5F0] text-[#1F8A65] font-mono">
              ✓ Tie-Out: ${Number(bridge.tie_out_diff).toFixed(2)}
            </span>
            <button
              onClick={() => downloadCsv(bridge.rows, `retention-bridge-${startDate}-to-${endDate}.csv`)}
              className="px-3 py-1.5 rounded-lg bg-[#14191F] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Pillar Summary CSV
            </button>
          </div>
        )}
      </div>

      {/* 5 Executive Retention KPI Cards */}
      {bridge && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <div className="bg-white rounded-xl border border-[#E6E0D6] border-t-[3px] border-t-[#3B526B] p-3">
            <div className="text-[10px] font-bold uppercase text-[#5F6B7A]">Prior → Ending ARR</div>
            <div className="text-base font-extrabold tabular-nums mt-0.5">
              {fmtCompact(bridge.summary.prior_arr)} → {fmtCompact(bridge.summary.ending_arr)}
            </div>
            <div className="text-[11px] font-bold text-[#1F8A65] tabular-nums">
              {fmtCompact(bridge.summary.net_arr_delta, true)} ({bridge.summary.yoy_growth_pct >= 0 ? "+" : ""}
              {bridge.summary.yoy_growth_pct.toFixed(1)}%)
            </div>
          </div>

          <div className="bg-white rounded-xl border border-[#E6E0D6] border-t-[3px] border-t-[#14191F] p-3">
            <div className="text-[10px] font-bold uppercase text-[#5F6B7A]">GRR (Acct × Pillar)</div>
            <div className="text-xl font-extrabold tabular-nums mt-0.5">{bridge.summary.grr_pct.toFixed(2)}%</div>
            <div className="text-[11px] text-[#5F6B7A]">
              Acct GRR {bridge.summary.account_grr_pct.toFixed(2)}%{" "}
              {bridge.summary.grr_spread_bps > 0 ? `(-${bridge.summary.grr_spread_bps} bps)` : ""}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-[#E6E0D6] border-t-[3px] border-t-[#1F8A65] p-3">
            <div className="text-[10px] font-bold uppercase text-[#5F6B7A]">NRR (Acct × Pillar)</div>
            <div className="text-xl font-extrabold tabular-nums text-[#1F8A65] mt-0.5">
              {bridge.summary.nrr_pct.toFixed(2)}%
            </div>
            <div className="text-[11px] text-[#5F6B7A] tabular-nums">
              Exp: +{fmtCompact(bridge.summary.cross_sell + bridge.summary.upsell)}
            </div>
          </div>

          <div className="bg-[#FDECEC] rounded-xl border border-[#F3C6C6] border-t-[3px] border-t-[#C93B3B] p-3">
            <div className="text-[10px] font-bold uppercase text-[#C93B3B]">Total Gross Loss</div>
            <div className="text-xl font-extrabold tabular-nums text-[#C93B3B] mt-0.5">
              {fmtCompact(grossLossTotal, true)}
            </div>
            <div className="text-[11px] text-[#5F6B7A] tabular-nums">
              Prod Churn: {fmtCompact(bridge.summary.product_churn, true)}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-[#E6E0D6] border-t-[3px] border-t-[#E85D2A] p-3">
            <div className="text-[10px] font-bold uppercase text-[#5F6B7A]">New Logos Added</div>
            <div className="text-xl font-extrabold tabular-nums text-[#E85D2A] mt-0.5">
              +{fmtCompact(bridge.summary.new_logos)}
            </div>
            <div className="text-[11px] text-[#5F6B7A]">Click bar to inspect logos</div>
          </div>
        </div>
      )}

      {/* Interactive Floating SVG Retention Waterfall */}
      {bridge && (
        <div className="bg-white rounded-xl border border-[#E6E0D6] p-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#E85D2A]">
                Interactive LTM ARR &amp; Retention Waterfall (Account × Product Pillar)
              </div>
              <h2 className="text-sm font-extrabold">
                ARR Rollforward ({startDate} → {endDate})
                {segment ? ` · ${segment}` : ""}
                {pillar ? ` · ${pillar}` : ""}
              </h2>
            </div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#5F6B7A] bg-[#FAF8F5] px-3 py-1 rounded-full border border-[#E6E0D6]">
              <MousePointerClick className="w-3.5 h-3.5 text-[#E85D2A]" />
              Click any bar to inspect accounts &amp; exact pillars
            </div>
          </div>

          <div className="overflow-x-auto">
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[760px] h-auto select-none">
              {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                const gv = yMax * frac;
                const gy = yPx(gv);
                return (
                  <g key={frac}>
                    <line x1={padL} y1={gy} x2={W - padR} y2={gy} stroke="#E6E0D6" strokeWidth={frac === 0 ? 1.3 : 1} />
                    <text x={padL - 8} y={gy + 3.5} textAnchor="end" fontSize="10" fill="#5F6B7A" fontFamily="JetBrains Mono, monospace">
                      {fmtCompact(gv)}
                    </text>
                  </g>
                );
              })}

              {bars.map((b, idx) => {
                const cx = padL + (idx + 0.5) * slotW;
                const bx = cx - barW / 2;
                const yTop = yPx(b.hi);
                const yBot = yPx(b.lo);
                const rectH = Math.max(4, yBot - yTop);
                const fill = colorFor(b.kind);
                const isSelected = b.bucket === selectedBucket;
                const isHovered = b.bucket === hoveredBucket;
                const prev = idx > 0 ? bars[idx - 1] : null;
                const isDelta = b.kind === "pos" || b.kind === "neg";

                return (
                  <g
                    key={b.bucket}
                    onClick={() => setSelectedBucket(b.bucket)}
                    onMouseEnter={() => setHoveredBucket(b.bucket)}
                    onMouseLeave={() => setHoveredBucket(null)}
                    className="cursor-pointer"
                  >
                    {/* Generous column hit area so small bars like Product Churn are effortless to click */}
                    <rect
                      x={padL + idx * slotW + 2}
                      y={padT - 10}
                      width={slotW - 4}
                      height={plotH + padB + 4}
                      rx={8}
                      fill={isSelected || isHovered ? "#FAF8F5" : "transparent"}
                      stroke={isSelected ? "#E85D2A" : "transparent"}
                      strokeWidth={isSelected ? 1.5 : 0}
                    />

                    {prev && b.kind !== "base" && (
                      <line
                        x1={padL + (idx - 0.5) * slotW + barW / 2}
                        y1={yPx(prev.runAfter)}
                        x2={bx}
                        y2={yPx(prev.runAfter)}
                        stroke="#5F6B7A"
                        strokeWidth={1}
                        strokeDasharray="3,3"
                        opacity={0.55}
                      />
                    )}

                    <rect
                      x={bx}
                      y={yTop}
                      width={barW}
                      height={rectH}
                      rx={5}
                      fill={fill}
                      opacity={selectedBucket && !isSelected && !isHovered ? 0.72 : 1}
                    />

                    <text
                      x={cx}
                      y={yTop - 8}
                      textAnchor="middle"
                      fontSize="10.5"
                      fontWeight={isSelected ? 800 : 700}
                      fill={fill}
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {fmtCompact(b.val, isDelta)}
                    </text>

                    <text
                      x={cx}
                      y={padT + plotH + 18}
                      textAnchor="middle"
                      fontSize="10.5"
                      fontWeight={isSelected ? 800 : 600}
                      fill={isSelected ? "#E85D2A" : "#14191F"}
                      fontFamily="Inter, sans-serif"
                    >
                      {b.label}
                    </text>

                    <text
                      x={cx}
                      y={padT + plotH + 34}
                      textAnchor="middle"
                      fontSize="9.5"
                      fontWeight={600}
                      fill="#5F6B7A"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {b.account_count.toLocaleString()} accts
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      )}

      {/* Account x Pillar Drill-Down Table for the Clicked Bar */}
      <div className="bg-white rounded-xl border border-[#E6E0D6] border-t-4 border-t-[#E85D2A] shadow-xs overflow-hidden">
        <div className="p-4 border-b border-[#E6E0D6] bg-[#FAF8F5] flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-widest text-[#E85D2A]">
                Account × Pillar Drill-Down
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#14191F] text-white font-mono">
                {selectedMeta?.label ?? selectedBucket}
              </span>
            </div>
            <h3 className="text-base font-extrabold mt-0.5">
              {loadingAccounts
                ? "Loading accounts..."
                : `${accountsData?.account_count.toLocaleString() ?? 0} Accounts · Bar Total: ${fmtMoney(
                    accountsData?.total_bucket_arr ?? 0,
                    isDeltaBucket
                  )}`}
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#5F6B7A] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={acctSearch}
                onChange={(e) => setAcctSearch(e.target.value)}
                placeholder="Filter by account, pillar, CSM, cuisine..."
                className="pl-8 pr-3 py-1.5 rounded-lg border border-[#E6E0D6] bg-white text-xs w-64 focus:outline-none focus:border-[#E85D2A]"
              />
            </div>
            <button
              disabled={!filteredAccounts.length}
              onClick={() => downloadCsv(filteredAccounts, `retention-${selectedBucket}-accounts.csv`)}
              className="px-3 py-1.5 rounded-lg bg-[#E85D2A] text-white text-xs font-bold flex items-center gap-1.5 hover:bg-[#d45020] disabled:opacity-40 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Export {filteredAccounts.length} Accounts CSV
            </button>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[460px]">
          {!loadingAccounts && filteredAccounts.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#5F6B7A]">
              No accounts contributed to <strong>{selectedMeta?.label}</strong> for this filter. Click another bar above.
            </div>
          ) : (
            <table className="w-full text-xs">
              <thead className="bg-[#FAF8F5] text-[10px] uppercase text-[#5F6B7A] border-b border-[#E6E0D6] sticky top-0 z-10">
                <tr>
                  <th className="text-left px-3 py-2.5">Account</th>
                  <th className="text-left px-2.5 py-2.5">Segment · CSM / AE</th>
                  <th className="text-left px-2.5 py-2.5">Relevant Product Pillar(s) &amp; $ Impact</th>
                  <th className="text-right px-2.5 py-2.5">Prior → Ending ARR</th>
                  <th className="text-right px-2.5 py-2.5">GRR / NRR</th>
                  <th className="text-right px-3 py-2.5">Bar Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0ECE4]">
                {filteredAccounts.slice(0, 200).map((a) => {
                  const details: { pillar: string; arr: number }[] = Array.isArray(a.pillar_details)
                    ? a.pillar_details
                    : [];
                  return (
                    <tr key={a.account_id} className="hover:bg-[#FAF8F5]">
                      <td className="px-3 py-2.5">
                        <button
                          onClick={() => onNavigate?.({ page: "account_detail", id: a.account_id })}
                          className="font-bold text-[#14191F] hover:text-[#E85D2A] text-left cursor-pointer"
                        >
                          {a.account_name}
                        </button>
                        <div className="text-[11px] text-[#5F6B7A]">
                          {a.cuisine_type} · {a.location_count} locs
                        </div>
                      </td>

                      <td className="px-2.5 py-2.5 whitespace-nowrap">
                        <div className="font-semibold">{a.segment}</div>
                        <div className="text-[10px] text-[#5F6B7A]">
                          CSM: {a.csm_name || "—"} · AE: {a.owner_name || "—"}
                        </div>
                      </td>

                      <td className="px-2.5 py-2.5">
                        <div className="flex flex-wrap gap-1">
                          {details.map((d) => (
                            <span
                              key={d.pillar}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${
                                selectedMeta?.kind === "neg"
                                  ? "bg-[#FDECEC] text-[#C93B3B]"
                                  : selectedMeta?.kind === "pos"
                                  ? "bg-[#E8F5F0] text-[#1F8A65]"
                                  : "bg-[#EEF2F6] text-[#3B526B]"
                              }`}
                            >
                              <span>{d.pillar}</span>
                              <span className="font-mono">{fmtCompact(d.arr, isDeltaBucket)}</span>
                            </span>
                          ))}
                        </div>
                      </td>

                      <td className="px-2.5 py-2.5 text-right tabular-nums whitespace-nowrap text-[11px] text-[#5F6B7A]">
                        {fmtCompact(a.account_prior_arr)} →{" "}
                        <span className="text-[#14191F] font-semibold">{fmtCompact(a.account_ending_arr)}</span>
                      </td>

                      <td className="px-2.5 py-2.5 text-right tabular-nums whitespace-nowrap text-[11px]">
                        {a.account_grr_pct !== null ? `${Number(a.account_grr_pct).toFixed(1)}%` : "—"} /{" "}
                        <span className="font-bold">
                          {a.account_nrr_pct !== null ? `${Number(a.account_nrr_pct).toFixed(1)}%` : "—"}
                        </span>
                      </td>

                      <td
                        className={`px-3 py-2.5 text-right tabular-nums whitespace-nowrap font-extrabold ${
                          !isDeltaBucket
                            ? "text-[#14191F]"
                            : a.bucket_arr > 0
                            ? "text-[#1F8A65]"
                            : "text-[#C93B3B]"
                        }`}
                      >
                        {fmtMoney(a.bucket_arr, isDeltaBucket)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
        {filteredAccounts.length > 200 && (
          <div className="px-4 py-2 bg-[#FAF8F5] border-t border-[#E6E0D6] text-[11px] text-[#5F6B7A]">
            Showing top 200 accounts by ARR impact (export CSV above for all {filteredAccounts.length.toLocaleString()} accounts).
          </div>
        )}
      </div>

      {/* Pillar Rollup Matrix (click any pillar row to filter the waterfall!) */}
      {bridge && (
        <div className="bg-white rounded-xl border border-[#E6E0D6] p-4 shadow-xs overflow-x-auto">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-extrabold">
              Product Pillar Summary Matrix (Click any pillar row to filter waterfall)
            </h3>
            {pillar && (
              <button
                onClick={() => setPillar("")}
                className="text-xs font-bold text-[#E85D2A] hover:underline cursor-pointer"
              >
                Clear Pillar Filter ({pillar})
              </button>
            )}
          </div>
          <table className="w-full text-xs">
            <thead className="bg-[#FAF8F5] text-[10px] uppercase text-[#5F6B7A] border-b border-[#E6E0D6]">
              <tr>
                <th className="text-left px-2.5 py-2">Pillar / Grain</th>
                <th className="text-right px-2 py-2">Prior ARR</th>
                <th className="text-right px-2 py-2">Logo Churn</th>
                <th className="text-right px-2 py-2">Prod Churn</th>
                <th className="text-right px-2 py-2">Downsell</th>
                <th className="text-right px-2 py-2">GRR</th>
                <th className="text-right px-2 py-2">Cross-sell</th>
                <th className="text-right px-2 py-2">Upsell</th>
                <th className="text-right px-2 py-2">NRR</th>
                <th className="text-right px-2 py-2">New Logos</th>
                <th className="text-right px-2 py-2">Ending ARR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0ECE4]">
              {bridge.rows.map((r: any) => {
                const isPillarRow = r.grain === "Pillar";
                const isActivePillar = isPillarRow && pillar === r.grouping_label;
                return (
                  <tr
                    key={r.grouping_label}
                    onClick={() => {
                      if (isPillarRow) setPillar(isActivePillar ? "" : r.grouping_label);
                    }}
                    className={
                      !isPillarRow
                        ? "bg-[#F5F2EC] font-bold border-t-2 border-[#14191F]"
                        : isActivePillar
                        ? "bg-[#FEF5E7] cursor-pointer"
                        : "hover:bg-[#FAF8F5] cursor-pointer"
                    }
                  >
                    <td className="px-2.5 py-2 font-bold whitespace-nowrap">{r.grouping_label}</td>
                    <td className="px-2 py-2 text-right tabular-nums whitespace-nowrap">{fmtMoney(r.prior_arr)}</td>
                    <td className="px-2 py-2 text-right tabular-nums text-[#C93B3B] whitespace-nowrap">{fmtMoney(r.logo_churn, true)}</td>
                    <td className="px-2 py-2 text-right tabular-nums text-[#C93B3B] whitespace-nowrap">{fmtMoney(r.product_churn, true)}</td>
                    <td className="px-2 py-2 text-right tabular-nums text-[#C93B3B] whitespace-nowrap">{fmtMoney(r.downsell, true)}</td>
                    <td className="px-2 py-2 text-right tabular-nums font-bold whitespace-nowrap">{Number(r.grr_pct).toFixed(2)}%</td>
                    <td className="px-2 py-2 text-right tabular-nums text-[#1F8A65] whitespace-nowrap">{fmtMoney(r.cross_sell, true)}</td>
                    <td className="px-2 py-2 text-right tabular-nums text-[#1F8A65] whitespace-nowrap">{fmtMoney(r.upsell, true)}</td>
                    <td className="px-2 py-2 text-right tabular-nums font-bold whitespace-nowrap">{Number(r.nrr_pct).toFixed(2)}%</td>
                    <td className="px-2 py-2 text-right tabular-nums text-[#1F8A65] whitespace-nowrap">{fmtMoney(r.new_logos, true)}</td>
                    <td className="px-2 py-2 text-right tabular-nums font-bold whitespace-nowrap">{fmtMoney(r.ending_arr)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
