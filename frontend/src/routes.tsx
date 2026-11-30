import {
  NavLink,
  Navigate,
  Route,
  Routes,
  useNavigate,
} from "react-router-dom";

import { type Deal, type Organization } from "./api/client";
import { type RecordPanel } from "./components/RecordPanels";
import {
  DealQuotesPanel,
  OrganizationQuotesPanel,
} from "./components/QuotePanels";
import { SignedIn } from "./components/SignIn";
import SearchBox from "./components/SearchBox";
import UserMenu from "./components/UserMenu";
import Accounting from "./pages/Accounting";
import Contact from "./pages/Contact";
import Contacts from "./pages/Contacts";
import Dashboard from "./pages/Dashboard";
import DealPage from "./pages/Deal";
import Deals from "./pages/Deals";
import Money from "./pages/Money";
import OrganizationPage from "./pages/Organization";
import Organizations from "./pages/Organizations";
import Pipeline from "./pages/Pipeline";
import Products from "./pages/Products";
import Settings from "./pages/Settings";
import AgedBalances from "./pages/accounting/AgedBalances";
import BalanceSheet from "./pages/accounting/BalanceSheet";
import Journal from "./pages/accounting/Journal";
import Ledger from "./pages/accounting/Ledger";
import ProfitAndLoss from "./pages/accounting/ProfitAndLoss";
import BillPage from "./pages/money/Bill";
import BillsTab from "./pages/money/BillsTab";
import DealInvoices from "./pages/money/DealInvoices";
import InvoicePage from "./pages/money/Invoice";
import InvoicesTab from "./pages/money/InvoicesTab";
import OrganizationBills from "./pages/money/OrganizationBills";
import OrganizationInvoices from "./pages/money/OrganizationInvoices";
import QuotesTab from "./pages/money/QuotesTab";

export const SECTIONS = [
  { path: "/", label: "Dashboard" },
  { path: "/organizations", label: "Organizations" },
  { path: "/contacts", label: "Contacts" },
  { path: "/deals", label: "Deals" },
  { path: "/products", label: "Products" },
  { path: "/pipeline", label: "Pipeline" },
  { path: "/money", label: "Money" },
  { path: "/accounting", label: "Accounting" },
];

// The panels the quotes, invoices and bills changes add to the CRM's pages.
// Each area adds its own entry when it lands.
const DEAL_PANELS: RecordPanel<Deal>[] = [
  DealQuotesPanel,
  { name: "Invoices", Panel: DealInvoices },
];
const ORGANIZATION_PANELS: RecordPanel<Organization>[] = [
  OrganizationQuotesPanel,
  { name: "bills", Panel: OrganizationBills },
  { name: "Invoices", Panel: OrganizationInvoices },
];

export function AppRoutes() {
  const navigate = useNavigate();

  return (
    <SignedIn>
      <div className="app-shell">
        <header className="topbar">
          <span className="topbar-brand">
            Accountable
            <span className="brand-dot" aria-hidden="true" />
          </span>
          <nav className="topbar-nav">
            {SECTIONS.map(({ path, label }) => (
              <NavLink key={path} to={path} end={path === "/"}>
                {label}
              </NavLink>
            ))}
          </nav>
          <SearchBox />
          <div className="topbar-actions">
            <UserMenu />
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => navigate("/deals?new=1")}
            >
              New deal
            </button>
          </div>
        </header>
        <main className="app-main">
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/organizations" element={<Organizations />} />
            <Route
              path="/organizations/:id"
              element={<OrganizationPage panels={ORGANIZATION_PANELS} />}
            />
            <Route path="/contacts" element={<Contacts />} />
            <Route path="/contacts/:id" element={<Contact />} />
            <Route path="/deals" element={<Deals />} />
            <Route
              path="/deals/:id"
              element={<DealPage panels={DEAL_PANELS} />}
            />
            <Route path="/products" element={<Products />} />
            <Route path="/pipeline" element={<Pipeline />} />
            <Route path="/money" element={<Money />}>
              <Route index element={<Navigate to="quotes" replace />} />
              <Route path="quotes/*" element={<QuotesTab />} />
              <Route path="invoices/*" element={<InvoicesTab />} />
              <Route path="invoices/:id" element={<InvoicePage />} />
              <Route path="bills/*" element={<BillsTab />} />
              <Route path="bills/:id" element={<BillPage />} />
              <Route
                path="*"
                element={<Navigate to="/money/quotes" replace />}
              />
            </Route>
            <Route path="/accounting" element={<Accounting />}>
              <Route
                index
                element={<Navigate to="profit-and-loss" replace />}
              />
              <Route path="profit-and-loss" element={<ProfitAndLoss />} />
              <Route path="balance-sheet" element={<BalanceSheet />} />
              <Route path="journal" element={<Journal />} />
              <Route path="ledger/:account" element={<Ledger />} />
              <Route path="aged-balances" element={<AgedBalances />} />
              <Route
                path="*"
                element={<Navigate to="/accounting/profit-and-loss" replace />}
              />
            </Route>
            <Route path="/settings" element={<Settings />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
    </SignedIn>
  );
}
