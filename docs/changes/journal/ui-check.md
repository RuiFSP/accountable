# UI check — the journal (2026-11-30)

The `ui-check` subagent's report on the pages this change adds or changes, checked in the running copy at http://localhost:5173, signed in as Alex Rivera from the sign-in screen, on the sample data. Nothing was edited by the checker; its screenshots are in `.playwright-mcp/`.

Scope given to it: `/accounting/journal` (its four filters, the entries with their two-column tables and equal totals, Load more and an empty result), `/accounting/ledger/:account` reached by clicking an account from the Journal — two accounts, none of the four tabs marked — `/money/bills` (the number link, the status view surviving back from a bill, the row actions), `/money/bills/:id`, `/money/invoices/:id` with its Accounting panel below the payments, `/organizations/:id`'s bills panel, and the three report pages still to come, each in light and dark, judged against `docs/specs/accounting.md`, `docs/specs/bills.md`, `docs/specs/invoices.md`, `docs/specs/look-and-feel.md`, `docs/specs/sign-in.md`, `docs/specs/organizations.md` and the brand skill.

Setup, as it reported it: signed in as Alex Rivera from the sign-in screen (four teammates, initials + emails, no password). App healthy throughout: no failed API requests, no console errors from the app — the only two console errors in the session were caused by its own direct `fetch` to `/api/accounting/balance` without the auth header (401), not by the UI. Theme left on Light (the default).

## Broken

**One finding.**

1. **`/accounting/ledger/:account` — the last month label on the balance chart is clipped.** The chart's final x-axis tick ("Nov") ends ~3.7 px past the right edge of the Recharts SVG (tick right `1159.7` vs SVG right `1156`, and the SVG is `overflow: hidden`), so the right tip of the label is cut off on both `cash` and `receivable`. It appears on the chart at the bottom-right of the table, where the month row sits directly above the column headings. Rule broken: this is clipped content on a chart the spec says must read like the dashboard's — look-and-feel decision 30, *"The ledger's chart is the dashboard's chart … drawn in Recharts on the brand's tokens in both modes"*; a label cut by the chart edge is not what the dashboard's charts show. Minor — everything else on both ledger pages is correct. Screenshots: `.playwright-mcp/ledger-chart-ticks.png` (element shot showing the cut label), `.playwright-mcp/ledger-cash-light.png`, `.playwright-mcp/ledger-receivable-dark.png`.

## Off-brand

**None found.** Checked against the brand skill on every page in both themes: Instrument Sans headings/body, Instrument Serif for the section tagline, JetBrains Mono for every money figure and identifier; light page `#F0F4F5` with white rounded panels and no outline, dark page `#04232E` with black rounded panels and no outline; Midnight `#073B4C` / Sea Mist `#CDD8DB` ink; category dots in the brand's order (Software Sea Green, Contractors Marigold, Travel Coral, Office Cerulean, Marketing Raspberry, Other ink-muted); debit/credit columns plain, never red/green; top bar carries only Search, the initials button and New deal — **no dark-mode switch**, and the menu under the initials holds Settings, Light/Dark/System and Sign out. Copy is neutral everywhere ("No entries match.", "No contacts yet.", "Coming soon: …"), no exclamation marks. Theme choice persists across reloads and **System follows the device** (verified: emulating `prefers-color-scheme: dark` flips the app to `#04232E`, light flips it back).

## Spec mismatch

**None found.** The specifics it checked and that hold:

- **Journal** (`docs/specs/accounting.md` decision 15): newest first; Account select, From, To and Search all work and drive the query string (`?account=`, `?from=`, `?to=`, `?q=`); search matches document number (`INV-0010` → 2 entries) and counterparty (`Cedar` → 31); 50 entries a page behind **Load more** (50 → 100); empty filter result reads "No entries match."; every one of the 50 visible entries has equal debit and credit totals (checked programmatically, 0 mismatches); record links are right — invoice → its page, payment → its invoice's page, bill → its page, opening balance → Settings; account names → `/accounting/ledger/:key`; read-only (the only control is Load more).
- **Ledger** (decisions 11, 16): heading "Cash ledger" / "Receivable ledger"; twelve-month chart with the dashboard's tooltip ("May / Balance: $60,681.46"); lines oldest first with running balance; Load more 50 → 55 on cash; **the page's last line equals the balance route** — cash last line `$70,719.89` = `/api/accounting/balance?account=cash&on=2026-11-30` → `7071989` cents; receivable last line `$45,836.38` = `4583638` cents; **none of the four tabs carries `active` or `aria-current`** on either ledger (the Journal tab is marked on `/accounting/journal`, as it should be); second account reached by clicking **Receivable** in the Journal.
- **Bills tab** (`docs/specs/bills.md`): every bill number is a link to `/money/bills/:id`; Status filter divides the bills exactly — All 47 = Unpaid 3 + Overdue 3 + Paid 41; row actions present (View, Edit, Mark paid / Mark unpaid, Delete); the filter lives in `?status=`, so opening a bill from its number and going back leaves the same status view on screen (3 unpaid rows, select still "unpaid").
- **Bill page** (bills decision 7): supplier, number, dates, amounts before tax/tax/total, category, notes, **Added by** and **Last changed by**; Accounting panel holds exactly the entries the bill made (a paid bill shows both its bill entry and its paid entry), totals equal, and the panel has **no buttons, inputs or selects** — only account and record links.
- **Invoice page** (`docs/specs/invoices.md` line 8): the Accounting panel sits **below** Payments (`Payments` at offset 786, `Accounting` at 917), opens with the invoice's own entry, then **"Payment $7,185.75 on Sep 12, 2026"** with that payment's entry under it; no controls inside the panel.
- **Organization page** (`docs/specs/organizations.md` decision 2): Vantage Software's Bills panel sits below Contacts/Deals/Quotes, lists number, due date, total and status for all 14 bills, every number links to `/money/bills/:id` and opens that page (clicked through), and the page never names the area that made the panel.
- **Report pages** (`accounting.md` decision 11): each says plainly what it will show — "the revenue and the expenses over a period, and the profit between them"; "what the business owns and what it owes on a chosen day — cash and what customers owe against what is owed to suppliers and tax, with the owner's equity and the profit made so far"; "what customers owe the business and what the business owes its suppliers, each by how late" — in a plain panel with no colour of its own, light and dark.

