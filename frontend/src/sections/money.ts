/**
 * The money section's one dynamic import: `routes.tsx` loads the section
 * through this file, so its tabs and the detail pages underneath them
 * arrive as one chunk — the quote page comes with `QuotesTab`, which
 * already imports it — one module is one chunk, never one file for all
 * five sections.
 */
export { default as Money } from "../pages/Money";
export { default as QuotesTab } from "../pages/money/QuotesTab";
export { default as InvoicesTab } from "../pages/money/InvoicesTab";
export { default as BillsTab } from "../pages/money/BillsTab";
export { default as InvoicePage } from "../pages/money/Invoice";
export { default as BillPage } from "../pages/money/Bill";
