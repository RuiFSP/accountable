# Intent: the journal

## Problem

The books are hidden. Nobody can see the entries an invoice or a bill made, or follow an account's balance over time.

## Proposed outcome

Every invoice, payment and bill shows an Accounting panel with the entries it made: each line's account, debit and credit, with reversals marked. The Journal page under Accounting lists every entry, newest first, with filters for the account and the dates, and a search by description or document number, each entry linking to the record it came from. Clicking an account anywhere opens its ledger: a chart of its balance over the last 12 months, and every line that touched it with a running balance.

## Constraints

- Everything here is read only. Entries can't be changed from these pages.
- Debits and credits are shown the way an accountant expects: in two columns, with each entry's totals equal.
- The Journal and each ledger stay quick with every entry in the sample data, and load more as you scroll or page.
- The chart matches the dashboard's other charts: the same chart library, the brand's colors in light and dark mode, and the same tooltips.
- Every unit test, old and new, runs in under a second on this computer, because CI runs on a much slower machine.
- No new dependencies unless the plan makes the case for one.

## Not in this change

- Entering or editing journal entries.
- Exporting the journal.

## Success criteria

1. npm run check passes.
2. The Accounting panel on an invoice, a payment or a bill shows exactly the entries it made, reversals included.
3. Each ledger's running balance ends at the account's balance in the books.
4. The filters and search find the right entries.
5. On a fresh copy with the sample data, the Journal, the ledgers and the panels are full and look like they belong in the app.

## Decisions

- A bill has no detail page today (`bills.md` decision 7), so this change gives it one: `/money/bills/:id`, opened from a row in the Bills tab, read-only, carrying the bill and its Accounting panel behind a new `GET /api/bills/{id}` — and `bills.md` decision 7 is amended to say so, while marking paid, editing and deleting stay in the tab.
- A payment has no page of its own, so its entries appear inside the invoice's Accounting panel under the payment that made them, and a payment's entry links to that invoice's page; a company settings' entry links to `/settings`.
- Journal keeps its address at `/accounting/journal`, newest first; the ledger is a new page at `/accounting/ledger/:account` over the twelve fixed account keys, oldest first so the running balance adds down the page and its last line is the account's balance in the books. The other three tabs stay placeholders and stay out of scope as "reports beyond the dashboard", while `docs/spec.md` and `docs/specs/accounting.md` stop calling Journal a placeholder.
- Entries store no text of their own, so the description the panel and the Journal show and the document number the search matches are read from the source record when the request comes in — the invoice's number, the bill's number, the payment's reference and the counterparty's name — with the account, date and search filters all applied on the server; no new column and no backfill.
- Both pages take server-side pages of 50 entries behind a Load more button rather than infinite scroll, so the running balance and the totals stay the server's arithmetic and a test can count its rows; the ledger's twelve-month chart reads the existing `/api/accounting/months` route in Recharts on the brand's tokens — no new route and no new dependency.
- `docs/spec.md`'s out-of-scope list said "reports beyond the dashboard", which a built Journal no longer sits under: the line now names the three reports still to come — profit and loss, balance sheet and aged balances — so the spec describes the product after this change without contradicting itself.
- `/api/accounting/entries` as it stands requires an account and defaults to the last twelve months, neither of which can serve a Journal of every entry: `account` becomes optional, an absent date range means no filter (while `/api/accounting/months` keeps its twelve months, since the chart wants them), and the same read takes the source record, the search and the page size.
- The ledger's balance line is Sea Green, the color the dashboard's other single-series lines run, not the cash flow chart's Coral — that chart's balance is Coral only because money in and money out stand beside it, and one line on a chart of its own is not three things side by side; the tooltip is the dashboard's own.
- The Journal's filters live in its query string — `?account=&from=&to=&q=` — driven from the location rather than read once, so refresh, back, a link in from a panel and the same address re-visited all keep them (AGENTS, URL state).
- The account filter selects whole entries that touch the account, never a single line, so each entry's two totals stay equal under every filter (accounting decision 13); the account's own lines with their running balance are the ledger's, not the Journal's.
- An entry's reply carries its record's label and path beside the kind and id, built with the record at read time: a payment's id alone cannot name the invoice its link goes to, and one place building the links keeps the Journal, the panel and the ledger pointing at the same places.
