import { useEffect, useRef, useState } from "react";
import {
  BarChart3,
  Briefcase,
  Building2,
  FileSignature,
  FileText,
  Home,
  Package,
  RotateCcw,
  Search,
  Sparkles,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { apiGet, apiPost } from "../api/client";

export type Route =
  | { page: "home" }
  | { page: "accounts" }
  | { page: "account_detail"; id: string }
  | { page: "opportunities"; initialHygiene?: string; initialView?: "list" | "kanban" }
  | { page: "opportunity_detail"; id: string }
  | { page: "object"; name: "leads" | "contacts" | "quotes" | "contracts" | "products" | "users" | "subscriptions" }
  | { page: "reports" };

interface SearchResult {
  accounts: { id: string; title: string; subtitle: string; badge: string }[];
  opportunities: { id: string; title: string; subtitle: string; badge: string }[];
  contacts: { id: string; title: string; subtitle: string; account_id: string }[];
  products: { id: string; title: string; subtitle: string; badge: string }[];
}

interface TopNavProps {
  route: Route;
  onNavigate: (r: Route) => void;
  onResetComplete: () => void;
}

const NAV_TABS: { key: string; label: string; icon: typeof Home; route: Route }[] = [
  { key: "home", label: "Home", icon: Home, route: { page: "home" } },
  { key: "accounts", label: "Accounts", icon: Building2, route: { page: "accounts" } },
  { key: "opportunities", label: "Opportunities", icon: Briefcase, route: { page: "opportunities" } },
  { key: "leads", label: "Leads", icon: UserCheck, route: { page: "object", name: "leads" } },
  { key: "contacts", label: "Contacts", icon: Users, route: { page: "object", name: "contacts" } },
  { key: "quotes", label: "Quotes", icon: FileText, route: { page: "object", name: "quotes" } },
  { key: "contracts", label: "Contracts", icon: FileSignature, route: { page: "object", name: "contracts" } },
  { key: "products", label: "Products", icon: Package, route: { page: "object", name: "products" } },
  { key: "reports", label: "Reports & EDA", icon: BarChart3, route: { page: "reports" } },
];

interface HealthStatus {
  snapshot_date?: string;
  demo_mode?: "sandbox" | "readonly";
  read_only?: boolean;
  public_mode?: boolean;
  auto_reset_hours?: number;
  last_reset_at?: string | null;
  next_reset_at?: string | null;
}

export function TopNav({ route, onNavigate, onResetComplete }: TopNavProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult | null>(null);
  const [open, setOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    apiGet<HealthStatus>("/api/health")
      .then(setHealth)
      .catch(() => setHealth(null));
  }, []);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  useEffect(() => {
    if (query.trim().length < 2) {
      setResults(null);
      return;
    }
    const timer = setTimeout(() => {
      apiGet<SearchResult>(`/api/search?q=${encodeURIComponent(query.trim())}`)
        .then((res) => {
          setResults(res);
          setOpen(true);
        })
        .catch(() => setResults(null));
    }, 180);
    return () => clearTimeout(timer);
  }, [query]);

  const isActive = (key: string) => {
    if (key === "accounts" && (route.page === "accounts" || route.page === "account_detail")) return true;
    if (key === "opportunities" && (route.page === "opportunities" || route.page === "opportunity_detail")) return true;
    if (route.page === "object" && route.name === key) return true;
    return route.page === key;
  };

  async function handleReset() {
    if (health?.read_only) return;
    if (!confirm("Reset working sandbox database back to pristine synthetic_crm.duckdb?")) return;
    setResetting(true);
    setResetError(null);
    try {
      await apiPost("/api/admin/reset");
      onResetComplete();
      apiGet<HealthStatus>("/api/health").then(setHealth).catch(() => {});
    } catch (err: any) {
      const msg = String(err?.message || "Failed to reset sandbox");
      setResetError(msg.includes("429") ? "Reset rate limit reached — please wait a few minutes." : msg);
      setTimeout(() => setResetError(null), 6000);
    } finally {
      setResetting(false);
    }
  }

  return (
    <header className="sticky top-0 z-40 bg-[#14191F] text-[#FAF8F5] border-b-[3px] border-[#E85D2A] shadow-sm">
      {health?.public_mode && !bannerDismissed && (
        <div className="bg-[#E85D2A] text-white text-[11px] font-semibold">
          <div className="max-w-[1440px] mx-auto px-5 py-1.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {health.read_only
                  ? "Public Read-Only Showcase · 100% Synthetic TableStack CRM Dataset ($493M ARR · 12 Salesforce Objects)"
                  : `Public Interactive Sandbox · 100% Synthetic Dataset ($493M ARR) · Drag Kanban deals, edit stages & explore EDA · Auto-resets every ${
                      health.auto_reset_hours || 6
                    }h`}
              </span>
            </div>
            <button
              onClick={() => setBannerDismissed(true)}
              aria-label="Dismiss sandbox banner"
              className="p-0.5 rounded hover:bg-black/15 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
      {resetError && (
        <div className="bg-[#C93B3B] text-white text-[11px] font-semibold text-center py-1 px-4">
          {resetError}
        </div>
      )}
      {/* Top Global Utility Bar */}
      <div className="max-w-[1440px] mx-auto px-5 h-14 flex items-center justify-between gap-4">
        <button
          onClick={() => onNavigate({ page: "home" })}
          className="flex items-center gap-2.5 text-left shrink-0 cursor-pointer"
        >
          <svg viewBox="0 0 64 64" className="w-8 h-8">
            <rect width="64" height="64" rx="14" fill="#E85D2A" />
            <path d="M16 42 L32 50 L48 42 L44 40 L32 46 L20 40 Z" fill="#FAF8F5" opacity="0.55" />
            <path d="M16 33 L32 41 L48 33 L44 31 L32 37 L20 31 Z" fill="#FAF8F5" opacity="0.80" />
            <polygon points="32,14 48,22 32,30 16,22" fill="#FAF8F5" />
          </svg>
          <div>
            <div className="text-lg font-extrabold tracking-tight leading-none">
              Table<span className="text-[#F29B74]">Stack</span>
            </div>
            <div className="text-[9px] tracking-[0.16em] uppercase text-[#9AA5B4] font-semibold mt-0.5">
              CRM LIGHTNING · SANDBOX
            </div>
          </div>
        </button>

        {/* Global Salesforce-Style Search */}
        <div ref={wrapRef} className="relative flex-1 max-w-xl">
          <Search className="w-4 h-4 text-[#9AA5B4] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onFocus={() => results && setOpen(true)}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search Accounts, Opportunities, Contacts, or Products..."
            className="w-full pl-9 pr-4 py-1.5 rounded-lg bg-[#1F2730] border border-[#2F3A47] text-sm text-[#FAF8F5] placeholder-[#8A96A6] focus:outline-none focus:border-[#E85D2A]"
          />
          {open && results && (
            <div className="absolute left-0 right-0 mt-1.5 bg-white text-[#14191F] rounded-xl shadow-2xl border border-[#E6E0D6] max-h-[420px] overflow-y-auto z-50 divide-y divide-[#E6E0D6]">
              {results.accounts.length > 0 && (
                <div className="p-2">
                  <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[#5F6B7A]">
                    Accounts
                  </div>
                  {results.accounts.map((a) => (
                    <button
                      key={a.id}
                      onClick={() => {
                        onNavigate({ page: "account_detail", id: a.id });
                        setOpen(false);
                        setQuery("");
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[#FAF8F5] flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div>
                        <div className="text-sm font-semibold">{a.title}</div>
                        <div className="text-xs text-[#5F6B7A]">{a.subtitle}</div>
                      </div>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EEF2F6] text-[#3B526B]">
                        {a.badge}
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {results.opportunities.length > 0 && (
                <div className="p-2">
                  <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[#5F6B7A]">
                    Opportunities
                  </div>
                  {results.opportunities.map((o) => (
                    <button
                      key={o.id}
                      onClick={() => {
                        onNavigate({ page: "opportunity_detail", id: o.id });
                        setOpen(false);
                        setQuery("");
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[#FAF8F5] flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div>
                        <div className="text-sm font-semibold">{o.title}</div>
                        <div className="text-xs text-[#5F6B7A]">{o.subtitle}</div>
                      </div>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FEF5E7] text-[#D98A1C]">
                        {o.badge}
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {results.contacts.length > 0 && (
                <div className="p-2">
                  <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[#5F6B7A]">
                    Contacts
                  </div>
                  {results.contacts.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => {
                        onNavigate({ page: "account_detail", id: c.account_id });
                        setOpen(false);
                        setQuery("");
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[#FAF8F5] cursor-pointer"
                    >
                      <div className="text-sm font-semibold">{c.title}</div>
                      <div className="text-xs text-[#5F6B7A]">{c.subtitle}</div>
                    </button>
                  ))}
                </div>
              )}
              {results.accounts.length === 0 &&
                results.opportunities.length === 0 &&
                results.contacts.length === 0 &&
                results.products.length === 0 && (
                  <div className="p-4 text-sm text-[#5F6B7A] text-center">No matching CRM records found.</div>
                )}
            </div>
          )}
        </div>

        {!health?.read_only && (
          <button
            onClick={handleReset}
            disabled={resetting}
            title="Restore pristine synthetic_crm.duckdb snapshot"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#1F2730] hover:bg-[#2A3542] border border-[#2F3A47] text-[#D2DAE3] cursor-pointer shrink-0"
          >
            <RotateCcw className={`w-3.5 h-3.5 ${resetting ? "animate-spin" : ""}`} />
            {resetting ? "Resetting..." : "Reset Sandbox"}
          </button>
        )}
      </div>

      {/* Salesforce Object Navigation Tabs */}
      <nav className="bg-[#1B222A] border-t border-[#26303B]">
        <div className="max-w-[1440px] mx-auto px-5 flex items-center gap-1 overflow-x-auto">
          {NAV_TABS.map((t) => {
            const Icon = t.icon;
            const active = isActive(t.key);
            return (
              <button
                key={t.key}
                onClick={() => onNavigate(t.route)}
                className={`flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? "border-[#E85D2A] text-white bg-[#14191F]/60"
                    : "border-transparent text-[#A9B4C2] hover:text-white hover:bg-[#232C37]"
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active ? "text-[#E85D2A]" : ""}`} />
                {t.label}
              </button>
            );
          })}
        </div>
      </nav>
    </header>
  );
}
