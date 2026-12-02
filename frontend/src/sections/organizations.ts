/**
 * The organizations section's one dynamic import: `routes.tsx` loads the
 * section through this file, so its list page, its detail page and its
 * panels arrive as one chunk — one module is one chunk — while the pages
 * themselves never name the area that made a panel (design.md's top-bar
 * bullet).
 */
export { default as Organizations } from "../pages/Organizations";
export { default as OrganizationPage } from "../pages/Organization";
export { OrganizationQuotesPanel } from "../components/QuotePanels";
export { default as OrganizationBills } from "../pages/money/OrganizationBills";
export { default as OrganizationInvoices } from "../pages/money/OrganizationInvoices";
