import { useEffect, useState } from "react";
import { Briefcase, Columns3, List, Search } from "lucide-react";
import { apiGet, apiPatch, fmtCompact, fmtMoney, OPEN_STAGES } from "../api/client";
import { HygieneBadges } from "../components/HygieneBadges";
import type { Route } from "../components/TopNav";

interface OppsResp {
  total: number;
  page: number;
  page_size: number;
  items: any[];
  owners: { user_id: string; full_name: string; segment: string }[];
}

export function OpportunitiesPage({
  onNavigate,
  initialHygiene = "",
  initialView = "list",
}: {
  onNavigate: (r: Route) => void;
  initialHygiene?: string;
  initialView?: "list" | "kanban";
}) {
  const [view, setView] = useState<"list" | "kanban">(initialView);
  const [search, setSearch] = useState("");
  const [segment, setSegment] = useState("");
  const [oppType, setOppType] = useState("");
  const [ownerId, setOwnerId] = useState("");
  const [hygiene, setHygiene] = useState(initialHygiene);
  const [openOnly, setOpenOnly] = useState(initialView === "kanban" || Boolean(initialHygiene));
  const [page, setPage] = useState(1);
  const [data, setData] = useState<OppsResp | null>(null);
  const [dragOppId, setDragOppId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const fetchOpps = () => {
    const qs = new URLSearchParams({
      search,
      segment,
      opportunity_type: oppType,
      owner_id: ownerId,
      hygiene_flag: hygiene,
      open_only: String(view === "kanban" ? true : openOnly),
      page: String(view === "kanban" ? 1 : page),
      page_size: view === "kanban" ? "150" : "25",
    });
    apiGet<OppsResp>(`/api/opportunities?${qs}`).then(setData);
  };

  useEffect(() => {
    fetchOpps();
  }, [view, search, segment, oppType, ownerId, hygiene, openOnly, page]);

  async function moveStage(oppId: string, newStage: string) {
    await apiPatch(`/api/opportunities/${oppId}`, { stage_name: newStage });
    setToast(`Moved deal to ${newStage} (logged to OLI History)`);
    setTimeout(() => setToast(null), 2600);
    fetchOpps();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-[#E85D2A] text-white flex items-center justify-center">
            <Briefcase className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[10px] font-bold uppercase tracking-widest text-[#5F6B7A]">Salesforce Pipeline</div>
            <h1 className="text-xl font-extrabold leading-tight">
              Opportunities{" "}
              {data ? <span className="text-[#5F6B7A] font-normal text-base">({data.total.toLocaleString()})</span> : ""}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {toast && (
            <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#E8F5F0] text-[#1F8A65]">{toast}</span>
          )}
          <div className="inline-flex rounded-lg border border-[#E6E0D6] bg-white p-0.5">
            <button
              onClick={() => setView("list")}
              className={`px-3 py-1.5 rounded-md text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                view === "list" ? "bg-[#14191F] text-white" : "text-[#5F6B7A]"
              }`}
            >
              <List className="w-3.5 h-3.5" /> List
            </button>
            <button
              onClick={() => {
                setView("kanban");
                setOpenOnly(true);
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                view === "kanban" ? "bg-[#E85D2A] text-white" : "text-[#5F6B7A]"
              }`}
            >
              <Columns3 className="w-3.5 h-3.5" /> Kanban
            </button>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-[#E6E0D6] p-3 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-[#5F6B7A] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search opportunity or account..."
            className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-[#E6E0D6] text-xs focus:outline-none focus:border-[#E85D2A]"
          />
        </div>
        <select
          value={segment}
          onChange={(e) => {
            setSegment(e.target.value);
            setPage(1);
          }}
          className="px-2.5 py-1.5 rounded-lg border border-[#E6E0D6] text-xs bg-white"
        >
          <option value="">All Segments</option>
          <option value="Enterprise">Enterprise</option>
          <option value="Mid-Market">Mid-Market</option>
          <option value="SMB">SMB</option>
        </select>
        <select
          value={oppType}
          onChange={(e) => {
            setOppType(e.target.value);
            setPage(1);
          }}
          className="px-2.5 py-1.5 rounded-lg border border-[#E6E0D6] text-xs bg-white"
        >
          <option value="">All Types</option>
          <option value="New Business">New Business</option>
          <option value="Expansion">Expansion</option>
          <option value="Renewal">Renewal</option>
        </select>
        <select
          value={ownerId}
          onChange={(e) => {
            setOwnerId(e.target.value);
            setPage(1);
          }}
          className="px-2.5 py-1.5 rounded-lg border border-[#E6E0D6] text-xs bg-white max-w-[180px]"
        >
          <option value="">All Reps</option>
          {(data?.owners ?? []).map((u) => (
            <option key={u.user_id} value={u.user_id}>
              {u.full_name} ({u.segment})
            </option>
          ))}
        </select>
        <select
          value={hygiene}
          onChange={(e) => {
            setHygiene(e.target.value);
            setPage(1);
          }}
          className="px-2.5 py-1.5 rounded-lg border border-[#E6E0D6] text-xs bg-white"
        >
          <option value="">All Hygiene States</option>
          <option value="past_due">Flag: Past-Due Close Date</option>
          <option value="excessive_push">Flag: Zombie (Push ≥ 3)</option>
          <option value="bad_next_step">Flag: Missing/Stale Next Step</option>
          <option value="no_primary_quote">Flag: No Primary Quote</option>
          <option value="stage2_no_quote">Flag: Stage 2 No Quote</option>
          <option value="sync_drift">Flag: Quote ↔ OLI Sync Drift</option>
        </select>
        {view === "list" && (
          <label className="flex items-center gap-1.5 text-xs font-semibold text-[#14191F] px-2 cursor-pointer">
            <input
              type="checkbox"
              checked={openOnly}
              onChange={(e) => {
                setOpenOnly(e.target.checked);
                setPage(1);
              }}
              className="accent-[#E85D2A]"
            />
            Open Only
          </label>
        )}
      </div>

      {/* LIST VIEW */}
      {view === "list" && (
        <div className="bg-white rounded-xl border border-[#E6E0D6] overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#FAF8F5] border-b border-[#E6E0D6] text-[10px] uppercase text-[#5F6B7A]">
                <tr>
                  <th className="text-left px-3.5 py-2.5">Opportunity / Account</th>
                  <th className="text-left px-3 py-2.5">Type</th>
                  <th className="text-left px-3 py-2.5">Stage</th>
                  <th className="text-left px-3 py-2.5">Close Date</th>
                  <th className="text-right px-3 py-2.5">Total ARR</th>
                  <th className="text-left px-3 py-2.5">Hygiene</th>
                  <th className="text-left px-3 py-2.5">Owner</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0ECE4]">
                {(data?.items ?? []).map((o) => (
                  <tr key={o.opportunity_id} className="hover:bg-[#FAF8F5]">
                    <td className="px-3.5 py-2.5">
                      <button
                        onClick={() => onNavigate({ page: "opportunity_detail", id: o.opportunity_id })}
                        className="font-bold text-[#14191F] hover:text-[#E85D2A] text-left cursor-pointer"
                      >
                        {o.opportunity_name}
                      </button>
                      <div className="text-[11px] text-[#5F6B7A]">
                        <button
                          onClick={() => onNavigate({ page: "account_detail", id: o.account_id })}
                          className="hover:underline cursor-pointer"
                        >
                          {o.account_name}
                        </button>{" "}
                        · {o.segment}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">{o.opportunity_type}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap font-semibold">{o.stage_name}</td>
                    <td
                      className={`px-3 py-2.5 tabular-nums whitespace-nowrap ${
                        o.flag_past_due ? "text-[#C93B3B] font-bold" : ""
                      }`}
                    >
                      {String(o.close_date).slice(0, 10)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums font-bold">{fmtMoney(o.total_arr)}</td>
                    <td className="px-3 py-2.5">
                      {o.is_closed ? (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            o.is_won ? "bg-[#E8F5F0] text-[#1F8A65]" : "bg-[#EEF2F6] text-[#5F6B7A]"
                          }`}
                        >
                          {o.is_won ? "Won" : "Lost"}
                        </span>
                      ) : (
                        <HygieneBadges flags={o} />
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-[#5F6B7A] whitespace-nowrap">{o.owner_name}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data && (
            <div className="px-4 py-2.5 bg-[#FAF8F5] border-t border-[#E6E0D6] flex items-center justify-between text-xs text-[#5F6B7A]">
              <span>
                Showing {(page - 1) * data.page_size + 1}–{Math.min(page * data.page_size, data.total)} of{" "}
                {data.total.toLocaleString()}
              </span>
              <div className="flex gap-2">
                <button
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="px-3 py-1 rounded border border-[#E6E0D6] bg-white disabled:opacity-40 cursor-pointer"
                >
                  Prev
                </button>
                <button
                  disabled={page * data.page_size >= data.total}
                  onClick={() => setPage((p) => p + 1)}
                  className="px-3 py-1 rounded border border-[#E6E0D6] bg-white disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* DRAG-AND-DROP KANBAN BOARD */}
      {view === "kanban" && (
        <div>
          <div className="text-xs text-[#5F6B7A] mb-2">
            Showing top 150 matching open deals by ARR. Drag any deal card into another stage column to update DuckDB &amp; OLI History live.
          </div>
          <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
            {OPEN_STAGES.map((stage) => {
              const colItems = (data?.items ?? []).filter((o) => o.stage_name === stage);
              const colArr = colItems.reduce((s, o) => s + Number(o.total_arr || 0), 0);
              return (
                <div
                  key={stage}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragOppId) {
                      moveStage(dragOppId, stage);
                      setDragOppId(null);
                    }
                  }}
                  className="bg-[#F3EFE8] rounded-xl border border-[#E6E0D6] flex flex-col max-h-[72vh]"
                >
                  <div className="p-3 border-b border-[#E6E0D6] bg-white rounded-t-xl">
                    <div className="text-xs font-extrabold text-[#14191F]">{stage}</div>
                    <div className="flex items-center justify-between text-[11px] text-[#5F6B7A] mt-0.5">
                      <span>{colItems.length} deals</span>
                      <span className="tabular-nums font-bold text-[#E85D2A]">{fmtCompact(colArr)}</span>
                    </div>
                  </div>
                  <div className="p-2 space-y-2 overflow-y-auto flex-1">
                    {colItems.map((o) => (
                      <div
                        key={o.opportunity_id}
                        draggable
                        onDragStart={() => setDragOppId(o.opportunity_id)}
                        className="bg-white rounded-lg border border-[#E6E0D6] p-2.5 shadow-2xs hover:border-[#E85D2A] cursor-grab active:cursor-grabbing space-y-1.5"
                      >
                        <button
                          onClick={() => onNavigate({ page: "opportunity_detail", id: o.opportunity_id })}
                          className="text-xs font-bold text-left hover:text-[#E85D2A] leading-snug block cursor-pointer"
                        >
                          {o.account_name}
                        </button>
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-[#5F6B7A]">{o.segment} · {o.opportunity_type}</span>
                          <span className="tabular-nums font-extrabold">{fmtCompact(o.total_arr)}</span>
                        </div>
                        <div className="flex items-center justify-between text-[10px] text-[#5F6B7A]">
                          <span>{o.owner_name}</span>
                          <span className={`tabular-nums ${o.flag_past_due ? "text-[#C93B3B] font-bold" : ""}`}>
                            {String(o.close_date).slice(0, 10)}
                          </span>
                        </div>
                        <HygieneBadges flags={o} />
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