*Note on the screenshots, as it reported them: the capture pipeline occasionally returned a stale frame, so a few screenshots were retaken after a full page load; where a shot could not be confirmed visually it verified the page through the DOM and computed styles instead.*

## Page status

- **Sign-in** — clean. `.playwright-mcp/sign-in.png`
- **`/accounting/journal`** — clean (filters, search, empty state, Load more, equal totals all correct, light + dark). `.playwright-mcp/journal-light.png`, `.playwright-mcp/journal-light-top.png`, `.playwright-mcp/journal-empty.png`, `.playwright-mcp/journal-dark.png`, `.playwright-mcp/journal-dark-full.png`
- **`/accounting/ledger/cash`** — one minor defect: last month label clipped (above); heading, chart, oldest-first running balances, Load more, balance-route match and no active tab all correct, light + dark. `.playwright-mcp/ledger-cash-light.png`, `.playwright-mcp/ledger-cash-dark.png`, `.playwright-mcp/ledger-chart-ticks.png`
- **`/accounting/ledger/receivable`** — same clipped label; otherwise clean (23 lines, no Load more needed, balance matches, no active tab, light + dark). `.playwright-mcp/ledger-receable-light.png`, `.playwright-mcp/ledger-receivable-dark.png`
- **`/money/bills`** — clean (number links, status filter with view preserved on back, all row actions, light + dark). `.playwright-mcp/bills-light.png`, `.playwright-mcp/bills-dark.png`
- **`/money/bills/:id`** — clean (details, who added/changed it, read-only Accounting panel, light + dark). `.playwright-mcp/bill-detail-light.png`, `.playwright-mcp/bill-detail-dark.png`
- **`/money/invoices/:id`** — clean (panel below payments with per-payment heading, light + dark). `.playwright-mcp/invoice-detail-light.png`, `.playwright-mcp/invoice-detail-dark.png`
- **`/organizations/:id`** — clean (bills panel with linking numbers, light + dark). `.playwright-mcp/organization-supplier-light.png`, `.playwright-mcp/organization-supplier-dark.png`
- **`/accounting/profit-and-loss`** — clean. `.playwright-mcp/report-profit-and-loss-light.png`
- **`/accounting/balance-sheet`** — clean. `.playwright-mcp/report-balance-sheet-light.png`
- **`/accounting/aged-balances`** — clean. `.playwright-mcp/report-aged-balances-light.png`, `.playwright-mcp/report-aged-balances-dark.png`

## After the report

The one Broken finding is this change's and is fixed: a category label sits centred on its tick, so half of the last month's label hangs past the plot's right edge and the Recharts SVG, which is `overflow: hidden`, was cutting it off. The ledger chart's right margin is now 16px instead of 8px — the plot's right edge moves in by 8px and the label's half sits inside the SVG with 4.3px to spare. Re-measured on the running copy after the change, on both ledgers and in both themes: last tick ("Nov") right edge **1151.7** against an SVG right edge of **1156**, `clipped: false` (it was 1159.7 against 1156). Nothing else on the chart moved — the line, the tokens, the tooltip and the twelve labels are as they were.

`e2e/accounting.spec.ts`'s ledger walk now measures the same thing in the browser, so the label cannot be cut again without CI seeing it: the last x-axis label's right edge must be at or inside the SVG's.

**Check after the fix:** `npm run check:quick` exits 0 — 1124 unit tests (490 backend, 599 frontend, 35 script), backend coverage 98.33%, frontend 92.87% statements / 88.02% branches / 92.64% functions / 92.87% lines, gitleaks clean, Prettier/ESLint (the one pre-existing `DataTable.tsx` warning)/ruff/`ty` clean.
