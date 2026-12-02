/**
 * The deals section's one dynamic import: `routes.tsx` loads the section
 * through this file, so its list page, its detail page and its panels arrive
 * as one chunk — one module is one chunk, never one file for all five
 * sections — while the pages themselves never name the area that made a
 * panel (design.md's top-bar bullet).
 */
export { default as Deals } from "../pages/Deals";
export { default as DealPage } from "../pages/Deal";
export { DealQuotesPanel } from "../components/QuotePanels";
export { default as DealInvoices } from "../pages/money/DealInvoices";
