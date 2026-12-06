import { useState } from "react";
import { TopNav, type Route } from "./components/TopNav";
import { AccountDetailPage } from "./pages/AccountDetailPage";
import { AccountsPage } from "./pages/AccountsPage";
import { HomePage } from "./pages/HomePage";
import { ObjectBrowserPage } from "./pages/ObjectBrowserPage";
import { OpportunitiesPage } from "./pages/OpportunitiesPage";
import { OpportunityDetailPage } from "./pages/OpportunityDetailPage";
import { ReportsEdaPage } from "./pages/ReportsEdaPage";

export default function App() {
  const [route, setRoute] = useState<Route>({ page: "home" });
  const [refreshKey, setRefreshKey] = useState(0);

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#14191F] flex flex-col">
      <TopNav
        route={route}
        onNavigate={setRoute}
        onResetComplete={() => {
          setRefreshKey((k) => k + 1);
          setRoute({ page: "home" });
        }}
      />
      <main className="max-w-[1440px] w-full mx-auto px-5 py-6 flex-1" key={refreshKey}>
        {route.page === "home" && <HomePage onNavigate={setRoute} refreshKey={refreshKey} />}
        {route.page === "accounts" && <AccountsPage onNavigate={setRoute} />}
        {route.page === "account_detail" && (
          <AccountDetailPage accountId={route.id} onNavigate={setRoute} />
        )}
        {route.page === "opportunities" && (
          <OpportunitiesPage
            onNavigate={setRoute}
            initialHygiene={route.initialHygiene}
            initialView={route.initialView}
          />
        )}
        {route.page === "opportunity_detail" && (
          <OpportunityDetailPage opportunityId={route.id} onNavigate={setRoute} />
        )}
        {route.page === "object" && (
          <ObjectBrowserPage objectName={route.name} onNavigate={setRoute} />
        )}
        {route.page === "reports" && <ReportsEdaPage onNavigate={setRoute} />}
      </main>
    </div>
  );
}
