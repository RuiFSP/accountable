import { NavLink, Outlet } from "react-router-dom";

const TABS = [
  { path: "profit-and-loss", label: "Profit and loss" },
  { path: "balance-sheet", label: "Balance sheet" },
  { path: "journal", label: "Journal" },
  { path: "aged-balances", label: "Aged balances" },
];

/**
 * The home for the books. Each page is a report to come, so until it is built
 * it says plainly what it will show; the figures behind the reports are
 * already served by /api/accounting.
 */
export default function Accounting() {
  return (
    <div>
      <div className="page-title">
        <h1>Accounting</h1>
        <span className="page-subtitle">
          The books behind every event that moves money
        </span>
      </div>
      <nav className="tabs" aria-label="Accounting sections">
        {TABS.map(({ path, label }) => (
          <NavLink key={path} to={`/accounting/${path}`}>
            {label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
}
