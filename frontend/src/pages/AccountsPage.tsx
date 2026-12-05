import { useEffect, useState } from "react";
import { Building2, Search } from "lucide-react";
import { apiGet, fmtMoney } from "../api/client";
import type { Route } from "../components/TopNav";

interface AccountsResp {
  total: number;
  page: number;
  page_size: number;
  items: any[];
}

export function AccountsPage({ onNavigate }: { onNavigate: (r: Route) => void }) {
  const [search, setSearch] = useState("");
  const [segment, setSegment] = useState("");
  const [status, setStatus] = useState("");
  const [cuisine, setCuisine] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AccountsResp | null>(null);

  useEffect(() => {
    const qs = new URLSearchParams({
      search,
      segment,
      status,
      cuisine,
      page: String(page),
      page_size: "25",
    });
    apiGet<AccountsResp>(`/api/accounts?${qs}`).then(setData);
  }, [search, segment, status, cuisine, page]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-[#E85D2A] text-white flex items-center justify-center">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[10px] font-bold uppercase tracking-widest text-[#5F6B7A]">Salesforce Object</div>
            <h1 className="text-xl font-extrabold leading-tight">
              Accounts {data ? <span className="text-[#5F6B7A] font-normal text-base">({data.total.toLocaleString()})</span> : ""}
            </h1>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-[#E6E0D6] p-3 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[#5F6B7A] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Filter by restaurant name, city, or 18-char Account ID..."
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
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          className="px-2.5 py-1.5 rounded-lg border border-[#E6E0D6] text-xs bg-white"
        >
          <option value="">All Statuses</option>
          <option value="Customer">Customer</option>
          <option value="Prospect">Prospect</option>
          <option value="Churned">Churned</option>
        </select>
        <select
          value={cuisine}
          onChange={(e) => {
            setCuisine(e.target.value);
            setPage(1);
          }}
          className="px-2.5 py-1.5 rounded-lg border border-[#E6E0D6] text-xs bg-white"
        >
          <option value="">All Cuisines</option>
          {["Full Service", "Fast Casual", "QSR", "Bar & Nightlife", "Bakery & Cafe", "Fine Dining"].map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-[#E6E0D6] overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#FAF8F5] border-b border-[#E6E0D6] text-[10px] uppercase text-[#5F6B7A]">
              <tr>
                <th className="text-left px-3.5 py-2.5">Account Name</th>
                <th className="text-left px-3 py-2.5">Segment</th>
                <th className="text-left px-3 py-2.5">Status</th>
                <th className="text-left px-3 py-2.5">Cuisine</th>
                <th className="text-right px-3 py-2.5">Locs</th>
                <th className="text-right px-3 py-2.5">Active ARR</th>
                <th className="text-right px-3 py-2.5">Open Pipe</th>
                <th className="text-left px-3 py-2.5">Owner</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0ECE4]">
              {(data?.items ?? []).map((a) => (
                <tr key={a.account_id} className="hover:bg-[#FAF8F5]">
                  <td className="px-3.5 py-2.5">
                    <button
                      onClick={() => onNavigate({ page: "account_detail", id: a.account_id })}
                      className="font-bold text-[#14191F] hover:text-[#E85D2A] text-left cursor-pointer"
                    >
                      {a.account_name}
                    </button>
                    <div className="text-[10px] text-[#5F6B7A] font-mono">
                      {a.account_id} · {a.billing_city}, {a.billing_state}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">{a.segment}</td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        a.account_status === "Customer"
                          ? "bg-[#E8F5F0] text-[#1F8A65]"
                          : a.account_status === "Churned"
                          ? "bg-[#FDECEC] text-[#C93B3B]"
                          : "bg-[#EEF2F6] text-[#3B526B]"
                      }`}
                    >
                      {a.account_status}
                    </span>
                  </td>
                  <td className="px-3 py-2.5">{a.cuisine_type}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{a.location_count}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums font-bold">{fmtMoney(a.active_arr)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-[#3B526B]">
                    {a.open_pipe_arr > 0 ? fmtMoney(a.open_pipe_arr) : "—"}
                  </td>
                  <td className="px-3 py-2.5 text-[#5F6B7A]">{a.owner_name}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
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
    </div>
  );
}
