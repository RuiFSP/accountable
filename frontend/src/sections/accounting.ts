/**
 * The accounting section's one dynamic import: `routes.tsx` loads the
 * section through this file, so its shell and the four report pages under
 * it arrive as one chunk — one module is one chunk, never one file for all
 * five sections.
 */
export { default as Accounting } from "../pages/Accounting";
export { default as ProfitAndLoss } from "../pages/accounting/ProfitAndLoss";
export { default as BalanceSheet } from "../pages/accounting/BalanceSheet";
export { default as Journal } from "../pages/accounting/Journal";
export { default as AgedBalances } from "../pages/accounting/AgedBalances";
export { default as Ledger } from "../pages/accounting/Ledger";
