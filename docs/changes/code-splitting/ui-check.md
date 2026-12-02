# UI check — code splitting (2026-12-02)

A read-only browser pass over the running app, following `.opencode/agents/ui-check.md`, on
`npm run dev` as it stood (frontend :5173, API :8000) — no server or file change. Signed out
first: the sign-in screen showed the four made-up teammates (three named, the fourth by email
alone, as the sample has it), then Alex Rivera was chosen with a click. Viewport 1440×900, with
a 1024×768 pass for the laptop rule. Every route in `frontend/src/routes.tsx` was walked, in
light and in dark, judged against the `brand` skill, `docs/spec.md`, `docs/specs/design.md`
(Loading bullet), `docs/specs/look-and-feel.md` (design and decisions 11, 18, 29, 31–34) and
`docs/specs/sign-in.md`. Console and network were read after each group of pages.

## Findings

**Broken: none.** Every route loaded with its data — the eight sections, both redirects
(`/nowhere` → `/`, `/accounting` → `/accounting/profit-and-loss`), the detail pages reached
from their lists, the money and accounting tabs, both reports' drill-down surfaces, Settings.
The deal and organization pages render their panels through the new lazy wrappers (Quotes and
Invoices on the deal, Quotes on the organization). A cold client-side hop (top-bar Accounting
from the dashboard) and back/forward across boundaries both land correctly. **0 console errors
and 0 warnings** for the whole session (only React's DevTools info line), and **0 failed
requests**, API and static alike — read from `browser_console_messages` and
`browser_network_requests` after each group and at the end.

**Off-brand: none found.** Instrument Sans for text and headings, Instrument Serif on the
accent subtitles and the quote's title, JetBrains Mono on every figure; the brand palette only —
stage colours in decision 29's order (New quiet, then Marigold, Coral, Cerulean, Sea Green,
Raspberry), the aging ramp of decision 32, the balance sheet's six marks of decision 33, the
profit and loss chart's Sea Green revenue over Coral profit of decision 31, bill-category dots
of decision 21; white rounded panels on `#F0F4F5` in light and black panels on `#04232E` in
dark (both read back from computed style), no outlines, no one-edge borders, no gradients;
neutral copy throughout with money always in its currency.

**Spec mismatch: none.** The wait itself — this change's own rule, look-and-feel decision 34
and design.md's Loading bullet — was captured directly: with the money section's module held
back by a browser-side route delay (no server change), the main area showed exactly
`Loading…` in the muted tone while the top bar, nav, search and menu stayed on screen, nothing
else moved, and no spinner or skeleton appeared; the line is gone and the Quotes heading is in
its place once the section arrives. The same state in dark shows the line in the quiet tone on
the dark page. Signed out, the sign-in screen appears with no `Loading…` line anywhere, so no
section's code started (criterion 4's screen). The theme lives only in the menu under the
initials — Settings, Light (pressed), Dark, System, Sign out, no switch in the top bar —
applies at once, survives a reload, and System followed the emulated device both ways
(decision 11). At 1024×768 the page never scrolls sideways (`scrollWidth` 1024 = viewport) and
the search box keeps 135px, over decision 18's 100px floor.

One line in this run's log is the check's own doing, not the app's: `route.continue: Route is
already handled!` came from the delay script releasing the held module; the page's console
stayed at zero errors and zero warnings through it.

No finding to fix: this change caused none.

## One line per page

| Page | Status | Screenshot |
|---|---|---|
| Sign-in (signed out, four teammates) | Clean | `.playwright-mcp/sign-in.png` |
| Loading line, light — shell intact, main shows the line | Clean | `.playwright-mcp/loading-line.png` |
| Loading line, dark — same state in dark | Clean | `.playwright-mcp/loading-line-dark.png` |
| Dashboard `/` | Clean | `.playwright-mcp/dashboard.png` |
| Dashboard, dark | Clean | `.playwright-mcp/dashboard-dark.png` |
| Dashboard at 1024×768 | Clean — no sideways scroll | `.playwright-mcp/dashboard-1024.png` |
| Organizations `/organizations` | Clean | `.playwright-mcp/organizations.png` |
| Organization `/organizations/1` (quotes panel) | Clean | `.playwright-mcp/organization.png` |
| Contacts `/contacts` | Clean | `.playwright-mcp/contacts.png` |
| Contact `/contacts/1` | Clean | `.playwright-mcp/contact.png` |
| Deals `/deals` | Clean | `.playwright-mcp/deals.png` |
| Deal `/deals/1` (quotes + invoices panels) | Clean | `.playwright-mcp/deal.png` |
| Deal, dark (both panels) | Clean | `.playwright-mcp/deal-dark.png` |
| Products `/products` | Clean | `.playwright-mcp/products.png` |
| Pipeline `/pipeline` | Clean | `.playwright-mcp/pipeline.png` |
| Pipeline, dark | Clean | `.playwright-mcp/pipeline-dark.png` |
| Money — Quotes `/money` → `/money/quotes` | Clean | `.playwright-mcp/money-quotes.png` |
| Money — Quotes, dark | Clean | `.playwright-mcp/money-quotes-dark.png` |
| Money — Invoices `/money/invoices` | Clean | `.playwright-mcp/money-invoices.png` |
| Money — Bills `/money/bills` | Clean | `.playwright-mcp/money-bills.png` |
| Quote `/money/quotes/1` | Clean | `.playwright-mcp/quote.png` |
| Invoice `/money/invoices/1` | Clean | `.playwright-mcp/invoice.png` |
| Bill `/money/bills/1` (accounting panel) | Clean | `.playwright-mcp/bill.png` |
| Accounting — Profit and loss `/accounting` → `/accounting/profit-and-loss` | Clean | `.playwright-mcp/accounting-profit-and-loss.png` |
| Profit and loss, dark | Clean | `.playwright-mcp/accounting-profit-and-loss-dark.png` |
| Balance sheet `/accounting/balance-sheet` | Clean | `.playwright-mcp/accounting-balance-sheet.png` |
| Journal `/accounting/journal` | Clean | `.playwright-mcp/accounting-journal.png` |
| Aged balances `/accounting/aged-balances` | Clean | `.playwright-mcp/accounting-aged-balances.png` |
| Ledger `/accounting/ledger/cash` | Clean | `.playwright-mcp/accounting-ledger.png` |
| Settings `/settings` | Clean | `.playwright-mcp/settings.png` |
| Settings, dark | Clean | `.playwright-mcp/settings-dark.png` |
| Unknown path `/nowhere` → `/` | Clean — redirects to the dashboard | (dashboard.png above) |

All screenshots are in `.playwright-mcp/` (git-ignored). Theme state was returned to Light
before finishing.
