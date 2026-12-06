import { useEffect, useState } from "react";
import { AlertCircle, ArrowRight, Download, MousePointerClick, Search, Sparkles } from "lucide-react";
import { apiGet, fmtCompact, fmtMoney } from "../api/client";
import type { Route } from "./TopNav";

interface BucketRow {
  bucket: string;
  label: string;
  arr: number;
  opp_count: number;
}

interface BridgeResp {
  buckets: BucketRow[];
  tie_out_diff: number;
  summary: {
    beginning_arr: number;
    ending_arr: number;
    net_change_arr: number;
    gross_inflows_arr: number;
    closed_won_arr: number;
    closed_lost_arr: number;
    slipped_out_arr: number;
    resolved_win_rate_pct: number;
    slippage_rate_pct: number;
  };
}

interface DealsResp {
  bucket: string;
  deal_count: number;
  total_bucket_arr: number;
  deals: any[];
}

const STALE_NEXT_STEPS = new Set(["TBD", "Follow up next week", "Check in", "Waiting on prospect", "Sent email"]);

function downloadCsv(rows: Record<string, any>[], filename: string) {
  if (!rows.length) return;
  const cols = Object.keys(rows[0]);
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

export function PipelineBridgePanel({ onNavigate }: { onNavigate?: (r: Route) => void }) {
  const [pStart, setPStart] = useState("2026-10-01");
  const [pEnd, setPEnd] = useState("2026-12-31");
  const [fromDate, setFromDate] = useState("2026-10-01");
  const [toDate, setToDate] = useState("2026-12-05");
  const [segment, setSegment] = useState("");
  const [oppType, setOppType] = useState("");

  const [bridge, setBridge] = useState<BridgeResp | null>(null);
  const [selectedBucket, setSelectedBucket] = useState<string>("07_pushed_out_to_future");
  const [hoveredBucket, setHoveredBucket] = useState<string | null>(null);
  const [dealsData, setDealsData] = useState<DealsResp | null>(null);
  const [loadingDeals, setLoadingDeals] = useState(false);
  const [dealSearch, setDealSearch] = useState("");

  useEffect(() => {
    const qs = new URLSearchParams({
      p_start: pStart,
      p_end: pEnd,
      from_date: fromDate,
      to_date: toDate,
      segment,
      opportunity_type: oppType,
    });
    apiGet<BridgeResp>(`/api/eda/pipeline-bridge?${qs}`).then((res) => {
      setBridge(res);
      // If currently selected bucket has 0 deals in new filter, auto-select a populated action bar
      const cur = res.buckets.find((b) => b.bucket === selectedBucket);
      if (!cur || cur.opp_count === 0) {
        const fallback =
          res.buckets.find((b) => b.bucket === "07_pushed_out_to_future" && b.opp_count > 0) ||
          res.buckets.find((b) => b.bucket === "09_closed_won" && b.opp_count > 0) ||
          res.buckets.find((b) => b.opp_count > 0) ||
          res.buckets[0];
        if (fallback) setSelectedBucket(fallback.bucket);
      }
    });
  }, [pStart, pEnd, fromDate, toDate, segment, oppType]);

  useEffect(() => {
    if (!selectedBucket) return;
    setLoadingDeals(true);
    const qs = new URLSearchParams({
      bucket: selectedBucket,
      p_start: pStart,
      p_end: pEnd,
      from_date: fromDate,
      to_date: toDate,
      segment,
      opportunity_type: oppType,
    });
    apiGet<DealsResp>(`/api/eda/pipeline-bridge/deals?${qs}`)
      .then(setDealsData)
      .finally(() => setLoadingDeals(false));
  }, [selectedBucket, pStart, pEnd, fromDate, toDate, segment, oppType]);

  function applyWindowPreset(id: string) {
    if (id === "q4_26") {
      setPStart("2026-10-01");
      setPEnd("2026-12-31");
      setFromDate("2026-10-01");
      setToDate("2026-12-05");
    } else if (id === "nov_burn") {
      setPStart("2026-10-01");
      setPEnd("2026-12-31");
      setFromDate("2026-10-31");
      setToDate("2026-11-30");
    } else if (id === "q3_26") {
      setPStart("2026-07-01");
      setPEnd("2026-09-30");
      setFromDate("2026-07-01");
      setToDate("2026-09-30");
    } else if (id === "h1_27") {
      setPStart("2027-01-01");
      setPEnd("2027-06-30");
      setFromDate("2026-09-01");
      setToDate("2026-12-05");
    }
  }

  // Compute floating waterfall coordinates for the interactive SVG
  const bars = (() => {
    if (!bridge) return [];
    let running = 0;
    return bridge.buckets.map((b) => {
      const val = Number(b.arr);
      let kind: "base" | "total" | "pos" | "neg" | "won" = "pos";
      let lo = 0;
      let hi = 0;
      if (b.bucket === "01_beginning_open_pipeline") {
        kind = "base";
        lo = 0;
        hi = Math.max(0, val);
        running = val;
      } else if (b.bucket === "11_ending_open_pipeline") {
        kind = "total";
        lo = 0;
        hi = Math.max(0, val);
        running = val;
      } else {
        if (b.bucket === "09_closed_won") kind = "won";
        else kind = val >= 0 ? "pos" : "neg";
        lo = Math.min(running, running + val);
        hi = Math.max(running, running + val);
        running += val;
      }
      return { ...b, val, kind, lo, hi, runAfter: running };
    });
  })();

  const yMax = Math.max(1, ...bars.map((b) => b.hi)) * 1.18;
  const W = 1080;
  const H = 310;
  const padL = 66;
  const padR = 20;
  const padT = 34;
  const padB = 64;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const slotW = plotW / Math.max(1, bars.length);
  const barW = Math.min(62, slotW * 0.64);
  const yPx = (v: number) => padT + plotH * (1 - Math.max(0, v) / yMax);

  const colorFor = (kind: string) => {
    if (kind === "base") return "#3B526B";
    if (kind === "total") return "#14191F";
    if (kind === "won") return "#E85D2A";
    if (kind === "pos") return "#1F8A65";
    return "#C93B3B";
  };

  const selectedMeta = bridge?.buckets.find((b) => b.bucket === selectedBucket);
  const filteredDeals = (dealsData?.deals ?? []).filter((d) => {
    if (!dealSearch.trim()) return true;
    const q = dealSearch.toLowerCase();
    return (
      String(d.opportunity_name || "").toLowerCase().includes(q) ||
      String(d.account_name || "").toLowerCase().includes(q) ||
      String(d.owner_name || "").toLowerCase().includes(q) ||
      String(d.closed_lost_reason || "").toLowerCase().includes(q) ||
      String(d.next_step || "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      {/* Quick Presets */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-[#5F6B7A] flex items-center gap-1 mr-1">
          <Sparkles className="w-3.5 h-3.5 text-[#E85D2A]" /> Window Presets:
        </span>
        {[
          { id: "q4_26", label: "Q4 2026 QTD (Oct 1 → Dec 5)" },
          { id: "nov_burn", label: "Nov 2026 In-Quarter Burn" },
          { id: "q3_26", label: "Q3 2026 Full Quarter" },
          { id: "h1_27", label: "1H 2027 Pipe Build (Sep 1 → Dec 5)" },
        ].map((p) => (
          <button
            key={p.id}
            onClick={() => applyWindowPreset(p.id)}
            className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-white border border-[#E6E0D6] hover:border-[#E85D2A] hover:text-[#E85D2A] cursor-pointer"
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Controls Bar */}
      <div className="bg-white rounded-xl border border-[#E6E0D6] p-3.5 flex flex-wrap items-end gap-3 shadow-xs">
        <div>
          <label className="block text-[10px] font-bold uppercase text-[#5F6B7A] mb-1">Target Close Start</label>
          <input type="date" value={pStart} onChange={(e) => setPStart(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-[#E6E0D6] text-xs font-mono" />
        </div>
        <div>
          <label className="block text-[10px] font-bold uppercase text-[#5F6B7A] mb-1">Target Close End</label>
          <input type="date" value={pEnd} onChange={(e) => setPEnd(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-[#E6E0D6] text-xs font-mono" />
        </div>
        <div>
          <label className="block text-[10px] font-bold uppercase text-[#5F6B7A] mb-1">Obs From Date</label>
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-[#E6E0D6] text-xs font-mono" />
        </div>
        <div>
          <label className="block text-[10px] font-bold uppercase text-[#5F6B7A] mb-1">Obs To Date</label>
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-[#E6E0D6] text-xs font-mono" />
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
          <label className="block text-[10px] font-bold uppercase text-[#5F6B7A] mb-1">Opp Type</label>
          <select value={oppType} onChange={(e) => setOppType(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-[#E6E0D6] text-xs bg-white font-semibold">
            <option value="">All Types</option>
            <option value="New Business">New Business</option>
            <option value="Expansion">Expansion</option>
            <option value="Renewal">Renewal</option>
          </select>
        </div>

        {bridge && (
          <div className="ml-auto flex items-center gap-2">
            <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#E8F5F0] text-[#1F8A65] font-mono">
              ✓ Tie-Out: ${Number(bridge.tie_out_diff).toFixed(2)}
            </span>
            <button
              onClick={() => downloadCsv(bridge.buckets, `pipeline-bridge-${fromDate}-to-${toDate}.csv`)}
              className="px-3 py-1.5 rounded-lg bg-[#14191F] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Bridge CSV
            </button>
          </div>
        )}
      </div>

      {/* Hero Summary KPIs */}
      {bridge && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <div className="bg-white rounded-xl border border-[#E6E0D6] border-t-[3px] border-t-[#3B526B] p-3">
            <div className="text-[10px] font-bold uppercase text-[#5F6B7A]">Beg → End Open</div>
            <div className="text-base font-extrabold tabular-nums mt-0.5">
              {fmtCompact(bridge.summary.beginning_arr)} → {fmtCompact(bridge.summary.ending_arr)}
            </div>
            <div className="text-[11px] text-[#5F6B7A] tabular-nums">
              Net: {fmtCompact(bridge.summary.net_change_arr, true)}
            </div>
          </div>
          <div className="bg-white rounded-xl border border-[#E6E0D6] border-t-[3px] border-t-[#1F8A65] p-3">
            <div className="text-[10px] font-bold uppercase text-[#5F6B7A]">Gross Inflows</div>
            <div className="text-lg font-extrabold tabular-nums text-[#1F8A65] mt-0.5">
              +{fmtCompact(bridge.summary.gross_inflows_arr)}
            </div>
            <div className="text-[11px] text-[#5F6B7A]">Created + Pull/Push In + Up</div>
          </div>
          <div className="bg-white rounded-xl border border-[#E6E0D6] border-t-[3px] border-t-[#E85D2A] p-3">
            <div className="text-[10px] font-bold uppercase text-[#5F6B7A]">Closed Won</div>
            <div className="text-lg font-extrabold tabular-nums text-[#E85D2A] mt-0.5">
              {fmtCompact(bridge.summary.closed_won_arr)}
            </div>
            <div className="text-[11px] text-[#5F6B7A]">
              Resolved Win Rate: <strong>{bridge.summary.resolved_win_rate_pct}%</strong>
            </div>
          </div>
          <div className="bg-white rounded-xl border border-[#E6E0D6] border-t-[3px] border-t-[#C93B3B] p-3">
            <div className="text-[10px] font-bold uppercase text-[#5F6B7A]">Closed Lost</div>
            <div className="text-lg font-extrabold tabular-nums text-[#C93B3B] mt-0.5">
              -{fmtCompact(bridge.summary.closed_lost_arr)}
            </div>
            <div className="text-[11px] text-[#5F6B7A]">Click bar to inspect reasons</div>
          </div>
          <div className="bg-[#FDECEC] rounded-xl border border-[#F3C6C6] border-t-[3px] border-t-[#C93B3B] p-3">
            <div className="text-[10px] font-bold uppercase text-[#C93B3B]">Slipped Out of Period</div>
            <div className="text-lg font-extrabold tabular-nums text-[#C93B3B] mt-0.5">
              -{fmtCompact(bridge.summary.slipped_out_arr)}
            </div>
            <div className="text-[11px] text-[#5F6B7A]">
              <strong>{bridge.summary.slippage_rate_pct}%</strong> of beginning open pipe
            </div>
          </div>
        </div>
      )}

      {/* Interactive Floating SVG Waterfall */}
      {bridge && (
        <div className="bg-white rounded-xl border border-[#E6E0D6] p-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#E85D2A]">
                Interactive Pipeline Movement Waterfall
              </div>
              <h2 className="text-sm font-extrabold">
                Open Pipeline Bridge for [{pStart} .. {pEnd}] · Observed {fromDate} → {toDate}
                {segment ? ` · ${segment}` : ""}
                {oppType ? ` · ${oppType}` : ""}
              </h2>
            </div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#5F6B7A] bg-[#FAF8F5] px-3 py-1 rounded-full border border-[#E6E0D6]">
              <MousePointerClick className="w-3.5 h-3.5 text-[#E85D2A]" />
              Click any bar to inspect the exact deals inside it
            </div>
          </div>

          <div className="overflow-x-auto">
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[760px] h-auto select-none">
              {/* Gridlines */}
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

              {/* Bars + Connectors */}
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
                const isDelta = b.kind !== "base" && b.kind !== "total";

                return (
                  <g
                    key={b.bucket}
                    onClick={() => setSelectedBucket(b.bucket)}
                    onMouseEnter={() => setHoveredBucket(b.bucket)}
                    onMouseLeave={() => setHoveredBucket(null)}
                    className="cursor-pointer"
                  >
                    {/* Invisible full-column hit target so even small $0-$1M bars are effortless to click */}
                    <rect
                      x={padL + idx * slotW + 2}
                      y={padT - 10}
                      width={slotW - 4}
                      height={plotH + padB + 4}
                      rx={8}
                      fill={isSelected ? "#FAF8F5" : isHovered ? "#FAF8F5" : "transparent"}
                      stroke={isSelected ? "#E85D2A" : "transparent"}
                      strokeWidth={isSelected ? 1.5 : 0}
                    />

                    {/* Dashed running-level connector */}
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

                    {/* Waterfall Bar */}
                    <rect
                      x={bx}
                      y={yTop}
                      width={barW}
                      height={rectH}
                      rx={5}
                      fill={fill}
                      opacity={selectedBucket && !isSelected && !isHovered ? 0.72 : 1}
                    />

                    {/* Value Label */}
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

                    {/* X-Axis Bucket Label */}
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

                    {/* Deal Count Pill */}
                    <text
                      x={cx}
                      y={padT + plotH + 34}
                      textAnchor="middle"
                      fontSize="9.5"
                      fontWeight={600}
                      fill="#5F6B7A"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {b.opp_count} opps
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      )}

      {/* Actionable Deal Drill-Down Table for the Clicked Bar */}
      <div className="bg-white rounded-xl border border-[#E6E0D6] border-t-4 border-t-[#E85D2A] shadow-xs overflow-hidden">
        <div className="p-4 border-b border-[#E6E0D6] bg-[#FAF8F5] flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-widest text-[#E85D2A]">
                Deal-Level Drill-Down
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#14191F] text-white font-mono">
                {selectedMeta?.label ?? selectedBucket}
              </span>
            </div>
            <h3 className="text-base font-extrabold mt-0.5">
              {loadingDeals
                ? "Loading opportunities..."
                : `${dealsData?.deal_count.toLocaleString() ?? 0} Opportunities · Bar Total: ${fmtMoney(
                    dealsData?.total_bucket_arr ?? 0,
                    selectedBucket !== "01_beginning_open_pipeline" && selectedBucket !== "11_ending_open_pipeline"
                  )}`}
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#5F6B7A] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={dealSearch}
                onChange={(e) => setDealSearch(e.target.value)}
                placeholder="Filter deals by account, rep, reason..."
                className="pl-8 pr-3 py-1.5 rounded-lg border border-[#E6E0D6] bg-white text-xs w-60 focus:outline-none focus:border-[#E85D2A]"
              />
            </div>
            <button
              disabled={!filteredDeals.length}
              onClick={() => downloadCsv(filteredDeals, `pipeline-bridge-${selectedBucket}-deals.csv`)}
              className="px-3 py-1.5 rounded-lg bg-[#E85D2A] text-white text-xs font-bold flex items-center gap-1.5 hover:bg-[#d45020] disabled:opacity-40 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Export {filteredDeals.length} Deals CSV
            </button>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[520px]">
          {!loadingDeals && filteredDeals.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#5F6B7A]">
              No opportunities contributed to <strong>{selectedMeta?.label}</strong> in this window / filter. Click another bar above.
            </div>
          ) : (
            <table className="w-full text-xs">
              <thead className="bg-[#FAF8F5] text-[10px] uppercase text-[#5F6B7A] border-b border-[#E6E0D6] sticky top-0 z-10">
                <tr>
                  <th className="text-left px-3 py-2.5">Opportunity / Account</th>
                  <th className="text-left px-2.5 py-2.5">Owner · Seg</th>
                  <th className="text-left px-2.5 py-2.5">Stage Movement</th>
                  <th className="text-left px-2.5 py-2.5">Close Date Movement</th>
                  <th className="text-right px-2.5 py-2.5">ARR (From → To)</th>
                  <th className="text-right px-2.5 py-2.5">Bar Impact</th>
                  <th className="text-left px-3 py-2.5">Push · Next Step / Lost Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0ECE4]">
                {filteredDeals.map((d) => {
                  const badNext = !d.is_closed && (!d.next_step || STALE_NEXT_STEPS.has(d.next_step));
                  const isDelta =
                    selectedBucket !== "01_beginning_open_pipeline" &&
                    selectedBucket !== "11_ending_open_pipeline";
                  const stageFrom = d.stage_from ? String(d.stage_from).replace(/^\d-/, "") : "New";
                  const stageTo = d.stage_to ? String(d.stage_to).replace(/^\d-/, "") : "—";
                  const cdFrom = d.close_date_from ? String(d.close_date_from).slice(0, 10) : "—";
                  const cdTo = d.close_date_to ? String(d.close_date_to).slice(0, 10) : "—";

                  return (
                    <tr key={d.opportunity_id} className="hover:bg-[#FAF8F5]">
                      <td className="px-3 py-2.5 max-w-[240px]">
                        <button
                          onClick={() => onNavigate?.({ page: "opportunity_detail", id: d.opportunity_id })}
                          className="font-bold text-[#14191F] hover:text-[#E85D2A] text-left block truncate max-w-[230px] cursor-pointer"
                          title={d.opportunity_name}
                        >
                          {d.opportunity_name}
                        </button>
                        <div className="text-[11px] text-[#5F6B7A] flex items-center gap-1">
                          <button
                            onClick={() => onNavigate?.({ page: "account_detail", id: d.account_id })}
                            className="hover:underline truncate max-w-[150px] cursor-pointer"
                          >
                            {d.account_name}
                          </button>
                          <span>· {d.location_count} loc</span>
                        </div>
                      </td>

                      <td className="px-2.5 py-2.5 whitespace-nowrap">
                        <div className="font-semibold">{d.owner_name}</div>
                        <div className="text-[10px] text-[#5F6B7A]">
                          {d.segment} · {d.opportunity_type}
                        </div>
                      </td>

                      <td className="px-2.5 py-2.5 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1 text-[11px]">
                          <span className="text-[#5F6B7A]">{stageFrom}</span>
                          <ArrowRight className="w-3 h-3 text-[#E85D2A]" />
                          <span
                            className={`font-bold ${
                              stageTo === "Closed Won"
                                ? "text-[#1F8A65]"
                                : stageTo === "Closed Lost"
                                ? "text-[#C93B3B]"
                                : "text-[#14191F]"
                            }`}
                          >
                            {stageTo}
                          </span>
                        </div>
                      </td>

                      <td className="px-2.5 py-2.5 whitespace-nowrap tabular-nums">
                        <div className="text-[11px]">
                          {cdFrom} → <span className="font-bold">{cdTo}</span>
                        </div>
                        {d.days_moved !== null && d.days_moved !== 0 && (
                          <span
                            className={`inline-block mt-0.5 px-1.5 py-0.2 rounded text-[10px] font-bold ${
                              d.days_moved > 0
                                ? "bg-[#FDECEC] text-[#C93B3B]"
                                : "bg-[#E8F5F0] text-[#1F8A65]"
                            }`}
                          >
                            {d.days_moved > 0 ? `+${d.days_moved}d pushed` : `${d.days_moved}d pulled`}
                          </span>
                        )}
                      </td>

                      <td className="px-2.5 py-2.5 text-right tabular-nums whitespace-nowrap text-[11px] text-[#5F6B7A]">
                        {fmtCompact(d.arr_from)} → <span className="text-[#14191F] font-semibold">{fmtCompact(d.arr_to)}</span>
                      </td>

                      <td
                        className={`px-2.5 py-2.5 text-right tabular-nums whitespace-nowrap font-extrabold ${
                          !isDelta
                            ? "text-[#14191F]"
                            : selectedBucket === "09_closed_won"
                            ? "text-[#E85D2A]"
                            : d.bucket_arr > 0
                            ? "text-[#1F8A65]"
                            : "text-[#C93B3B]"
                        }`}
                      >
                        {fmtMoney(d.bucket_arr, isDelta)}
                      </td>

                      <td className="px-3 py-2.5 max-w-[260px]">
                        <div className="flex flex-wrap items-center gap-1 mb-0.5">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold font-mono ${
                              d.push_count >= 3
                                ? "bg-[#FDECEC] text-[#C93B3B]"
                                : "bg-[#EEF2F6] text-[#3B526B]"
                            }`}
                          >
                            Push {d.push_count}x
                          </span>
                          {!d.is_closed && !d.primary_quote_id && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#FEF5E7] text-[#D98A1C]">
                              No Primary Quote
                            </span>
                          )}
                        </div>
                        {d.is_closed && !d.is_won ? (
                          <div className="text-[11px] text-[#C93B3B] font-semibold truncate" title={d.closed_lost_reason || "Missing reason"}>
                            Lost: {d.closed_lost_reason || "(Missing Lost Reason)"}
                          </div>
                        ) : d.is_won ? (
                          <div className="text-[11px] text-[#1F8A65] font-semibold">
                            Closed Won · {d.lead_source || "Direct"}
                          </div>
                        ) : badNext ? (
                          <div className="text-[11px] text-[#D98A1C] font-semibold flex items-center gap-1">
                            <AlertCircle className="w-3 h-3 shrink-0" />
                            {d.next_step ? `Stale: "${d.next_step}"` : "Missing Next Step"}
                          </div>
                        ) : (
                          <div className="text-[11px] text-[#5F6B7A] truncate" title={d.next_step}>
                            {d.next_step}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
