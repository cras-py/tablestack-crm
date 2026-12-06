import { useEffect, useState } from "react";
import {
  AreaChart as AreaIcon,
  BarChart2,
  BarChart3,
  BarChartHorizontal,
  Download,
  Filter,
  Layers,
  LineChart as LineIcon,
  PieChart as PieIcon,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Table2,
  Trash2,
  X,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { apiGet, apiPost, fmtCompact, fmtMoney } from "../api/client";
import { PipelineBridgePanel } from "../components/PipelineBridgePanel";
import { RetentionBridgePanel } from "../components/RetentionBridgePanel";
import type { Route } from "../components/TopNav";

type EdaTab = "builder" | "pipeline_bridge" | "retention_bridge";
type VisualType = "bar" | "hbar" | "stacked_bar" | "line" | "area" | "donut" | "table";
type Dtype = "string" | "number" | "boolean" | "date";

interface ColumnMeta {
  name: string;
  dtype: Dtype;
  raw_type: string;
}

interface SchemaSource {
  label: string;
  row_count: number;
  columns: ColumnMeta[];
  dimensions: string[];
  metrics: string[];
  default_group: string;
  default_metric: string | null;
}

interface FilterItem {
  id: string;
  column: string;
  operator: string;
  value: string;
  value_to: string;
}

const MAX_FILTERS = 8;

const OPS_BY_DTYPE: Record<Dtype, { value: string; label: string; inputs: 0 | 1 | 2 }[]> = {
  string: [
    { value: "contains", label: "contains", inputs: 1 },
    { value: "equals", label: "equals", inputs: 1 },
    { value: "not_equals", label: "does not equal", inputs: 1 },
    { value: "not_contains", label: "does not contain", inputs: 1 },
    { value: "starts_with", label: "starts with", inputs: 1 },
    { value: "in_list", label: "in list (comma-sep)", inputs: 1 },
    { value: "is_null", label: "is blank", inputs: 0 },
    { value: "is_not_null", label: "is not blank", inputs: 0 },
  ],
  number: [
    { value: "gte", label: ">= (at least)", inputs: 1 },
    { value: "gt", label: "> (greater than)", inputs: 1 },
    { value: "lte", label: "<= (at most)", inputs: 1 },
    { value: "lt", label: "< (less than)", inputs: 1 },
    { value: "equals", label: "= (equals)", inputs: 1 },
    { value: "not_equals", label: "!= (not equal)", inputs: 1 },
    { value: "between", label: "between", inputs: 2 },
    { value: "is_null", label: "is blank", inputs: 0 },
    { value: "is_not_null", label: "is not blank", inputs: 0 },
  ],
  boolean: [
    { value: "is_true", label: "is True", inputs: 0 },
    { value: "is_false", label: "is False", inputs: 0 },
    { value: "is_null", label: "is blank", inputs: 0 },
    { value: "is_not_null", label: "is not blank", inputs: 0 },
  ],
  date: [
    { value: "between", label: "between", inputs: 2 },
    { value: "after", label: "on or after (>=)", inputs: 1 },
    { value: "before", label: "on or before (<=)", inputs: 1 },
    { value: "equals", label: "equals", inputs: 1 },
    { value: "is_null", label: "is blank", inputs: 0 },
    { value: "is_not_null", label: "is not blank", inputs: 0 },
  ],
};

const BRAND_SERIES_COLORS = [
  "#E85D2A", // Ember Orange
  "#3B526B", // Steel Slate
  "#1F8A65", // Sage Basil
  "#D98A1C", // Saffron Amber
  "#C93B3B", // Cayenne Red
  "#14191F", // Cast Iron
  "#F29B74", // Terracotta
  "#7B8A9B", // Cool Pewter
];

const VISUAL_TYPES: { id: VisualType; label: string; icon: typeof BarChart2 }[] = [
  { id: "bar", label: "Bar", icon: BarChart2 },
  { id: "hbar", label: "H-Bar", icon: BarChartHorizontal },
  { id: "stacked_bar", label: "Stacked", icon: Layers },
  { id: "line", label: "Line", icon: LineIcon },
  { id: "area", label: "Area", icon: AreaIcon },
  { id: "donut", label: "Donut", icon: PieIcon },
  { id: "table", label: "Table", icon: Table2 },
];

const DTYPE_BADGE: Record<Dtype, { label: string; cls: string }> = {
  string: { label: "ABC", cls: "bg-[#EEF2F6] text-[#3B526B]" },
  number: { label: "123", cls: "bg-[#E8F5F0] text-[#1F8A65]" },
  boolean: { label: "T/F", cls: "bg-[#FEF5E7] text-[#D98A1C]" },
  date: { label: "DATE", cls: "bg-[#FDECEC] text-[#C93B3B]" },
};

function newFilterId(): string {
  return Math.random().toString(36).slice(2, 9);
}

export function ReportsEdaPage({ onNavigate }: { onNavigate?: (r: Route) => void }) {
  const [tab, setTab] = useState<EdaTab>("builder");
  const [schema, setSchema] = useState<Record<string, SchemaSource>>({});

  // Visual Report Builder state
  const [source, setSource] = useState("opportunities");
  const [visualType, setVisualType] = useState<VisualType>("bar");
  const [groupBy, setGroupBy] = useState("close_quarter");
  const [stackBy, setStackBy] = useState("segment");
  const [agg, setAgg] = useState("sum");
  const [metric, setMetric] = useState("total_arr");
  const [limit, setLimit] = useState(25);
  const [sortDir, setSortDir] = useState<"desc" | "asc">("desc");
  const [highlightPeak, setHighlightPeak] = useState(true);
  const [filterLogic, setFilterLogic] = useState<"AND" | "OR">("AND");
  const [filters, setFilters] = useState<FilterItem[]>([
    { id: "f1", column: "is_won", operator: "is_true", value: "", value_to: "" },
    { id: "f2", column: "opportunity_type", operator: "in_list", value: "New Business, Expansion", value_to: "" },
    { id: "f3", column: "close_date", operator: "between", value: "2025-07-01", value_to: "2026-09-30" },
  ]);
  const [distinctCache, setDistinctCache] = useState<Record<string, string[]>>({});
  const [report, setReport] = useState<any | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showRawPreview, setShowRawPreview] = useState(false);

  useEffect(() => {
    apiGet<{ sources: Record<string, SchemaSource> }>("/api/eda/schema").then((res) => setSchema(res.sources));
  }, []);

  const srcMeta = schema[source];
  const colMetaMap: Record<string, ColumnMeta> = {};
  (srcMeta?.columns ?? []).forEach((c) => {
    colMetaMap[c.name] = c;
  });

  // Load distinct suggestions for string filter columns
  useEffect(() => {
    if (!srcMeta) return;
    filters.forEach((f) => {
      const meta = colMetaMap[f.column];
      if (!meta || meta.dtype !== "string") return;
      const cacheKey = `${source}:${f.column}`;
      if (distinctCache[cacheKey]) return;
      apiGet<{ values: string[] }>(`/api/eda/distinct?source=${source}&column=${f.column}`)
        .then((res) => setDistinctCache((prev) => ({ ...prev, [cacheKey]: res.values })))
        .catch(() => {});
    });
  }, [source, filters, srcMeta]);

  function handleSourceChange(newSource: string) {
    setSource(newSource);
    const meta = schema[newSource];
    if (!meta) return;
    setGroupBy(meta.default_group || meta.dimensions[0] || meta.columns[0].name);
    if (meta.default_metric) {
      setAgg("sum");
      setMetric(meta.default_metric);
    } else {
      setAgg("count");
      setMetric("");
    }
    const nextStack = meta.dimensions.find((d) => d !== meta.default_group) ?? "";
    setStackBy(nextStack);
    setFilters([]);
  }

  function addFilter() {
    if (!srcMeta || filters.length >= MAX_FILTERS) return;
    const firstCol = srcMeta.columns[0];
    const defaultOp = OPS_BY_DTYPE[firstCol.dtype][0].value;
    setFilters((prev) => [
      ...prev,
      { id: newFilterId(), column: firstCol.name, operator: defaultOp, value: "", value_to: "" },
    ]);
  }

  function updateFilter(id: string, patch: Partial<FilterItem>) {
    setFilters((prev) =>
      prev.map((f) => {
        if (f.id !== id) return f;
        const next = { ...f, ...patch };
        if (patch.column && patch.column !== f.column) {
          const dtype = colMetaMap[patch.column]?.dtype ?? "string";
          next.operator = OPS_BY_DTYPE[dtype][0].value;
          next.value = "";
          next.value_to = "";
        }
        return next;
      })
    );
  }

  function removeFilter(id: string) {
    setFilters((prev) => prev.filter((f) => f.id !== id));
  }

  function applyPreset(presetId: string) {
    if (presetId === "5q_bookings") {
      setSource("opportunities");
      setVisualType("bar");
      setGroupBy("close_quarter");
      setAgg("sum");
      setMetric("total_arr");
      setHighlightPeak(true);
      setFilterLogic("AND");
      setFilters([
        { id: newFilterId(), column: "is_won", operator: "is_true", value: "", value_to: "" },
        { id: newFilterId(), column: "opportunity_type", operator: "in_list", value: "New Business, Expansion", value_to: "" },
        { id: newFilterId(), column: "close_date", operator: "between", value: "2025-07-01", value_to: "2026-09-30" },
      ]);
    } else if (presetId === "stacked_seg") {
      setSource("opportunities");
      setVisualType("stacked_bar");
      setGroupBy("close_quarter");
      setStackBy("segment");
      setAgg("sum");
      setMetric("total_arr");
      setFilterLogic("AND");
      setFilters([
        { id: newFilterId(), column: "is_won", operator: "is_true", value: "", value_to: "" },
        { id: newFilterId(), column: "opportunity_type", operator: "not_equals", value: "Renewal", value_to: "" },
        { id: newFilterId(), column: "close_date", operator: "after", value: "2025-01-01", value_to: "" },
      ]);
    } else if (presetId === "whitespace") {
      setSource("vw_account_whitespace");
      setVisualType("hbar");
      setGroupBy("product_pillar");
      setAgg("sum");
      setMetric("estimated_arr_potential");
      setHighlightPeak(true);
      setFilterLogic("AND");
      setFilters([
        { id: newFilterId(), column: "whitespace_status", operator: "equals", value: "Whitespace", value_to: "" },
        { id: newFilterId(), column: "segment", operator: "in_list", value: "Enterprise, Mid-Market", value_to: "" },
      ]);
    } else if (presetId === "lost_reasons") {
      setSource("opportunities");
      setVisualType("donut");
      setGroupBy("closed_lost_reason");
      setAgg("count");
      setMetric("");
      setFilterLogic("AND");
      setFilters([
        { id: newFilterId(), column: "is_closed", operator: "is_true", value: "", value_to: "" },
        { id: newFilterId(), column: "is_won", operator: "is_false", value: "", value_to: "" },
        { id: newFilterId(), column: "opportunity_type", operator: "equals", value: "New Business", value_to: "" },
        { id: newFilterId(), column: "closed_lost_reason", operator: "is_not_null", value: "", value_to: "" },
      ]);
    } else if (presetId === "hygiene_zombies") {
      setSource("vw_crm_hygiene_audit");
      setVisualType("hbar");
      setGroupBy("owner_name");
      setAgg("sum");
      setMetric("total_arr");
      setHighlightPeak(false);
      setFilterLogic("AND");
      setFilters([
        { id: newFilterId(), column: "flag_excessive_pushes", operator: "is_true", value: "", value_to: "" },
        { id: newFilterId(), column: "total_arr", operator: "gte", value: "50000", value_to: "" },
      ]);
    }
  }

  function buildPayload(exportMode: "grouped" | "raw" = "grouped") {
    const validFilters = filters
      .filter((f) => f.column && colMetaMap[f.column])
      .map((f) => ({
        column: f.column,
        operator: f.operator,
        value: f.value,
        value_to: f.value_to,
      }));
    return {
      source,
      group_by: groupBy,
      stack_by: visualType === "stacked_bar" && stackBy ? stackBy : null,
      agg,
      metric: agg === "count" ? null : metric,
      filters: validFilters,
      filter_logic: filterLogic,
      limit,
      sort_dir: sortDir,
      export_mode: exportMode,
    };
  }

  useEffect(() => {
    if (tab !== "builder" || !srcMeta || !colMetaMap[groupBy]) return;
    if (agg !== "count" && (!metric || colMetaMap[metric]?.dtype !== "number")) return;

    const timer = setTimeout(() => {
      setErrorMsg(null);
      apiPost("/api/eda/report", buildPayload("grouped"))
        .then(setReport)
        .catch((err) => setErrorMsg(String(err.message || err)));
    }, 180);
    return () => clearTimeout(timer);
  }, [tab, schema, source, visualType, groupBy, stackBy, agg, metric, filters, filterLogic, limit, sortDir]);

  async function exportReportCsv(mode: "grouped" | "raw") {
    const res = await fetch("/api/eda/export-csv", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(buildPayload(mode)),
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download =
      mode === "raw"
        ? `tablestack-${source}-filtered-records.csv`
        : `tablestack-${source}-by-${groupBy}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const maxVal = report?.series?.length
    ? Math.max(...report.series.map((d: any) => Number(d.value || 0)))
    : 0;
  const isCurrencyMetric =
    agg !== "count" &&
    /arr|tcv|price|gmv|mrr|amount|potential|revenue|quota/i.test(metric || "");

  const fmtMetric = (v: number) => (isCurrencyMetric ? fmtMoney(v) : Number(v).toLocaleString("en-US"));
  const fmtAxis = (v: number) => (isCurrencyMetric ? fmtCompact(v) : Number(v).toLocaleString("en-US"));

  const sampleCols = report?.sample_rows?.[0] ? Object.keys(report.sample_rows[0]).slice(0, 11) : [];

  return (
    <div className="space-y-4">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-[#E85D2A] text-white flex items-center justify-center">
            <BarChart3 className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[10px] font-bold uppercase tracking-widest text-[#5F6B7A]">
              Self-Serve BI &amp; Exploration
            </div>
            <h1 className="text-xl font-extrabold leading-tight">Reports &amp; EDA Studio</h1>
          </div>
        </div>

        <div className="inline-flex rounded-lg border border-[#E6E0D6] bg-white p-0.5">
          {[
            { id: "builder", label: "Visual Report Builder", icon: SlidersHorizontal },
            { id: "pipeline_bridge", label: "Pipeline Bridge", icon: Layers },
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

      {/* TAB 1: ENHANCED VISUAL REPORT BUILDER */}
      {tab === "builder" && (
        <div className="space-y-4">
          {/* Quick-Start Presets */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#5F6B7A] flex items-center gap-1 mr-1">
              <Sparkles className="w-3.5 h-3.5 text-[#E85D2A]" /> Quick Presets:
            </span>
            {[
              { id: "5q_bookings", label: "5Q Won Bookings (Peak Green)" },
              { id: "stacked_seg", label: "Quarterly Bookings × Segment (Stacked)" },
              { id: "whitespace", label: "Enterprise/MM Whitespace by Pillar" },
              { id: "lost_reasons", label: "New Biz Closed-Lost Reasons (Donut)" },
              { id: "hygiene_zombies", label: "Zombie Deals ($50K+) by Rep" },
            ].map((p) => (
              <button
                key={p.id}
                onClick={() => applyPreset(p.id)}
                className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-white border border-[#E6E0D6] hover:border-[#E85D2A] hover:text-[#E85D2A] transition-colors cursor-pointer"
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Main Report Controls Card */}
          <div className="bg-white rounded-xl border border-[#E6E0D6] p-4 shadow-xs space-y-4">
            {/* Row 1: Dataset, Group By, Stack By, Aggregation, Metric, Limit */}
            <div className="grid grid-cols-2 md:grid-cols-12 gap-3 items-end">
              <div className="col-span-2 md:col-span-3">
                <label className="block text-[10px] font-bold uppercase text-[#5F6B7A] mb-1">Dataset / Object</label>
                <select
                  value={source}
                  onChange={(e) => handleSourceChange(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[#E6E0D6] text-xs bg-white font-semibold"
                >
                  {Object.entries(schema).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label} ({v.row_count.toLocaleString()})
                    </option>
                  ))}
                </select>
              </div>

              <div className="col-span-1 md:col-span-2">
                <label className="block text-[10px] font-bold uppercase text-[#5F6B7A] mb-1">Group By (X-Axis)</label>
                <select
                  value={groupBy}
                  onChange={(e) => setGroupBy(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[#E6E0D6] text-xs bg-white"
                >
                  {(srcMeta?.dimensions ?? []).map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              {visualType === "stacked_bar" && (
                <div className="col-span-1 md:col-span-2">
                  <label className="block text-[10px] font-bold uppercase text-[#E85D2A] mb-1">Stack By (Series)</label>
                  <select
                    value={stackBy}
                    onChange={(e) => setStackBy(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[#E85D2A] text-xs bg-white font-semibold"
                  >
                    {(srcMeta?.dimensions ?? [])
                      .filter((d) => d !== groupBy)
                      .map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                  </select>
                </div>
              )}

              <div className="col-span-1 md:col-span-1">
                <label className="block text-[10px] font-bold uppercase text-[#5F6B7A] mb-1">Agg</label>
                <select
                  value={agg}
                  onChange={(e) => setAgg(e.target.value)}
                  className="w-full px-2 py-1.5 rounded-lg border border-[#E6E0D6] text-xs bg-white"
                >
                  <option value="sum">SUM</option>
                  <option value="count">COUNT</option>
                  <option value="avg">AVG</option>
                  <option value="max">MAX</option>
                  <option value="min">MIN</option>
                </select>
              </div>

              <div className={`col-span-1 ${visualType === "stacked_bar" ? "md:col-span-2" : "md:col-span-3"}`}>
                <label className="block text-[10px] font-bold uppercase text-[#5F6B7A] mb-1">Numeric Metric</label>
                <select
                  value={metric}
                  disabled={agg === "count"}
                  onChange={(e) => setMetric(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[#E6E0D6] text-xs bg-white disabled:opacity-45"
                >
                  {(srcMeta?.metrics ?? []).map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div className="col-span-1 md:col-span-1">
                <label className="block text-[10px] font-bold uppercase text-[#5F6B7A] mb-1">Sort</label>
                <select
                  value={sortDir}
                  onChange={(e) => setSortDir(e.target.value as "desc" | "asc")}
                  className="w-full px-2 py-1.5 rounded-lg border border-[#E6E0D6] text-xs bg-white"
                >
                  <option value="desc">High→Low</option>
                  <option value="asc">Low→High</option>
                </select>
              </div>

              <div className="col-span-1 md:col-span-1">
                <label className="block text-[10px] font-bold uppercase text-[#5F6B7A] mb-1">Top N</label>
                <select
                  value={limit}
                  onChange={(e) => setLimit(Number(e.target.value))}
                  className="w-full px-2 py-1.5 rounded-lg border border-[#E6E0D6] text-xs bg-white"
                >
                  {[8, 12, 20, 25, 50].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Row 2: Visual Type Picker + Color Mode + Export Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#F0ECE4]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#5F6B7A]">Visual:</span>
                <div className="inline-flex flex-wrap rounded-lg border border-[#E6E0D6] bg-[#FAF8F5] p-0.5 gap-0.5">
                  {VISUAL_TYPES.map((vt) => {
                    const Icon = vt.icon;
                    return (
                      <button
                        key={vt.id}
                        onClick={() => setVisualType(vt.id)}
                        className={`px-2.5 py-1 rounded-md text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                          visualType === vt.id
                            ? "bg-[#E85D2A] text-white"
                            : "text-[#5F6B7A] hover:text-[#14191F]"
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" /> {vt.label}
                      </button>
                    );
                  })}
                </div>

                {(visualType === "bar" || visualType === "hbar") && (
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-[#14191F] ml-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={highlightPeak}
                      onChange={(e) => setHighlightPeak(e.target.checked)}
                      className="accent-[#1F8A65]"
                    />
                    Peak green / others grey
                  </label>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => exportReportCsv("grouped")}
                  className="px-3 py-1.5 rounded-lg bg-[#14191F] text-white text-xs font-bold flex items-center gap-1.5 hover:bg-[#27323f] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Export Summary CSV
                </button>
                <button
                  onClick={() => exportReportCsv("raw")}
                  className="px-3 py-1.5 rounded-lg bg-white border border-[#14191F] text-[#14191F] text-xs font-bold flex items-center gap-1.5 hover:bg-[#FAF8F5] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Export Filtered Rows CSV
                </button>
              </div>
            </div>

            {/* Row 3: Dtype-Aware Multi-Filter Builder (Up to 8 Filters!) */}
            <div className="pt-3 border-t border-[#F0ECE4] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Filter className="w-3.5 h-3.5 text-[#E85D2A]" />
                  <span className="text-xs font-extrabold">
                    Filters ({filters.length} / {MAX_FILTERS})
                  </span>
                  {filters.length > 1 && (
                    <div className="inline-flex rounded-md border border-[#E6E0D6] bg-[#FAF8F5] p-0.5 text-[10px] font-bold">
                      <button
                        onClick={() => setFilterLogic("AND")}
                        className={`px-2 py-0.5 rounded cursor-pointer ${
                          filterLogic === "AND" ? "bg-[#14191F] text-white" : "text-[#5F6B7A]"
                        }`}
                      >
                        Match ALL (AND)
                      </button>
                      <button
                        onClick={() => setFilterLogic("OR")}
                        className={`px-2 py-0.5 rounded cursor-pointer ${
                          filterLogic === "OR" ? "bg-[#14191F] text-white" : "text-[#5F6B7A]"
                        }`}
                      >
                        Match ANY (OR)
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {filters.length > 0 && (
                    <button
                      onClick={() => setFilters([])}
                      className="text-xs font-semibold text-[#C93B3B] hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" /> Clear All
                    </button>
                  )}
                  <button
                    onClick={addFilter}
                    disabled={filters.length >= MAX_FILTERS || !srcMeta}
                    className="px-2.5 py-1 rounded-lg bg-[#FAF8F5] border border-[#E6E0D6] hover:border-[#E85D2A] text-xs font-bold flex items-center gap-1 disabled:opacity-40 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#E85D2A]" /> Add Filter
                  </button>
                </div>
              </div>

              {filters.length === 0 ? (
                <div className="text-xs text-[#5F6B7A] bg-[#FAF8F5] rounded-lg px-3 py-2 border border-dashed border-[#E6E0D6]">
                  No active filters — querying all {(srcMeta?.row_count ?? 0).toLocaleString()} rows. Click{" "}
                  <strong>+ Add Filter</strong> to filter by strings (contains, equals, in list), numbers (&gt;, &lt;, between), booleans (True/False), or dates.
                </div>
              ) : (
                <div className="space-y-2">
                  {filters.map((f, idx) => {
                    const meta = colMetaMap[f.column] ?? srcMeta?.columns?.[0];
                    const dtype: Dtype = meta?.dtype ?? "string";
                    const ops = OPS_BY_DTYPE[dtype];
                    const activeOp = ops.find((o) => o.value === f.operator) ?? ops[0];
                    const badge = DTYPE_BADGE[dtype];
                    const datalistId = `dl-${source}-${f.column}-${f.id}`;
                    const suggestions = distinctCache[`${source}:${f.column}`] ?? [];

                    return (
                      <div
                        key={f.id}
                        className="flex flex-wrap items-center gap-2 bg-[#FAF8F5] border border-[#E6E0D6] rounded-lg p-2"
                      >
                        <span className="text-[10px] font-mono font-bold text-[#5F6B7A] w-9 text-center">
                          {idx === 0 ? "WHERE" : filterLogic}
                        </span>

                        <span className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-extrabold ${badge.cls}`}>
                          {badge.label}
                        </span>

                        <select
                          value={f.column}
                          onChange={(e) => updateFilter(f.id, { column: e.target.value })}
                          className="px-2 py-1 rounded-md border border-[#E6E0D6] bg-white text-xs font-semibold min-w-[165px]"
                        >
                          {(srcMeta?.columns ?? []).map((c) => (
                            <option key={c.name} value={c.name}>
                              {c.name} ({c.dtype})
                            </option>
                          ))}
                        </select>

                        <select
                          value={activeOp.value}
                          onChange={(e) => updateFilter(f.id, { operator: e.target.value })}
                          className="px-2 py-1 rounded-md border border-[#E6E0D6] bg-white text-xs min-w-[140px]"
                        >
                          {ops.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>

                        {activeOp.inputs >= 1 && dtype === "date" && (
                          <input
                            type="date"
                            value={f.value}
                            onChange={(e) => updateFilter(f.id, { value: e.target.value })}
                            className="px-2 py-1 rounded-md border border-[#E6E0D6] bg-white text-xs font-mono"
                          />
                        )}
                        {activeOp.inputs === 2 && dtype === "date" && (
                          <>
                            <span className="text-[11px] text-[#5F6B7A]">to</span>
                            <input
                              type="date"
                              value={f.value_to}
                              onChange={(e) => updateFilter(f.id, { value_to: e.target.value })}
                              className="px-2 py-1 rounded-md border border-[#E6E0D6] bg-white text-xs font-mono"
                            />
                          </>
                        )}

                        {activeOp.inputs >= 1 && dtype === "number" && (
                          <input
                            type="number"
                            step="any"
                            value={f.value}
                            placeholder="Enter value..."
                            onChange={(e) => updateFilter(f.id, { value: e.target.value })}
                            className="px-2 py-1 rounded-md border border-[#E6E0D6] bg-white text-xs font-mono w-32"
                          />
                        )}
                        {activeOp.inputs === 2 && dtype === "number" && (
                          <>
                            <span className="text-[11px] text-[#5F6B7A]">and</span>
                            <input
                              type="number"
                              step="any"
                              value={f.value_to}
                              placeholder="Upper bound..."
                              onChange={(e) => updateFilter(f.id, { value_to: e.target.value })}
                              className="px-2 py-1 rounded-md border border-[#E6E0D6] bg-white text-xs font-mono w-32"
                            />
                          </>
                        )}

                        {activeOp.inputs >= 1 && dtype === "string" && (
                          <>
                            <input
                              type="text"
                              list={activeOp.value === "in_list" ? undefined : datalistId}
                              value={f.value}
                              placeholder={
                                activeOp.value === "in_list"
                                  ? "e.g. Enterprise, Mid-Market"
                                  : activeOp.value === "contains"
                                  ? "Substring match..."
                                  : "Pick or type value..."
                              }
                              onChange={(e) => updateFilter(f.id, { value: e.target.value })}
                              className="flex-1 min-w-[180px] px-2.5 py-1 rounded-md border border-[#E6E0D6] bg-white text-xs"
                            />
                            {suggestions.length > 0 && activeOp.value !== "in_list" && (
                              <datalist id={datalistId}>
                                {suggestions.map((s) => (
                                  <option key={s} value={s} />
                                ))}
                              </datalist>
                            )}
                          </>
                        )}

                        <button
                          onClick={() => removeFilter(f.id)}
                          title="Remove filter"
                          className="ml-auto p-1 rounded hover:bg-[#FDECEC] text-[#5F6B7A] hover:text-[#C93B3B] cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-[#FDECEC] border border-[#F3C6C6] text-xs font-semibold text-[#C93B3B]">
              {errorMsg}
            </div>
          )}

          {/* Report Output Area */}
          {report && (
            <div className="space-y-4">
              {/* Summary Strip */}
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                {[
                  { lbl: "Matching Records", val: Number(report.total_matching_rows).toLocaleString() },
                  { lbl: "Groups Displayed", val: String(report.summary.groups) },
                  { lbl: `Sum (${agg === "count" ? "Rows" : metric})`, val: fmtMetric(report.summary.sum) },
                  { lbl: "Group Avg", val: fmtMetric(report.summary.avg) },
                  { lbl: "Peak Group", val: fmtMetric(report.summary.max) },
                ].map((s) => (
                  <div key={s.lbl} className="bg-white rounded-xl border border-[#E6E0D6] px-3.5 py-2.5">
                    <div className="text-[10px] font-bold uppercase text-[#5F6B7A]">{s.lbl}</div>
                    <div className="text-base font-extrabold tabular-nums mt-0.5">{s.val}</div>
                  </div>
                ))}
              </div>

              {/* Main Visual + Summary Table */}
              <div className={`grid grid-cols-1 ${visualType === "table" ? "" : "lg:grid-cols-12"} gap-4`}>
                {visualType !== "table" && (
                  <div className="lg:col-span-7 bg-white rounded-xl border border-[#E6E0D6] p-4 shadow-xs">
                    <div className="flex items-center justify-between mb-3">
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[#E85D2A]">
                          TableStack Visual · {visualType.replace("_", " ").toUpperCase()}
                        </div>
                        <h2 className="text-sm font-extrabold">
                          {agg.toUpperCase()}({agg === "count" ? "records" : metric}) by {groupBy}
                          {visualType === "stacked_bar" && stackBy ? ` × ${stackBy}` : ""}
                        </h2>
                      </div>
                    </div>

                    <div className="h-80">
                      <ResponsiveContainer width="100%" height="100%">
                        {visualType === "bar" ? (
                          <BarChart data={report.series}>
                            <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#14191F" }} />
                            <YAxis tick={{ fontSize: 10, fill: "#5F6B7A" }} tickFormatter={fmtAxis} width={66} />
                            <Tooltip formatter={(v: number) => fmtMetric(v)} />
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
                        ) : visualType === "hbar" ? (
                          <BarChart data={report.series} layout="vertical" margin={{ left: 20 }}>
                            <XAxis type="number" tick={{ fontSize: 10, fill: "#5F6B7A" }} tickFormatter={fmtAxis} />
                            <YAxis
                              type="category"
                              dataKey="label"
                              tick={{ fontSize: 10, fill: "#14191F" }}
                              width={140}
                            />
                            <Tooltip formatter={(v: number) => fmtMetric(v)} />
                            <Bar dataKey="value" radius={[0, 6, 6, 0]}>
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
                        ) : visualType === "stacked_bar" && report.stack_keys?.length > 0 ? (
                          <BarChart data={report.stacked_series}>
                            <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#14191F" }} />
                            <YAxis tick={{ fontSize: 10, fill: "#5F6B7A" }} tickFormatter={fmtAxis} width={66} />
                            <Tooltip formatter={(v: number) => fmtMetric(v)} />
                            <Legend wrapperStyle={{ fontSize: 11 }} />
                            {report.stack_keys.map((sk: string, idx: number) => (
                              <Bar
                                key={sk}
                                dataKey={sk}
                                stackId="a"
                                fill={BRAND_SERIES_COLORS[idx % BRAND_SERIES_COLORS.length]}
                              />
                            ))}
                          </BarChart>
                        ) : visualType === "line" ? (
                          <LineChart data={report.series}>
                            <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#14191F" }} />
                            <YAxis tick={{ fontSize: 10, fill: "#5F6B7A" }} tickFormatter={fmtAxis} width={66} />
                            <Tooltip formatter={(v: number) => fmtMetric(v)} />
                            <Line
                              type="monotone"
                              dataKey="value"
                              stroke="#E85D2A"
                              strokeWidth={2.5}
                              dot={{ r: 4, fill: "#E85D2A" }}
                            />
                          </LineChart>
                        ) : visualType === "area" ? (
                          <AreaChart data={report.series}>
                            <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#14191F" }} />
                            <YAxis tick={{ fontSize: 10, fill: "#5F6B7A" }} tickFormatter={fmtAxis} width={66} />
                            <Tooltip formatter={(v: number) => fmtMetric(v)} />
                            <Area
                              type="monotone"
                              dataKey="value"
                              stroke="#E85D2A"
                              fill="#E85D2A"
                              fillOpacity={0.16}
                              strokeWidth={2.5}
                            />
                          </AreaChart>
                        ) : (
                          <PieChart>
                            <Pie
                              data={report.series}
                              dataKey="value"
                              nameKey="label"
                              innerRadius={62}
                              outerRadius={112}
                              paddingAngle={2}
                            >
                              {report.series.map((_: any, idx: number) => (
                                <Cell key={idx} fill={BRAND_SERIES_COLORS[idx % BRAND_SERIES_COLORS.length]} />
                              ))}
                            </Pie>
                            <Tooltip formatter={(v: number) => fmtMetric(v)} />
                            <Legend wrapperStyle={{ fontSize: 11 }} />
                          </PieChart>
                        )}
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}

                {/* Grouped Summary Table */}
                <div className={`${visualType === "table" ? "" : "lg:col-span-5"} bg-white rounded-xl border border-[#E6E0D6] p-4 shadow-xs`}>
                  <h2 className="text-sm font-extrabold mb-2">Grouped Summary Table</h2>
                  <div className="overflow-auto max-h-80">
                    {visualType === "stacked_bar" && report.stack_keys?.length > 0 ? (
                      <table className="w-full text-xs">
                        <thead className="bg-[#FAF8F5] text-[10px] uppercase text-[#5F6B7A] border-b border-[#E6E0D6] sticky top-0">
                          <tr>
                            <th className="text-left px-2 py-2">{groupBy}</th>
                            {report.stack_keys.map((sk: string) => (
                              <th key={sk} className="text-right px-2 py-2 whitespace-nowrap">{sk}</th>
                            ))}
                            <th className="text-right px-2 py-2">Total</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F0ECE4]">
                          {report.stacked_series.map((r: any) => (
                            <tr key={r.label}>
                              <td className="px-2 py-1.5 font-semibold whitespace-nowrap">{r.label}</td>
                              {report.stack_keys.map((sk: string) => (
                                <td key={sk} className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">
                                  {fmtMetric(r[sk])}
                                </td>
                              ))}
                              <td className="px-2 py-1.5 text-right tabular-nums font-bold whitespace-nowrap">
                                {fmtMetric(r._total)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : (
                      <table className="w-full text-xs">
                        <thead className="bg-[#FAF8F5] text-[10px] uppercase text-[#5F6B7A] border-b border-[#E6E0D6] sticky top-0">
                          <tr>
                            <th className="text-left px-2.5 py-2">{groupBy}</th>
                            <th className="text-right px-2.5 py-2">Rows</th>
                            <th className="text-right px-2.5 py-2">{agg === "count" ? "Count" : metric}</th>
                            <th className="text-right px-2.5 py-2">Share</th>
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
                                {fmtMetric(r.value)}
                              </td>
                              <td className="px-2.5 py-1.5 text-right tabular-nums text-[#5F6B7A]">
                                {report.summary.sum > 0
                                  ? `${((Number(r.value) / report.summary.sum) * 100).toFixed(1)}%`
                                  : "—"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>
              </div>

              {/* Underlying Filtered Records Preview */}
              <div className="bg-white rounded-xl border border-[#E6E0D6] p-4 shadow-xs">
                <div className="flex items-center justify-between">
                  <button
                    onClick={() => setShowRawPreview((v) => !v)}
                    className="text-xs font-extrabold flex items-center gap-2 cursor-pointer hover:text-[#E85D2A]"
                  >
                    <Table2 className="w-4 h-4 text-[#E85D2A]" />
                    {showRawPreview ? "Hide" : "Inspect"} Underlying Filtered Records (showing{" "}
                    {report.sample_rows.length} of {Number(report.total_matching_rows).toLocaleString()})
                  </button>
                  <button
                    onClick={() => exportReportCsv("raw")}
                    className="text-xs font-bold text-[#E85D2A] hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> Download All {Math.min(50000, report.total_matching_rows).toLocaleString()} Rows CSV
                  </button>
                </div>

                {showRawPreview && report.sample_rows.length > 0 && (
                  <div className="mt-3 overflow-x-auto max-h-72">
                    <table className="w-full text-xs">
                      <thead className="bg-[#FAF8F5] text-[10px] uppercase text-[#5F6B7A] border-b border-[#E6E0D6] sticky top-0">
                        <tr>
                          {sampleCols.map((c) => (
                            <th key={c} className="text-left px-2.5 py-2 whitespace-nowrap">
                              {c}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F0ECE4]">
                        {report.sample_rows.map((row: any, idx: number) => (
                          <tr key={idx} className="hover:bg-[#FAF8F5]">
                            {sampleCols.map((c) => {
                              const val = row[c];
                              if (c === "account_id" && onNavigate && val) {
                                return (
                                  <td key={c} className="px-2.5 py-1.5 font-mono whitespace-nowrap">
                                    <button
                                      onClick={() => onNavigate({ page: "account_detail", id: String(val) })}
                                      className="text-[#E85D2A] hover:underline cursor-pointer"
                                    >
                                      {String(val)}
                                    </button>
                                  </td>
                                );
                              }
                              if (c === "opportunity_id" && onNavigate && val) {
                                return (
                                  <td key={c} className="px-2.5 py-1.5 font-mono whitespace-nowrap">
                                    <button
                                      onClick={() => onNavigate({ page: "opportunity_detail", id: String(val) })}
                                      className="text-[#E85D2A] hover:underline cursor-pointer"
                                    >
                                      {String(val)}
                                    </button>
                                  </td>
                                );
                              }
                              return (
                                <td key={c} className="px-2.5 py-1.5 whitespace-nowrap max-w-[220px] truncate">
                                  {val === null || val === undefined ? "—" : String(val)}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: INTERACTIVE PIPELINE BRIDGE WATERFALL & DEAL DRILL-DOWN */}
      {tab === "pipeline_bridge" && <PipelineBridgePanel onNavigate={onNavigate} />}

      {/* TAB 3: INTERACTIVE LTM ACCOUNT x PILLAR RETENTION WATERFALL & DRILL-DOWN */}
      {tab === "retention_bridge" && <RetentionBridgePanel onNavigate={onNavigate} />}
    </div>
  );
}
