import { useEffect, useState } from "react";
import { Database, Search } from "lucide-react";
import { apiGet, fmtMoney } from "../api/client";
import type { Route } from "../components/TopNav";

interface ObjResp {
  object: string;
  total: number;
  page: number;
  page_size: number;
  items: Record<string, any>[];
}

export function ObjectBrowserPage({
  objectName,
  onNavigate,
}: {
  objectName: string;
  onNavigate: (r: Route) => void;
}) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ObjResp | null>(null);

  useEffect(() => {
    setPage(1);
    setSearch("");
  }, [objectName]);

  useEffect(() => {
    const qs = new URLSearchParams({ search, page: String(page), page_size: "30" });
    apiGet<ObjResp>(`/api/objects/${objectName}?${qs}`).then(setData);
  }, [objectName, search, page]);

  const cols = data?.items?.[0] ? Object.keys(data.items[0]) : [];
  const moneyCols = new Set(["net_arr", "net_amount_tcv", "contract_arr", "list_price", "annual_quota", "arr"]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-[#14191F] text-[#E85D2A] flex items-center justify-center">
            <Database className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[10px] font-bold uppercase tracking-widest text-[#5F6B7A]">Salesforce Object</div>
            <h1 className="text-xl font-extrabold capitalize">
              {objectName}{" "}
              {data ? <span className="text-[#5F6B7A] font-normal text-base">({data.total.toLocaleString()})</span> : ""}
            </h1>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-[#E6E0D6] p-3">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-[#5F6B7A] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={`Search ${objectName}...`}
            className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-[#E6E0D6] text-xs focus:outline-none focus:border-[#E85D2A]"
          />
        </div>
      </div>

      <div className="bg-white rounded-xl border border-[#E6E0D6] overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#FAF8F5] border-b border-[#E6E0D6] text-[10px] uppercase text-[#5F6B7A]">
              <tr>
                {cols.map((c) => (
                  <th
                    key={c}
                    className={`px-3 py-2.5 whitespace-nowrap ${moneyCols.has(c) ? "text-right" : "text-left"}`}
                  >
                    {c.replace(/_/g, " ")}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0ECE4]">
              {(data?.items ?? []).map((row, idx) => (
                <tr key={idx} className="hover:bg-[#FAF8F5]">
                  {cols.map((c) => {
                    const v = row[c];
                    if (c === "account_name" && row.account_id) {
                      return (
                        <td key={c} className="px-3 py-2 whitespace-nowrap">
                          <button
                            onClick={() => onNavigate({ page: "account_detail", id: row.account_id })}
                            className="font-bold hover:text-[#E85D2A] cursor-pointer"
                          >
                            {String(v)}
                          </button>
                        </td>
                      );
                    }
                    if (c === "opportunity_name" && row.opportunity_id) {
                      return (
                        <td key={c} className="px-3 py-2 whitespace-nowrap">
                          <button
                            onClick={() => onNavigate({ page: "opportunity_detail", id: row.opportunity_id })}
                            className="font-bold hover:text-[#E85D2A] cursor-pointer"
                          >
                            {String(v)}
                          </button>
                        </td>
                      );
                    }
                    if (moneyCols.has(c)) {
                      return (
                        <td key={c} className="px-3 py-2 text-right tabular-nums font-bold whitespace-nowrap">
                          {fmtMoney(v)}
                        </td>
                      );
                    }
                    if (typeof v === "boolean") {
                      return (
                        <td key={c} className="px-3 py-2 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              v ? "bg-[#E8F5F0] text-[#1F8A65]" : "bg-[#EEF2F6] text-[#5F6B7A]"
                            }`}
                          >
                            {v ? "Yes" : "No"}
                          </span>
                        </td>
                      );
                    }
                    return (
                      <td key={c} className="px-3 py-2 whitespace-nowrap max-w-[260px] truncate">
                        {v === null || v === undefined ? "—" : String(v)}
                      </td>
                    );
                  })}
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
    </div>
  );
}
