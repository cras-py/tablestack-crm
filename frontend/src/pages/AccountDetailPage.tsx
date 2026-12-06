import { useEffect, useState } from "react";
import { ArrowLeft, Building2, Info, Sparkles } from "lucide-react";
import { apiGet, fmtCompact, fmtMoney } from "../api/client";
import { AccountWhitespacePanel } from "../components/AccountWhitespacePanel";
import type { Route } from "../components/TopNav";

type Tab = "opportunities" | "subscriptions" | "contacts" | "quotes" | "whitespace";

export function AccountDetailPage({
  accountId,
  onNavigate,
}: {
  accountId: string;
  onNavigate: (r: Route) => void;
}) {
  const [data, setData] = useState<any | null>(null);
  const [tab, setTab] = useState<Tab>("opportunities");

  useEffect(() => {
    apiGet(`/api/accounts/${accountId}`).then(setData);
  }, [accountId]);

  if (!data) return <div className="p-10 text-center text-sm text-[#5F6B7A]">Loading Account 360...</div>;
  const a = data.account;
  const wsSummary = data.whitespace_summary;
  const whitespaceTotal = Number(
    wsSummary?.total_whitespace_tam ??
      (data.whitespace ?? []).reduce(
        (acc: number, r: any) => acc + Number(r.estimated_arr_potential || 0),
        0
      )
  );
  const netPct = wsSummary ? Math.round(Number(wsSummary.segment_net_factor || 0.86) * 100) : 86;
  const discPct = wsSummary ? Number(wsSummary.segment_discount_pct || 14) : 14;

  return (
    <div className="space-y-4">
      <button
        onClick={() => onNavigate({ page: "accounts" })}
        className="inline-flex items-center gap-1 text-xs font-semibold text-[#5F6B7A] hover:text-[#E85D2A] cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" /> Back to Accounts
      </button>

      {/* Salesforce Lightning Highlights Panel */}
      <div className="bg-white rounded-xl border border-[#E6E0D6] border-t-4 border-t-[#E85D2A] p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#14191F] text-[#E85D2A] flex items-center justify-center shrink-0">
              <Building2 className="w-6 h-6" />
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-widest text-[#5F6B7A]">
                Account 360 · <span className="font-mono">{a.account_id}</span>
              </div>
              <h1 className="text-2xl font-extrabold tracking-tight">{a.account_name}</h1>
              <div className="text-xs text-[#5F6B7A] mt-0.5 flex flex-wrap items-center gap-2">
                <span>{a.segment}</span> · <span>{a.cuisine_type}</span> ·{" "}
                <span>
                  {a.billing_city}, {a.billing_state} ({a.billing_region})
                </span>
                {a.parent_account_id && (
                  <>
                    ·{" "}
                    <button
                      onClick={() => onNavigate({ page: "account_detail", id: a.parent_account_id })}
                      className="text-[#E85D2A] font-semibold hover:underline cursor-pointer"
                    >
                      Parent: {a.parent_account_name}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          <span
            className={`px-3 py-1 rounded-full text-xs font-bold ${
              a.account_status === "Customer"
                ? "bg-[#E8F5F0] text-[#1F8A65]"
                : a.account_status === "Churned"
                ? "bg-[#FDECEC] text-[#C93B3B]"
                : "bg-[#EEF2F6] text-[#3B526B]"
            }`}
          >
            {a.account_status}
          </span>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-6 gap-4 mt-4 pt-4 border-t border-[#E6E0D6] text-xs">
          <div>
            <div className="text-[10px] uppercase text-[#5F6B7A] font-bold">Active ARR</div>
            <div className="text-lg font-extrabold tabular-nums text-[#1F8A65]">{fmtMoney(data.active_arr)}</div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-[#5F6B7A] font-bold">Locations</div>
            <div className="text-lg font-extrabold tabular-nums">{a.location_count}</div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-[#5F6B7A] font-bold">Est. Annual GMV</div>
            <div className="text-lg font-extrabold tabular-nums">{fmtCompact(a.estimated_annual_gmv)}</div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-[#5F6B7A] font-bold">Account Owner</div>
            <div className="font-bold mt-1">
              {a.owner_name}{" "}
              {!a.owner_is_active && (
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#FDECEC] text-[#C93B3B]">Inactive</span>
              )}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-[#5F6B7A] font-bold">CSM</div>
            <div className="font-bold mt-1">{a.csm_name || "—"}</div>
          </div>
          <div className="relative group">
            <div className="text-[10px] uppercase text-[#5F6B7A] font-bold flex items-center gap-1">
              <span>Whitespace TAM</span>
              <Info className="w-3 h-3 text-[#E85D2A]" />
            </div>
            <button
              type="button"
              onClick={() => setTab("whitespace")}
              className="text-lg font-extrabold tabular-nums text-[#E85D2A] border-b border-dashed border-[#E85D2A]/60 hover:border-[#E85D2A] cursor-pointer"
            >
              {fmtCompact(whitespaceTotal)}
            </button>
            {wsSummary?.is_eligible_account && (
              <div className="hidden group-hover:block absolute right-0 top-full mt-2 z-50 w-80 rounded-xl bg-[#14191F] text-white p-3.5 shadow-xl border border-[#2C3540] text-[11px] pointer-events-none">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#F29B74] mb-1.5">
                  Whitespace TAM Calculation
                </div>
                <p className="text-[#CBD5E1] leading-relaxed">
                  Sum of <strong className="text-white">{wsSummary.unowned_sku_count}</strong>{" "}
                  unowned eligible add-on SKUs ({wsSummary.owned_eligible_skus}/
                  {wsSummary.total_eligible_skus} add-ons owned).
                </p>
                <div className="mt-2 pt-2 border-t border-white/10 space-y-1 tabular-nums text-[10px]">
                  <div className="text-[#9AA5B4]">
                    Formula: <span className="text-white font-mono">List × Multiplier × {netPct}%</span>
                  </div>
                  <div className="text-[#9AA5B4]">
                    Sizing: <span className="text-white">{a.location_count} locs</span> (Per Loc/GMV) ·{" "}
                    <span className="text-white">{a.employee_count} emps</span> (Per Emp) ·{" "}
                    <span className="text-[#6EE7B7]">-{discPct}% {a.segment} disc.</span>
                  </div>
                </div>
                <div className="mt-2 pt-2 border-t border-white/10 space-y-1 tabular-nums">
                  <div className="flex justify-between">
                    <span className="text-[#FCD34D]">In Open Pipeline ({wsSummary.in_pipeline_sku_count})</span>
                    <span className="font-mono font-bold">{fmtCompact(wsSummary.in_pipeline_tam)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#FCA5A5]">Previously Churned ({wsSummary.previously_churned_sku_count})</span>
                    <span className="font-mono font-bold">{fmtCompact(wsSummary.previously_churned_tam)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#CBD5E1]">Pitched &amp; Lost ({wsSummary.previously_lost_sku_count})</span>
                    <span className="font-mono font-bold">{fmtCompact(wsSummary.previously_lost_tam)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#6EE7B7]">Untouched ({wsSummary.untouched_sku_count})</span>
                    <span className="font-mono font-bold">{fmtCompact(wsSummary.untouched_tam)}</span>
                  </div>
                </div>
                <div className="mt-2 pt-1.5 border-t border-white/10 text-[10px] text-[#F29B74] font-semibold">
                  Click value to open Whitespace Playbook →
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Related Lists Tabs */}
      <div className="bg-white rounded-xl border border-[#E6E0D6] shadow-xs">
        <div className="flex border-b border-[#E6E0D6] bg-[#FAF8F5] px-3 overflow-x-auto rounded-t-xl">
          {[
            { id: "opportunities", label: `Opportunities (${data.opportunities.length})` },
            { id: "subscriptions", label: `Subscriptions (${data.subscriptions.length})` },
            { id: "contacts", label: `Contacts (${data.contacts.length})` },
            { id: "quotes", label: `Quotes (${data.quotes.length})` },
            { id: "whitespace", label: `Whitespace Cross-Sell (${data.whitespace.length})` },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as Tab)}
              className={`px-4 py-3 text-xs font-bold border-b-2 whitespace-nowrap cursor-pointer ${
                tab === t.id
                  ? "border-[#E85D2A] text-[#14191F] bg-white"
                  : "border-transparent text-[#5F6B7A] hover:text-[#14191F]"
              }`}
            >
              {t.id === "whitespace" && <Sparkles className="w-3.5 h-3.5 inline mr-1 text-[#E85D2A]" />}
              {t.label}
            </button>
          ))}
        </div>

        <div className={`p-4 ${tab === "whitespace" ? "overflow-visible" : "overflow-x-auto"}`}>
          {tab === "opportunities" && (
            <table className="w-full text-xs">
              <thead className="text-[10px] uppercase text-[#5F6B7A] border-b border-[#E6E0D6]">
                <tr>
                  <th className="text-left py-2">Opportunity</th>
                  <th className="text-left py-2">Type</th>
                  <th className="text-left py-2">Stage</th>
                  <th className="text-left py-2">Close Date</th>
                  <th className="text-right py-2">Push</th>
                  <th className="text-right py-2">Total ARR</th>
                  <th className="text-left py-2 pl-3">Owner</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0ECE4]">
                {data.opportunities.map((o: any) => (
                  <tr key={o.opportunity_id} className="hover:bg-[#FAF8F5]">
                    <td className="py-2 pr-2">
                      <button
                        onClick={() => onNavigate({ page: "opportunity_detail", id: o.opportunity_id })}
                        className="font-bold hover:text-[#E85D2A] text-left cursor-pointer"
                      >
                        {o.opportunity_name}
                      </button>
                    </td>
                    <td className="py-2 pr-2">{o.opportunity_type}</td>
                    <td className="py-2 pr-2 font-semibold">{o.stage_name}</td>
                    <td className="py-2 pr-2 tabular-nums">{String(o.close_date).slice(0, 10)}</td>
                    <td className="py-2 pr-2 text-right tabular-nums">{o.push_count}</td>
                    <td className="py-2 text-right tabular-nums font-bold">{fmtMoney(o.total_arr)}</td>
                    <td className="py-2 pl-3 text-[#5F6B7A]">{o.owner_name}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === "subscriptions" && (
            <table className="w-full text-xs">
              <thead className="text-[10px] uppercase text-[#5F6B7A] border-b border-[#E6E0D6]">
                <tr>
                  <th className="text-left py-2">Product</th>
                  <th className="text-left py-2">Pillar</th>
                  <th className="text-left py-2">Status</th>
                  <th className="text-left py-2">Term</th>
                  <th className="text-right py-2">Qty</th>
                  <th className="text-right py-2">ARR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0ECE4]">
                {data.subscriptions.map((s: any) => (
                  <tr key={s.subscription_id} className="hover:bg-[#FAF8F5]">
                    <td className="py-2 pr-2 font-bold">
                      {s.product_name}{" "}
                      <span className="font-mono text-[10px] text-[#5F6B7A]">({s.product_code})</span>
                    </td>
                    <td className="py-2 pr-2">{s.product_pillar}</td>
                    <td className="py-2 pr-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          s.status === "Active"
                            ? "bg-[#E8F5F0] text-[#1F8A65]"
                            : s.status === "Churned"
                            ? "bg-[#FDECEC] text-[#C93B3B]"
                            : "bg-[#EEF2F6] text-[#3B526B]"
                        }`}
                      >
                        {s.status}
                      </span>
                    </td>
                    <td className="py-2 pr-2 tabular-nums">
                      {String(s.start_date).slice(0, 10)} → {String(s.end_date).slice(0, 10)}
                    </td>
                    <td className="py-2 pr-2 text-right tabular-nums">{s.quantity}</td>
                    <td className="py-2 text-right tabular-nums font-bold">{fmtMoney(s.arr)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === "contacts" && (
            <table className="w-full text-xs">
              <thead className="text-[10px] uppercase text-[#5F6B7A] border-b border-[#E6E0D6]">
                <tr>
                  <th className="text-left py-2">Name</th>
                  <th className="text-left py-2">Title</th>
                  <th className="text-left py-2">Buying Role</th>
                  <th className="text-left py-2">Email</th>
                  <th className="text-left py-2">Phone</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0ECE4]">
                {data.contacts.map((c: any) => (
                  <tr key={c.contact_id}>
                    <td className="py-2 font-bold">
                      {c.full_name}{" "}
                      {c.is_primary_contact && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#E8F5F0] text-[#1F8A65]">Primary</span>
                      )}
                    </td>
                    <td className="py-2">{c.title}</td>
                    <td className="py-2">{c.buying_role}</td>
                    <td className="py-2 font-mono text-[11px]">{c.email}</td>
                    <td className="py-2 font-mono text-[11px]">{c.phone || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === "quotes" && (
            <table className="w-full text-xs">
              <thead className="text-[10px] uppercase text-[#5F6B7A] border-b border-[#E6E0D6]">
                <tr>
                  <th className="text-left py-2">Quote #</th>
                  <th className="text-left py-2">Opportunity</th>
                  <th className="text-left py-2">Status</th>
                  <th className="text-left py-2">Primary</th>
                  <th className="text-right py-2">Net ARR</th>
                  <th className="text-right py-2">Discount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0ECE4]">
                {data.quotes.map((q: any) => (
                  <tr key={q.quote_id}>
                    <td className="py-2 font-mono font-bold">{q.quote_number} (v{q.version_number})</td>
                    <td className="py-2">
                      <button
                        onClick={() => onNavigate({ page: "opportunity_detail", id: q.opportunity_id })}
                        className="hover:text-[#E85D2A] font-semibold cursor-pointer"
                      >
                        {q.opportunity_name}
                      </button>
                    </td>
                    <td className="py-2">{q.status}</td>
                    <td className="py-2">{q.is_primary ? "✓ Primary" : "—"}</td>
                    <td className="py-2 text-right tabular-nums font-bold">{fmtMoney(q.net_arr)}</td>
                    <td className="py-2 text-right tabular-nums">{(q.avg_discount_pct * 100).toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === "whitespace" && (
            <AccountWhitespacePanel
              account={a}
              whitespace={data.whitespace ?? []}
              summary={wsSummary}
              onNavigate={onNavigate}
            />
          )}
        </div>
      </div>
    </div>
  );
}
