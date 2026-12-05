import { useEffect, useState } from "react";
import { ArrowLeft, Briefcase, Clock, Save } from "lucide-react";
import { apiGet, apiPatch, fmtMoney } from "../api/client";
import { HygieneBadges } from "../components/HygieneBadges";
import { StagePath } from "../components/StagePath";
import type { Route } from "../components/TopNav";

export function OpportunityDetailPage({
  opportunityId,
  onNavigate,
}: {
  opportunityId: string;
  onNavigate: (r: Route) => void;
}) {
  const [data, setData] = useState<any | null>(null);
  const [closeDate, setCloseDate] = useState("");
  const [nextStep, setNextStep] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState("");

  const load = () => {
    apiGet<any>(`/api/opportunities/${opportunityId}`).then((res) => {
      setData(res);
      setCloseDate(String(res.opportunity.close_date).slice(0, 10));
      setNextStep(res.opportunity.next_step ?? "");
    });
  };

  useEffect(() => {
    load();
  }, [opportunityId]);

  async function savePatch(patch: { stage_name?: string; close_date?: string; next_step?: string }) {
    setSaving(true);
    try {
      const updated = await apiPatch<any>(`/api/opportunities/${opportunityId}`, patch);
      setData(updated);
      setCloseDate(String(updated.opportunity.close_date).slice(0, 10));
      setNextStep(updated.opportunity.next_step ?? "");
      setSavedMsg("Saved to working DuckDB & OLI History");
      setTimeout(() => setSavedMsg(""), 2600);
    } finally {
      setSaving(false);
    }
  }

  if (!data) return <div className="p-10 text-center text-sm text-[#5F6B7A]">Loading Opportunity Record...</div>;
  const o = data.opportunity;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <button
          onClick={() => onNavigate({ page: "opportunities" })}
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#5F6B7A] hover:text-[#E85D2A] cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Opportunities
        </button>
        {savedMsg && (
          <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#E8F5F0] text-[#1F8A65]">{savedMsg}</span>
        )}
      </div>

      {/* Highlights Header */}
      <div className="bg-white rounded-xl border border-[#E6E0D6] border-t-4 border-t-[#E85D2A] p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#14191F] text-[#E85D2A] flex items-center justify-center shrink-0">
              <Briefcase className="w-6 h-6" />
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-widest text-[#5F6B7A]">
                Opportunity · <span className="font-mono">{o.opportunity_id}</span>
              </div>
              <h1 className="text-2xl font-extrabold tracking-tight">{o.opportunity_name}</h1>
              <div className="text-xs text-[#5F6B7A] mt-0.5 flex flex-wrap items-center gap-2">
                <button
                  onClick={() => onNavigate({ page: "account_detail", id: o.account_id })}
                  className="text-[#E85D2A] font-bold hover:underline cursor-pointer"
                >
                  {o.account_name}
                </button>
                · <span>{o.segment}</span> · <span>{o.opportunity_type}</span> ·{" "}
                <span>Owner: {o.owner_name}</span>
                {!o.owner_is_active && (
                  <span className="px-1.5 py-0.5 rounded bg-[#FDECEC] text-[#C93B3B] text-[10px] font-bold">
                    Inactive Owner
                  </span>
                )}
              </div>
            </div>
          </div>
          {data.hygiene && <HygieneBadges flags={data.hygiene} />}
        </div>

        <div className="grid grid-cols-2 md:grid-cols-6 gap-4 mt-4 pt-4 border-t border-[#E6E0D6] text-xs">
          <div>
            <div className="text-[10px] uppercase text-[#5F6B7A] font-bold">Total ARR</div>
            <div className="text-lg font-extrabold tabular-nums text-[#1F8A65]">{fmtMoney(o.total_arr)}</div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-[#5F6B7A] font-bold">New / Exp / Ren</div>
            <div className="font-bold tabular-nums mt-1 text-[11px]">
              {fmtMoney(o.new_arr)} / {fmtMoney(o.expansion_arr)} / {fmtMoney(o.renewal_arr)}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-[#5F6B7A] font-bold">Amount (TCV)</div>
            <div className="text-lg font-extrabold tabular-nums">{fmtMoney(o.amount_tcv)}</div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-[#5F6B7A] font-bold">Forecast / Prob</div>
            <div className="font-bold mt-1">
              {o.forecast_category} ({o.probability}%)
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-[#5F6B7A] font-bold">Push Count</div>
            <div className={`text-lg font-extrabold tabular-nums ${o.push_count >= 3 ? "text-[#C93B3B]" : ""}`}>
              {o.push_count}x
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-[#5F6B7A] font-bold">Lead Source</div>
            <div className="font-bold mt-1">{o.lead_source || "(Missing)"}</div>
          </div>
        </div>
      </div>

      {/* Interactive Stage Path */}
      <StagePath
        currentStage={o.stage_name}
        saving={saving}
        onSelectStage={(stage) => savePatch({ stage_name: stage })}
      />

      {/* Inline Rep Edit Panel */}
      <div className="bg-white rounded-xl border border-[#E6E0D6] p-4 shadow-xs">
        <div className="text-[11px] font-bold uppercase tracking-wider text-[#5F6B7A] mb-3">
          Quick Rep Update (Live Write to Working DuckDB)
        </div>
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-3">
            <label className="block text-[10px] font-bold uppercase text-[#5F6B7A] mb-1">Close Date</label>
            <input
              type="date"
              value={closeDate}
              onChange={(e) => setCloseDate(e.target.value)}
              className="w-full px-3 py-1.5 rounded-lg border border-[#E6E0D6] text-xs font-mono"
            />
          </div>
          <div className="md:col-span-7">
            <label className="block text-[10px] font-bold uppercase text-[#5F6B7A] mb-1">Next Step</label>
            <input
              type="text"
              value={nextStep}
              onChange={(e) => setNextStep(e.target.value)}
              placeholder="Enter concrete next step and date..."
              className="w-full px-3 py-1.5 rounded-lg border border-[#E6E0D6] text-xs"
            />
          </div>
          <div className="md:col-span-2">
            <button
              disabled={saving}
              onClick={() => savePatch({ close_date: closeDate, next_step: nextStep })}
              className="w-full px-3 py-1.5 rounded-lg bg-[#E85D2A] text-white text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-[#d45020] cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" /> {saving ? "Saving..." : "Save Deal"}
            </button>
          </div>
        </div>
      </div>

      {/* Line Items + Quotes */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-[#E6E0D6] p-4 shadow-xs">
          <h2 className="text-sm font-extrabold mb-2">Opportunity Line Items ({data.line_items.length})</h2>
          {data.line_items.length === 0 ? (
            <div className="text-xs text-[#C93B3B] bg-[#FDECEC] p-3 rounded-lg">
              Hygiene Warning: This opportunity has 0 line items attached.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="text-[10px] uppercase text-[#5F6B7A] border-b border-[#E6E0D6]">
                  <tr>
                    <th className="text-left py-2">Product</th>
                    <th className="text-right py-2">Qty</th>
                    <th className="text-right py-2">Disc</th>
                    <th className="text-right py-2">ARR</th>
                    <th className="text-right py-2">One-Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0ECE4]">
                  {data.line_items.map((l: any) => (
                    <tr key={l.opportunity_line_item_id}>
                      <td className="py-2 pr-2">
                        <div className="font-bold">{l.product_name}</div>
                        <div className="text-[10px] text-[#5F6B7A]">{l.product_pillar} · {l.product_code}</div>
                      </td>
                      <td className="py-2 text-right tabular-nums">{l.quantity}</td>
                      <td className="py-2 text-right tabular-nums">{(l.discount_pct * 100).toFixed(1)}%</td>
                      <td className="py-2 text-right tabular-nums font-bold">{fmtMoney(l.total_arr)}</td>
                      <td className="py-2 text-right tabular-nums text-[#5F6B7A]">
                        {l.one_time_amount > 0 ? fmtMoney(l.one_time_amount) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="bg-white rounded-xl border border-[#E6E0D6] p-4 shadow-xs">
          <h2 className="text-sm font-extrabold mb-2">CPQ Quotes ({data.quotes.length})</h2>
          {data.quotes.length === 0 ? (
            <div className="text-xs text-[#D98A1C] bg-[#FEF5E7] p-3 rounded-lg">
              No CPQ quotes created yet for this opportunity.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="text-[10px] uppercase text-[#5F6B7A] border-b border-[#E6E0D6]">
                  <tr>
                    <th className="text-left py-2">Quote #</th>
                    <th className="text-left py-2">Status</th>
                    <th className="text-left py-2">Primary</th>
                    <th className="text-right py-2">Quote ARR</th>
                    <th className="text-right py-2">Disc</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0ECE4]">
                  {data.quotes.map((q: any) => (
                    <tr key={q.quote_id}>
                      <td className="py-2 font-mono font-bold">
                        {q.quote_number} (v{q.version_number})
                      </td>
                      <td className="py-2">{q.status}</td>
                      <td className="py-2">
                        {q.is_primary ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#E8F5F0] text-[#1F8A65]">
                            Primary
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="py-2 text-right tabular-nums font-bold">{fmtMoney(q.net_arr)}</td>
                      <td className="py-2 text-right tabular-nums">{(q.avg_discount_pct * 100).toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Chronological OLI History Audit Timeline */}
      <div className="bg-white rounded-xl border border-[#E6E0D6] p-4 shadow-xs">
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-sm font-extrabold flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-[#E85D2A]" /> Opportunity Line Item History (SCD Type 2 Audit Trail)
          </h2>
          <span className="text-xs text-[#5F6B7A]">{data.history.length} events</span>
        </div>
        <div className="overflow-x-auto max-h-80">
          <table className="w-full text-xs">
            <thead className="bg-[#FAF8F5] text-[10px] uppercase text-[#5F6B7A] border-b border-[#E6E0D6] sticky top-0">
              <tr>
                <th className="text-left px-2.5 py-2">Date</th>
                <th className="text-left px-2.5 py-2">Change Type</th>
                <th className="text-left px-2.5 py-2">Product</th>
                <th className="text-left px-2.5 py-2">Stage</th>
                <th className="text-left px-2.5 py-2">Close Date</th>
                <th className="text-right px-2.5 py-2">Push</th>
                <th className="text-right px-2.5 py-2">Line ARR</th>
                <th className="text-right px-2.5 py-2">Delta</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0ECE4]">
              {data.history.map((h: any) => (
                <tr key={h.history_id} className={h.is_current ? "bg-[#FAF8F5] font-semibold" : ""}>
                  <td className="px-2.5 py-1.5 tabular-nums whitespace-nowrap">{String(h.event_date).slice(0, 10)}</td>
                  <td className="px-2.5 py-1.5 whitespace-nowrap">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        h.change_type === "CloseDate Push" || h.change_type === "Closed Lost" || h.change_type === "ARR Decrease"
                          ? "bg-[#FDECEC] text-[#C93B3B]"
                          : h.change_type === "Closed Won" || h.change_type === "ARR Increase" || h.change_type === "CloseDate Pull-In"
                          ? "bg-[#E8F5F0] text-[#1F8A65]"
                          : "bg-[#EEF2F6] text-[#3B526B]"
                      }`}
                    >
                      {h.change_type}
                    </span>
                  </td>
                  <td className="px-2.5 py-1.5">{h.product_name}</td>
                  <td className="px-2.5 py-1.5 whitespace-nowrap">
                    {h.old_stage_name ? `${h.old_stage_name.replace(/^\d-/, "")} → ` : ""}
                    {h.stage_name.replace(/^\d-/, "")}
                  </td>
                  <td className="px-2.5 py-1.5 tabular-nums whitespace-nowrap">
                    {h.old_close_date ? `${String(h.old_close_date).slice(0, 10)} → ` : ""}
                    {String(h.close_date).slice(0, 10)}
                  </td>
                  <td className="px-2.5 py-1.5 text-right tabular-nums">{h.push_count}</td>
                  <td className="px-2.5 py-1.5 text-right tabular-nums">{fmtMoney(h.total_arr)}</td>
                  <td
                    className={`px-2.5 py-1.5 text-right tabular-nums ${
                      h.arr_delta > 0 ? "text-[#1F8A65]" : h.arr_delta < 0 ? "text-[#C93B3B]" : "text-[#5F6B7A]"
                    }`}
                  >
                    {h.arr_delta !== 0 ? fmtMoney(h.arr_delta, true) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
