import { NavLink, Outlet } from "react-router-dom";

const TABS = [
  { path: "profit-and-loss", label: "Profit and loss" },
  { path: "balance-sheet", label: "Balance sheet" },
  { path: "journal", label: "Journal" },
  { path: "aged-balances", label: "Aged balances" },
];

/**
 * The home for the books: the four reports, each with its figures read from
 * /api/accounting when it opens.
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
