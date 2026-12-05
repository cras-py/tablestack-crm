import { useEffect, useState } from "react";
import { BarChart3, Download, Layers, SlidersHorizontal } from "lucide-react";
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { apiGet, apiPost, fmtCompact, fmtMoney } from "../api/client";

type EdaTab = "builder" | "pipeline_bridge" | "retention_bridge";

interface SchemaSource {
  label: string;
  row_count: number;
  dimensions: string[];
  metrics: string[];
}

export function ReportsEdaPage() {
  const [tab, setTab] = useState<EdaTab>("builder");
  const [schema, setSchema] = useState<Record<string, SchemaSource>>({});

  // Visual Report Builder state
  const [source, setSource] = useState("opportunities");
  const [groupBy, setGroupBy] = useState("close_quarter");
  const [agg, setAgg] = useState("sum");
  const [metric, setMetric] = useState("total_arr");
  const [filterCol, setFilterCol] = useState("is_won");
  const [filterVal, setFilterVal] = useState("true");
  const [distinctVals, setDistinctVals] = useState<string[]>([]);
  const [highlightPeak, setHighlightPeak] = useState(true);
  const [report, setReport] = useState<any | null>(null);

  // Pipeline Bridge state
  const [pStart, setPStart] = useState("2026-10-01");
  const [pEnd, setPEnd] = useState("2026-12-31");
  const [fromDate, setFromDate] = useState("2026-10-01");
  const [toDate, setToDate] = useState("2026-12-05");
  const [pipeBridge, setPipeBridge] = useState<any | null>(null);

  // Retention Bridge state
  const [retStart, setRetStart] = useState("2025-11-30");
  const [retEnd, setRetEnd] = useState("2026-11-30");
  const [retBridge, setRetBridge] = useState<any | null>(null);

  useEffect(() => {
    apiGet<{ sources: Record<string, SchemaSource> }>("/api/eda/schema").then((res) => setSchema(res.sources));
  }, []);

  useEffect(() => {
    if (!schema[source]) return;
    if (!schema[source].dimensions.includes(groupBy)) setGroupBy(schema[source].dimensions[0]);
    if (!schema[source].metrics.includes(metric)) setMetric(schema[source].metrics[0] ?? "");
    if (!schema[source].dimensions.includes(filterCol)) {
      setFilterCol("");
      setFilterVal("");
    }
  }, [source, schema]);

  useEffect(() => {
    if (!filterCol || !schema[source]?.dimensions.includes(filterCol)) {
      setDistinctVals([]);
      return;
    }
    apiGet<{ values: string[] }>(`/api/eda/distinct?source=${source}&column=${filterCol}`).then((r) =>
      setDistinctVals(r.values)
    );
  }, [source, filterCol, schema]);

  const runBuilder = () => {
    if (!schema[source]) return;
    const body = {
      source,
      group_by: groupBy,
      agg,
      metric: agg === "count" ? null : metric,
      filters: filterCol && filterVal ? [{ column: filterCol, value: filterVal }] : [],
      limit: 20,
    };
    apiPost("/api/eda/report", body).then(setReport);
  };

  useEffect(() => {
    if (tab === "builder" && schema[source]) runBuilder();
  }, [tab, schema, source, groupBy, agg, metric, filterCol, filterVal]);

  useEffect(() => {
    if (tab === "pipeline_bridge") {
      apiGet(
        `/api/eda/pipeline-bridge?p_start=${pStart}&p_end=${pEnd}&from_date=${fromDate}&to_date=${toDate}`
      ).then(setPipeBridge);
    }
  }, [tab, pStart, pEnd, fromDate, toDate]);

  useEffect(() => {
    if (tab === "retention_bridge") {
      apiGet(`/api/eda/retention-bridge?start_date=${retStart}&end_date=${retEnd}`).then(setRetBridge);
    }
  }, [tab, retStart, retEnd]);

  async function downloadCsv() {
    const body = {
      source,
      group_by: groupBy,
      agg,
      metric: agg === "count" ? null : metric,
      filters: filterCol && filterVal ? [{ column: filterCol, value: filterVal }] : [],
      limit: 100,
    };
    const res = await fetch("/api/eda/export-csv", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tablestack-${source}-by-${groupBy}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const maxVal = report?.series?.length
    ? Math.max(...report.series.map((d: any) => Number(d.value || 0)))
    : 0;
  const isCurrencyMetric =
    agg !== "count" && (metric.includes("arr") || metric.includes("tcv") || metric.includes("price") || metric.includes("gmv") || metric.includes("mrr"));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-[#E85D2A] text-white flex items-center justify-center">
            <BarChart3 className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[10px] font-bold uppercase tracking-widest text-[#5F6B7A]">
              No-Code Self-Serve Exploration
            </div>
            <h1 className="text-xl font-extrabold leading-tight">Reports &amp; EDA Studio</h1>
          </div>
        </div>

        <div className="inline-flex rounded-lg border border-[#E6E0D6] bg-white p-0.5">
          {[
            { id: "builder", label: "Visual Report Builder", icon: SlidersHorizontal },
            { id: "pipeline_bridge", label: "Pipeline Bridge Inspector", icon: Layers },
            { id: "retention_bridge", label: "LTM Retention (Acct × Pillar)", icon: BarChart3 },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id as EdaTab)}
                className={`px-3 py-1.5 rounded-md text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  tab === t.id ? "bg-[#14191F] text-white" : "text-[#5F6B7A] hover:text-[#14191F]"
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: SELF-SERVE VISUAL REPORT BUILDER */}
      {tab === "builder" && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-[#E6E0D6] p-4 grid grid-cols-2 md:grid-cols-6 gap-3 items-end">
            <div className="col-span-2 md:col-span-2">
              <label className="block text-[10px] font-bold uppercase text-[#5F6B7A] mb-1">Dataset / Object</label>
              <select
                value={source}
                onChange={(e) => setSource(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[#E6E0D6] text-xs bg-white font-semibold"
              >
                {Object.entries(schema).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label} ({v.row_count.toLocaleString()})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-[#5F6B7A] mb-1">Group By</label>
              <select
                value={groupBy}
                onChange={(e) => setGroupBy(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[#E6E0D6] text-xs bg-white"
              >
                {(schema[source]?.dimensions ?? []).map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-[#5F6B7A] mb-1">Aggregation</label>
              <select
                value={agg}
                onChange={(e) => setAgg(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[#E6E0D6] text-xs bg-white"
              >
                <option value="sum">SUM</option>
                <option value="count">COUNT</option>
                <option value="avg">AVG</option>
                <option value="max">MAX</option>
                <option value="min">MIN</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-[#5F6B7A] mb-1">Metric</label>
              <select
                value={metric}
                disabled={agg === "count"}
                onChange={(e) => setMetric(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[#E6E0D6] text-xs bg-white disabled:opacity-50"
              >
                {(schema[source]?.metrics ?? []).map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
            <div>
              <button
                onClick={downloadCsv}
                className="w-full px-3 py-1.5 rounded-lg bg-[#14191F] text-white text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-[#27323f] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Export CSV
              </button>
            </div>

            {/* Optional Filter Row */}
            <div className="col-span-2 md:col-span-2">
              <label className="block text-[10px] font-bold uppercase text-[#5F6B7A] mb-1">Filter Field (Optional)</label>
              <select
                value={filterCol}
                onChange={(e) => {
                  setFilterCol(e.target.value);
                  setFilterVal("");
                }}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[#E6E0D6] text-xs bg-white"
              >
                <option value="">No Filter</option>
                {(schema[source]?.dimensions ?? []).map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
            <div className="col-span-2 md:col-span-2">
              <label className="block text-[10px] font-bold uppercase text-[#5F6B7A] mb-1">Filter Value</label>
              <select
                value={filterVal}
                disabled={!filterCol}
                onChange={(e) => setFilterVal(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[#E6E0D6] text-xs bg-white disabled:opacity-50"
              >
                <option value="">All Values</option>
                {distinctVals.map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
            </div>
            <div className="col-span-2 flex items-center gap-2 pb-1">
              <label className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={highlightPeak}
                  onChange={(e) => setHighlightPeak(e.target.checked)}
                  className="accent-[#1F8A65]"
                />
                Highlight peak bar green (others grey)
              </label>
            </div>
          </div>

          {report && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-7 bg-white rounded-xl border border-[#E6E0D6] p-4 shadow-xs">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#E85D2A]">Live Chart</div>
                    <h2 className="text-sm font-extrabold">
                      {agg.toUpperCase()}({agg === "count" ? "records" : metric}) by {groupBy}
                    </h2>
                  </div>
                  <span className="text-xs text-[#5F6B7A] tabular-nums">
                    {report.total_matching_rows.toLocaleString()} matching rows
                  </span>
                </div>
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={report.series}>
                      <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#14191F" }} />
                      <YAxis
                        tick={{ fontSize: 10, fill: "#5F6B7A" }}
                        tickFormatter={(v) => (isCurrencyMetric ? fmtCompact(v) : Number(v).toLocaleString())}
                        width={62}
                      />
                      <Tooltip formatter={(v: number) => (isCurrencyMetric ? fmtMoney(v) : Number(v).toLocaleString())} />
                      <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                        {report.series.map((entry: any, i: number) => {
                          const isPeak = highlightPeak && Number(entry.value) === maxVal;
                          return (
                            <Cell
                              key={i}
                              fill={highlightPeak ? (isPeak ? "#1F8A65" : "#BFC7D1") : "#E85D2A"}
                            />
                          );
                        })}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="lg:col-span-5 bg-white rounded-xl border border-[#E6E0D6] p-4 shadow-xs">
                <h2 className="text-sm font-extrabold mb-2">Grouped Summary Table</h2>
                <div className="overflow-y-auto max-h-72">
                  <table className="w-full text-xs">
                    <thead className="bg-[#FAF8F5] text-[10px] uppercase text-[#5F6B7A] border-b border-[#E6E0D6] sticky top-0">
                      <tr>
                        <th className="text-left px-2.5 py-2">{groupBy}</th>
                        <th className="text-right px-2.5 py-2">Rows</th>
                        <th className="text-right px-2.5 py-2">{agg === "count" ? "Count" : metric}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0ECE4]">
                      {report.series.map((r: any) => (
                        <tr key={r.label}>
                          <td className="px-2.5 py-1.5 font-semibold">{r.label}</td>
                          <td className="px-2.5 py-1.5 text-right tabular-nums text-[#5F6B7A]">
                            {Number(r.record_count).toLocaleString()}
                          </td>
                          <td className="px-2.5 py-1.5 text-right tabular-nums font-bold">
                            {isCurrencyMetric ? fmtMoney(r.value) : Number(r.value).toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: INTERACTIVE PIPELINE BRIDGE INSPECTOR */}
      {tab === "pipeline_bridge" && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-[#E6E0D6] p-4 flex flex-wrap items-end gap-3">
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
            {pipeBridge && (
              <span className="ml-auto px-3 py-1 rounded-full text-xs font-bold bg-[#E8F5F0] text-[#1F8A65] font-mono">
                ✓ Tie-Out Diff: ${Number(pipeBridge.tie_out_diff).toFixed(2)}
              </span>
            )}
          </div>

          {pipeBridge && (
            <div className="bg-white rounded-xl border border-[#E6E0D6] p-4 shadow-xs">
              <h2 className="text-sm font-extrabold mb-3">
                Why Did Open Pipeline for [{pStart} .. {pEnd}] Change Between {fromDate} and {toDate}?
              </h2>
              <table className="w-full text-xs">
                <thead className="bg-[#FAF8F5] text-[10px] uppercase text-[#5F6B7A] border-b border-[#E6E0D6]">
                  <tr>
                    <th className="text-left px-3 py-2">Bridge Movement Bucket</th>
                    <th className="text-right px-3 py-2">ARR Movement</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0ECE4]">
                  {pipeBridge.buckets.map((b: any) => {
                    const isTot = b.bucket.startsWith("01_") || b.bucket.startsWith("11_");
                    return (
                      <tr key={b.bucket} className={isTot ? "bg-[#F5F2EC] font-extrabold" : ""}>
                        <td className="px-3 py-2 font-mono">{b.bucket}</td>
                        <td
                          className={`px-3 py-2 text-right tabular-nums font-bold ${
                            isTot ? "text-[#14191F]" : b.arr > 0 ? "text-[#1F8A65]" : b.arr < 0 ? "text-[#C93B3B]" : "text-[#5F6B7A]"
                          }`}
                        >
                          {fmtMoney(b.arr, !isTot)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: INTERACTIVE LTM ACCOUNT x PILLAR RETENTION BRIDGE */}
      {tab === "retention_bridge" && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-[#E6E0D6] p-4 flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-[10px] font-bold uppercase text-[#5F6B7A] mb-1">Prior Snapshot Date</label>
              <input type="date" value={retStart} onChange={(e) => setRetStart(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-[#E6E0D6] text-xs font-mono" />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-[#5F6B7A] mb-1">Ending Snapshot Date</label>
              <input type="date" value={retEnd} onChange={(e) => setRetEnd(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-[#E6E0D6] text-xs font-mono" />
            </div>
          </div>

          {retBridge && (
            <div className="bg-white rounded-xl border border-[#E6E0D6] p-4 shadow-xs overflow-x-auto">
              <h2 className="text-sm font-extrabold mb-3">
                ARR &amp; Retention Bridge — Account × Product Pillar Grain ({retStart} → {retEnd})
              </h2>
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
                  {retBridge.rows.map((r: any) => {
                    const isTot = r.grain !== "Pillar";
                    return (
                      <tr key={r.grouping_label} className={isTot ? "bg-[#F5F2EC] font-bold border-t-2 border-[#14191F]" : ""}>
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
      )}
    </div>
  );
}
