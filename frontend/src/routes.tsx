import { lazy, Suspense, useState } from "react";
import {
  NavLink,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";

import { type Deal, type Organization } from "./api/client";
import { type RecordPanel } from "./components/RecordPanels";
import RouteErrorBoundary from "./components/RouteErrorBoundary";
import { SignedIn } from "./components/SignIn";
import SearchBox from "./components/SearchBox";
import UserMenu from "./components/UserMenu";
import { useCopilot } from "./lib/copilot";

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

// One dynamic import per section: routes.tsx loads each section through its
// own sections file, so a section's pages, tabs and panels arrive as one
// chunk (design.md's Loading bullet) and the shell never waits on one.
const loadDeals = () => import("./sections/deals");
const loadOrganizations = () => import("./sections/organizations");
const loadContacts = () => import("./sections/contacts");
const loadMoney = () => import("./sections/money");
const loadAccounting = () => import("./sections/accounting");

// The four pages that are a whole section of their own import their page
// directly: Settings is one of them, opened from the user menu, so it sits
// behind the shell rather than in it.
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Products = lazy(() => import("./pages/Products"));
const Pipeline = lazy(() => import("./pages/Pipeline"));
const Settings = lazy(() => import("./pages/Settings"));

// The Copilot's panel is an overlay on the shell rather than a route, so it
// loads behind its own button: the first load grows by the button alone and
// the conversation arrives with the panel that holds it (copilot decision 8).
const CopilotPanel = lazy(() => import("./components/CopilotPanel"));

// Every other page is its own React.lazy over its section's one import(),
// so whatever of a section a route asks for, the section loads once.
const Deals = lazy(async () => ({ default: (await loadDeals()).Deals }));
const DealPage = lazy(async () => ({ default: (await loadDeals()).DealPage }));
const Organizations = lazy(async () => ({
  default: (await loadOrganizations()).Organizations,
}));
const OrganizationPage = lazy(async () => ({
  default: (await loadOrganizations()).OrganizationPage,
}));
const Contacts = lazy(async () => ({
  default: (await loadContacts()).Contacts,
}));
const Contact = lazy(async () => ({ default: (await loadContacts()).Contact }));
const Money = lazy(async () => ({ default: (await loadMoney()).Money }));
const QuotesTab = lazy(async () => ({
  default: (await loadMoney()).QuotesTab,
}));
const InvoicesTab = lazy(async () => ({
  default: (await loadMoney()).InvoicesTab,
}));
const BillsTab = lazy(async () => ({ default: (await loadMoney()).BillsTab }));
const InvoicePage = lazy(async () => ({
  default: (await loadMoney()).InvoicePage,
}));
const BillPage = lazy(async () => ({ default: (await loadMoney()).BillPage }));
const Accounting = lazy(async () => ({
  default: (await loadAccounting()).Accounting,
}));
const ProfitAndLoss = lazy(async () => ({
  default: (await loadAccounting()).ProfitAndLoss,
}));
const BalanceSheet = lazy(async () => ({
  default: (await loadAccounting()).BalanceSheet,
}));
const Journal = lazy(async () => ({
  default: (await loadAccounting()).Journal,
}));
const AgedBalances = lazy(async () => ({
  default: (await loadAccounting()).AgedBalances,
}));
const Ledger = lazy(async () => ({ default: (await loadAccounting()).Ledger }));

// The panels the quotes, invoices and bills changes add to the CRM's pages.
// Each area adds its own entry when it lands: the entry's Panel is a lazy
// wrapper over the same loader as the detail page that renders it, so the
// panels arrive with that page and never sit in the first load.
const DEAL_PANELS: RecordPanel<Deal>[] = [
  {
    name: "Quotes",
    Panel: lazy(async () => ({
      default: (await loadDeals()).DealQuotesPanel.Panel,
    })),
  },
  {
    name: "Invoices",
    Panel: lazy(async () => ({ default: (await loadDeals()).DealInvoices })),
  },
];
const ORGANIZATION_PANELS: RecordPanel<Organization>[] = [
  {
    name: "Quotes",
    Panel: lazy(async () => ({
      default: (await loadOrganizations()).OrganizationQuotesPanel.Panel,
    })),
  },
  {
    name: "bills",
    Panel: lazy(async () => ({
      default: (await loadOrganizations()).OrganizationBills,
    })),
  },
  {
    name: "Invoices",
    Panel: lazy(async () => ({
      default: (await loadOrganizations()).OrganizationInvoices,
    })),
  },
];

export function AppRoutes() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [copilotOpen, setCopilotOpen] = useState(false);
  // The conversation lives here, above the panel: closing the panel keeps
  // it, and a reload starts it empty (copilot decision 8).
  const copilot = useCopilot();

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
            <button
              type="button"
              className="icon-button copilot-button"
              aria-label="Copilot"
              onClick={() => setCopilotOpen(true)}
            >
              <svg
                viewBox="0 0 24 24"
                width="18"
                height="18"
                aria-hidden="true"
                focusable="false"
                fill="currentColor"
              >
                <path d="M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4z" />
              </svg>
            </button>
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
          {/* One loading boundary inside <main> (intent decision 2), with the
              error boundary around it: the top bar stays on screen while a
              section's chunk arrives, on the pages' own muted "Loading…" line,
              and a chunk that fails leaves a line and a reload behind rather
              than a blank page. */}
          <RouteErrorBoundary resetKey={pathname}>
            <Suspense fallback={<p className="muted">Loading…</p>}>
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
                    element={
                      <Navigate to="/accounting/profit-and-loss" replace />
                    }
                  />
                </Route>
                <Route path="/settings" element={<Settings />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </RouteErrorBoundary>
        </main>
        {copilotOpen ? (
          <Suspense fallback={<p className="muted">Loading…</p>}>
            <CopilotPanel
              conversation={copilot}
              onClose={() => setCopilotOpen(false)}
            />
          </Suspense>
        ) : null}
      </div>
    </SignedIn>
  );
}
