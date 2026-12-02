# UI check: the standing review nits

Run inline on 2026-12-02, browser only, no edits and no server changes, following `.opencode/agents/ui-check.md` with the `brand` skill and the area files `docs/specs/accounting.md`, `docs/specs/dashboard.md` and `docs/specs/look-and-feel.md` as the rules. Scope: the pages this change adds or changes — Dashboard, Profit and loss, Journal, Aged balances and Balance sheet — plus the sign-in screen and the theme menu, at 1280×800. Signed in by choosing Alex Rivera from the four made-up teammates. Light mode is the default and was restored at the end; dark was captured on all five pages through the menu under the initials. The other routes are untouched by this change and left to `e2e/`.

## Findings

### Broken

None. Every page loaded, every control did something obvious, no page code logged an error or a warning, and no content was missing or clipped on any of the five pages in either theme.

### Off-brand

None. Light pages sit on `#F0F4F5` with white rounded panels and no outline, dark on `#04232E` with black panels; ink is Midnight in light and Sea Mist in dark; money and dates are JetBrains Mono with the currency shown; headings and body are Instrument Sans and the section straplines Instrument Serif; copy is plain and neutral with no exclamation marks; no one-edge borders and no gradient fills anywhere. The aging ramp wears the same five tokens in ramp order on both pages that show it — the Aged balances strip's five dots and the dashboard's five fills were read from the DOM as `var(--color-cerulean)`, `var(--color-sea-green)`, `var(--color-marigold)`, `var(--color-coral)`, `var(--color-raspberry)` — and the balance sheet's six marks and the charts' series are look-and-feel decisions 31, 32 and 33 in both modes.

### Spec mismatch

None.

- Profit and loss opens on the current month with the forward arrow disabled, and `?kind=month&on=2099-05` opens on Dec 2026 with the arrow still disabled and the address left alone (accounting decision 20). The empty 2024 statement shows zeros with the margin as "—" and its dialog says "No entries in this period." (decision 20 and decision 27's default wording).
- The Journal's refused date range puts the route's own sentence — "The from date must be on or before the to date." — on the alert in the error tone, and the list runs newest first, fifty at a time, with each entry linked to its record and its two totals equal (decision 15).
- Aged balances' strip names and totals each bucket beside its dot, the list runs oldest money first with a totals row at the foot ($45,836.38, the dashboard's "Owed by customers"), a row expands in place to its open invoice linked to its record's page, the Suppliers side totals $5,821.20 — the dashboard's "Bills to pay" — and a day before the first entry says "No money is outstanding on this day." in one plain line (decisions 22 and 24).
- Balance sheet's two bars stand level at equal totals, "Both sides balance at $116,556.27." is said plainly, every Bill row in a figure's dialog opens `/money/bills/{id}` rather than the tab (nit 9), and the dialog is titled by the day (decision 27).
- The theme menu under the initials holds Settings, Light, Dark and System and Sign out with no toggle in the top bar; Dark applies at once, survives a reload, and System followed the device's emulated setting both ways (look-and-feel decision 11).

## Examined, not a finding

- The Balance sheet reads `?day=2026-02-15` (between two stops) and `?day=2025-06-01` (before the window) as today, leaving the address as written. `BalanceSheet.tsx` documents this: a stop's own day is used as it is and anything else reads as today, so the handle, the figures and the date always name the same day; decision 25 pins the slider's stops as the twelve month ends and today and pins no day outside them, and this change did not touch day handling.
- The Aged balances reads `?day=0001-12-02` as today: `isCalendarDay` rejects year 0001 because JavaScript maps years 0–99 into 1900–1999, which is `chosenDay`'s documented "malformed or in the future → today" path, and the field then shows the reply's day so the figures and the day agree (decision 22).
- The refused Journal read logs four 400s in the console — Chromium recording the fetch and React Query's retries of a request the page is meant to refuse — not a page error; every other page in both themes logged nothing at warning level or above.
- "No entries on this day." could not be reached in the browser: every slider stop on the sample holds entries for every figure, and a day outside the stops reads as today, so the balance sheet's empty line stays pinned by `BalanceSheet.test.tsx` ("shows the plain empty line when the figure has no entries"). Profit and loss's "No entries in this period." was reached and screenshotted.

## Status, one line per page

- **Sign-in** — clean: four teammates with initials and emails, one click in. `.playwright-mcp/sign-in.png`
- **Dashboard `/`** — clean, light and dark; five aging fills in ramp order, no console errors. `.playwright-mcp/dashboard.png`, `.playwright-mcp/dashboard-dark.png`
- **Profit and loss `/accounting/profit-and-loss`** — clean, light and dark; current period with the arrow disabled, the future URL clamped, the empty period's zeros and default dialog wording, the figure's dialog linked to its invoice. `.playwright-mcp/profit-and-loss.png`, `.playwright-mcp/profit-and-loss-dark.png`, `.playwright-mcp/profit-and-loss-future-url.png`, `.playwright-mcp/profit-and-loss-empty-period.png`, `.playwright-mcp/profit-and-loss-entries.png`
- **Journal `/accounting/journal`** — clean, light and dark; fifty entries newest first, and the refused range's own sentence on the alert. `.playwright-mcp/journal.png`, `.playwright-mcp/journal-dark.png`, `.playwright-mcp/journal-refused.png`
- **Aged balances `/accounting/aged-balances`** — clean, light and dark; both sides, the strip's five dots on the ramp, a row opened to its invoice, the empty day's line. `.playwright-mcp/aged-balances.png`, `.playwright-mcp/aged-balances-dark.png`, `.playwright-mcp/aged-balances-suppliers.png`, `.playwright-mcp/aged-balances-row-open.png`, `.playwright-mcp/aged-balances-empty-day.png`
- **Balance sheet `/accounting/balance-sheet`** — clean, light and dark; level bars, both sides balance, bill rows opening the bill itself. `.playwright-mcp/balance-sheet.png`, `.playwright-mcp/balance-sheet-dark.png`, `.playwright-mcp/balance-sheet-entries.png`

No problem the check found was caused by this change, so there was nothing to fix; `npm run check:quick` was run again after this report and passes.
