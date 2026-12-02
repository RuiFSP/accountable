# Plan: the journal

Based on `docs/changes/journal/intent.md` (the bar, with its eleven decisions) and `docs/spec.md` with `docs/specs/accounting.md`, `design.md`, `bills.md`, `invoices.md`, `money.md`, `organizations.md`, `sign-in.md` and `look-and-feel.md` (the product) — the area files were updated ahead of this plan, spec first. The intent wins over the spec and the spec wins over this plan; if the build shows the spec is wrong, fix the spec in the same change and say so in `docs/STATUS.md`. No new dependencies: Recharts, React Query, TanStack Table, the tokens and the shared components are all here, and nothing stores anything new — no schema, no migration, no seed edit, the books already carry every entry. Shared machinery is reused as it stands: `books.py`'s chart and reads, `months.py`'s twelve buckets, `read_or_404` for the bill, `DataTable`'s `onOpen` as the invoices table uses it, `TOOLTIP_STYLE` and `chart-box` from the dashboard's charts, `.panel` / `.tabs` / `.page-title`, and the React Query rules from `AGENTS.md` (every write invalidates the queries its result changes).

## Files that change

### What the sides agree on

- **One read, entry level.** `GET /api/accounting/entries` answers with entries, each carrying all of its lines, so an entry's two totals are shown equal under every filter. Optional: `account` (an entry with a line on it), `record_kind` + `record_id` (both or neither; exactly that record's entries), `from` and `to` (an entry dated in the range), `q`, `limit` (default 50) and `offset` (default 0), and `order` (`new`, the default, or `old`). With no parameters it is every entry, newest first. Rows are ordered by date then entry id in the direction asked for; a page returns up to `limit` entries and a `has_more` flag (ask for one more than you return), so Load more appends without repeating or skipping. An unknown account is still `Unknown account "x".` and `from` after `to` still the same 400, even though both are now optional; an unknown `record_kind` is a 400 in the same plain sentence, and a record that made no entries answers with an empty list.
- **Each entry's reply**: `entry_id`, `entry_date`, `event`, `record_kind`, `record_id`, `reverses_entry_id`, `reversed_by` (the entry that cancels this one, when there is one), `created_by`, `debit_total_cents` and `credit_total_cents` (equal), `description`, `document_number`, `record_label` and `record_path`, and `lines` — each with its `account`, `debit_cents` or `credit_cents`, and, when an account was asked for, that line's `running_balance_cents` in the account's own direction.
- **Description, number and link are read, never stored.** Built from the source record at request time in SQL, not in Python per row: an invoice's number and its organization's name, a bill's number and its supplier's name, a payment's reference against its invoice's number and organization, the company settings with neither (its description is the opening balance). `q` matches the description or the document number, ignoring case, the same on SQLite and Postgres. `record_label` and `record_path` are built in the same pass — invoice `/money/invoices/{id}`, payment the invoice it paid, bill `/money/bills/{id}`, settings `/settings` — so the three pages that link agree and no page joins a record itself.
- **The ledger is the account's own lines.** Asked with `account` and `order=old`, the read returns the account's lines oldest first, each inside its whole entry, with the running balance counting every line dated on or before it — the balance route's arithmetic, so the last line is that account's balance in the books (criterion 3).
- **The panel asks once per record.** `record_kind` + `record_id` means exactly that record's entries; the invoice's panel fires one query for the invoice and one per payment under it (the payments it already has), keyed `["entries", kind, id]`, and a write invalidates the whole `["entries"]` prefix.
- **Filters live in the location.** The Journal's account, dates and search are the query string (`?account=&from=&to=&q=`), driven from `useSearchParams` rather than seeded once, so refresh, back, a link in from a panel and the same address re-visited all work (AGENTS, URL state).
- **The chart is the months figure.** The ledger's chart reads `/api/accounting/months?account=…` with its existing twelve-month default: one Sea Green line of the balance at each month's end, `TOOLTIP_STYLE`, the tokens, `role="status"` on the tooltip, light and dark (look-and-feel decision 30).
- **The twelve names** — Cash, Receivable, Payable, Tax payable, Owner's equity, Revenue, Software, Contractors, Travel, Office, Marketing, Other — live in one place on the frontend, so the filter, the Journal, the ledger heading and every account link say the same thing and never show a key like `expense_software`.

### Backend — edited

- `backend/app/books.py` — the entries read to the contract above: entry-level grouping, the account / record / date / search filters, `q` matching built in SQL through joins to the four source tables (one query per page, never one per row), the running balance for the account's lines, `reversed_by` from the entries that name this one, the record label and path, and the two paging flags. The balance, month totals and the chart reads stay as they are.
- `backend/app/routes/accounting.py` — the entries route's parameters, defaults and refusals (`account` and the dates optional, `record_kind` + `record_id` both or neither, `order`, `limit`/`offset`); `/balance` and `/months` untouched.
- `backend/app/routes/bills.py` — `GET /bills/{id}` through `read_or_404`, the bill as the list's rows carry it, with who added and last changed it.
- `backend/tests/test_accounting.py`, `backend/tests/test_bills.py` — the Proof below. The two existing sweeps over `entries` (unknown account, `from` after `to`) keep passing as they are, since both refusals stand.

### Backend — untouched

- `backend/app/db.py` and `backend/migrations/` — nothing new is stored; the description is read from the record, the running balance is computed.
- `backend/app/seed.py`, `routes/invoices.py`, `routes/company_settings.py`, `routes/accounting.py`'s other two routes, `cashflow.py`, `stats.py`, the PDFs — this change posts and writes nothing.
- `backend/tests/test_books_checks.py` (frozen), `test_books.py`, `test_seed.py`, `test_migrations.py`, `test_reset.py`, `test_every_route.py` (the sweep picks the new bill route up by itself) and every other suite — all must still pass unchanged.

### Frontend — new

- `frontend/src/api/accounting.ts` + `api/accounting.test.ts` — the entries and months reads, in the shape `invoices.ts` and `quotes.ts` use, with the query strings the three pages ask for.
- `frontend/src/lib/accounts.ts` + its test — the twelve keys and their names, one map.
- `frontend/src/components/AccountingPanel.tsx` + `AccountingPanel.test.tsx` — the panel and the entry rows the Journal shares: date, description, one row per line with the account (a link to its ledger), the debit and the credit in their own columns, the entry's two totals at its foot, `reverses_entry_id` as "reversal of" and `reversed_by` as "reversed", the record as its `record_label` link, `created_by`, nothing editable.
- `frontend/src/pages/accounting/Ledger.tsx` + `Ledger.test.tsx` — the account's heading, the chart above, the lines oldest first with their running balance, Load more, and the server's sentence when the account key is unknown.
- `frontend/src/pages/money/Bill.tsx` + `Bill.test.tsx` — the bill, its attribution and its Accounting panel, under Money's shell.

### Frontend — edited

- `frontend/src/pages/accounting/Journal.tsx` — the placeholder becomes the page: filters in the search params (account select from `lib/accounts.ts`, the two dates, the search box), the entries newest first through the shared rows, Load more, an empty line when a filter finds nothing.
- `frontend/src/api/client.ts` — `api.bills.get`, the one line the build added beside the list read: `get: (id: number) => request<Bill>(\`/api/bills/${id}\`)`, so the bill's page reads its own record through the client.
- `frontend/src/routes.tsx` — `/money/bills/:id` beside the invoice page, and `/accounting/ledger/:account` before the section's unknown-sub-path redirect (so `/accounting/ledger` with no key still lands on Profit and loss).
- `frontend/src/pages/money/Invoice.tsx` — the Accounting panel below its payments, one query per source; `refresh()` also invalidates the `["entries"]` prefix, so recording or deleting a payment and voiding settle on the server's copy (AGENTS, every write).
- `frontend/src/pages/money/BillsTab.tsx` — `onOpen` to the bill's page the way the invoices table has it, the bill number as the link the spec asks for (bills decision 7), its status view in `?status=` so back from a bill's page finds it again, and its mark paid, mark unpaid, edit and delete paths invalidate `["entries"]` too.
- `frontend/src/pages/money/OrganizationBills.tsx` — the supplier's number links to the bill's page.
- `frontend/src/components/DataTable.tsx` — two optional props, `filterValues` and `onFilterChange`, so a page can keep its filters in the URL; without them the table keeps them itself, exactly as before. Added by the build: the bills tab's status view has to survive back from a bill's page (AGENTS, URL state), and no other table passes them.
- `frontend/src/lib/charts.ts` — `ledgerRows` beside `cashFlowRows`, over the existing `TOOLTIP_STYLE`.
- `frontend/src/styles/brand.css` — only what the walk finds missing: the journal's filters and entry rows — one row of filters, the entry head, the totals rule and the money columns' headers over their figures — on the existing `.panel`, `.tabs` and `.chart-box` classes.
- `frontend/src/pages/accounting/Accounting.test.tsx` (the three placeholders keep their lines and their no-request test; the Journal case leaves it), `pages/money/Invoice.test.tsx`, `BillsTab.test.tsx`, `OrganizationBills.test.tsx` and `routes.extra.test.tsx` as the walk shows.

### End-to-end

- `e2e/accounting.spec.ts` — rewritten from the placeholder walk to the real one: the three placeholders still say their lines; the Journal on the sample data lists entries newest first with the two columns and equal totals, the account filter, the dates and the search each find the right entries, Load more appends, and an entry's link opens its record; an account click opens the ledger with its chart and lines, the last line equal to `/api/accounting/balance?account=…` for the same day; no console errors.
- `e2e/invoices.spec.ts` — the invoice's panel shows its issue entry and each payment's entries, and recording a payment grows it (criteria 2 and the invalidation rule).
- `e2e/bills.spec.ts` — the bill's number opens its page with its panel; back returns to the tab with its status filter intact; row actions unchanged.
- `e2e/menu.spec.ts` — the theme sweep's path list gains `/accounting/ledger/cash` and `/money/bills/1`.
- `e2e/security.spec.ts` — `/api/accounting/entries` and `GET /api/bills/1` join the sample that refuses without a token.

### Docs

- `docs/STATUS.md` — what lands in each phase and the check result.
- `docs/specs/*` — already updated ahead of the plan; the build keeps them true, and any correction goes in `STATUS.md`.
- `docs/changes/journal/plan.md` — only if the build moves the plan.

### Untouched

- `backend/app/books.py`'s posting, reversal, balance and month code, `test_books_checks.py` (frozen), `cashflow.py`, `stats.py`.
- `frontend/src/components/CashFlowChart.tsx`, `pages/Dashboard.tsx`, `pages/Money.tsx`, `pages/money/Quote*` and `InvoicesTab.tsx` — the panel is new UI beside them, not inside them.
- `package.json`, `pyproject.toml`, `uv.lock`, `scripts/` — no new dependency and no new script.

## Order of work

### Phase 1 — The read and the bill's route

1. `books.py`: the entries read to the contract — entry grouping, the four filters, the SQL-built description, number, label and path, `reversed_by`, the account's running balance, `limit`/`offset`/`order`.
2. `routes/accounting.py`: the parameters and their refusals, keeping the unknown-account and `from`-after-`to` messages the tests already pin; `routes/bills.py`: `GET /bills/{id}`.
3. `test_accounting.py` and `test_bills.py` to the Proof below.

Done when: every entry read with no parameters is every entry newest first; the account filter returns whole entries with equal totals; `q` finds by description or number, matched in SQL through `ilike` so SQLite and Postgres answer the same (the suite runs SQLite); a ledger's last line equals the balance route's figure; the bill route answers with the attribution and 404s an unknown id; the rest of the backend suite is untouched and green.

### Phase 2 — The shared pieces

1. `api/accounting.ts` with its test; `lib/accounts.ts` with its test pinning all twelve names.
2. `AccountingPanel.tsx` and its entry rows with their test: columns, totals, both reversal marks, the account and record links, read only.

Done when: Vitest is green with the panel rendering an entry from each record kind, and no page has changed yet.

### Phase 3 — The Journal and the ledger

1. `Journal.tsx` rebuilt on the location's query string, its filters and Load more; `Journal.test.tsx`.
2. `Ledger.tsx` with `ledgerRows`' chart, the lines and their running balance; `Ledger.test.tsx`.
3. `routes.tsx`: the two addresses; `Accounting.test.tsx` cut back to the three placeholders.

Done when: `/accounting/journal` lists entries and filters from the URL — the same address with different parameters re-runs the read without a reload — the ledger loads from an account link, and the three placeholders still say what's coming without a request.

### Phase 4 — The record pages

1. `Invoice.tsx`: the panel below its payments, one query per source, `refresh()` invalidating `["entries"]`.
2. `Bill.tsx` under Money's shell; `BillsTab.tsx` opening it; `OrganizationBills.tsx` linking it; both tabs' writes invalidating `["entries"]`.
3. `Invoice.test.tsx`, `BillsTab.test.tsx`, `OrganizationBills.test.tsx`, `Bill.test.tsx`.

Done when: the invoice, the payment and the bill each show exactly their own entries, a payment's growing the panel at once after Record payment, and a refused or no-op save leaving the panel showing what the server stored.

### Phase 5 — Build

1. Write the end-to-end walks and make the count edits (`accounting`, `invoices`, `bills`, `menu`, `security`).
2. Run `npm run check:quick` on this machine — every gate but the end-to-end and speed runs, which CI's `npm run check` and the lead's own machine take.
3. Walk the criteria in the browser on a fresh sample: the Journal full and filtered (criteria 4), three ledgers with their chart and a last line read against `/api/accounting/balance?account=…` (criterion 3), an invoice with payments and a paid bill showing their panels with reversals marked (criterion 2), the panels still right after a payment, a mark paid and a delete (the invalidation rule), light and dark on the Journal, a ledger and the bill page with no console errors, and criterion 5 — the sample's Journal, ledgers and panels all full. Time every unit test, old and new: each stays under a second.
4. Update `docs/STATUS.md` with the result and any spec correction the build needed.

Done when: `npm run check:quick` passes with the new tests in, and criteria 1–5 hold. ui-check, the review and `docs/IMPROVE.md` come after this plan, not inside it.

## Risks

Most damaging first.

1. **A panel settles on the old reply.** Record a payment, mark a bill paid, void an invoice, delete a payment — and the entries query is left showing what was there before. This has broken this codebase twice (AGENTS, *Every write settles on the server's copy*), and the panel is three queries wide now. Mitigation: one `["entries"]` prefix key, invalidated by every write that moves entries — `Invoice.tsx`'s `refresh()` and the Bills tab's four actions — and the tests cover the changed path *and* the no-op save, which still shows the server's copy. Phase 4.
2. **The account filter returns lines, and entries stop balancing.** Filter the Journal by an account and show only the line on it, and an issue entry shows one leg with one total — against the intent's two-column rule and accounting decision 13. Mitigation: the read is entry-level and the account only selects which entries come back; `test_accounting.py` filters a three-line issue entry and asserts all three lines are present with equal totals; the line-level view belongs to the ledger alone. Phase 1.
3. **The running balance ends somewhere else than the books.** Off by one on the line itself, entries dated before the page's window, two entries on one day ordered by id, a reversal mid-list — and criterion 3 fails on the page the user sees. Mitigation: the balance is computed over the account's lines in date-then-id order up to and including each line, in the account's own direction, in the same query as the page; tests end the list at the balance route's figure with entries before the range and a reversal in the middle, and re-run the assertion after Load more appends. Phase 1 and 3.
4. **`q` filters after the page is chosen.** Descriptions built in Python per row would search only the page in hand — wrong results, wrong paging, and one query per entry. Mitigation: the description, number, label and path are built in SQL through joins to the four source tables, so the `WHERE` and the page come from the same rows in one query; a test searches across the boundary of two pages and gets every match exactly once. Phase 1.
5. **The Journal's filters are seeded once.** The query string can change while the page stays mounted — the panel's account link that comes back to the Journal, a second visit to the same address with a different search — and filters that were read on arrival would ignore it (AGENTS, URL state; the MVP's New deal bug). Mitigation: the filters are the location, through `useSearchParams`, and the test drives two different query strings at one mounted route. Phase 3.
6. **The entries contract change breaks the old readers.** `account` becomes optional and the twelve-month default goes, while the unknown-account and reversed-range refusals must survive. Mitigation: `test_accounting.py` keeps both sweeps as they are (they pass `account` explicitly), gains the no-parameter case, and `/months` keeps its default so the cash-flow tests never see the change; `/balance` and `/months` are not touched at all. Phase 1.
7. **The bill page breaks the table.** The bills table has row actions, `bills.spec.ts` works rows by their number, and the organization's panel is a list. Mitigation: `onOpen` exactly as the invoices table uses it — its own affordance, never a row-wide click over the buttons — the organization's number becomes the link and nothing else moves, an unknown id shows `read_or_404`'s sentence, and the e2e walk clicks a number, then back, then Mark paid. Phase 4 and 5.
8. **The chart drifts from the dashboard's.** A raw color on the dot or cursor, a tooltip that isn't announced, or Coral where decision 30 says Sea Green — all three are what the ui-check caught on the cash flow chart. Mitigation: `TOOLTIP_STYLE`, the `--color-*` tokens only, `role="status" aria-live` on the tooltip, Sea Green on the line, asserted in `Ledger.test.tsx` and looked at in both themes in the walk. Phase 3 and 5.
9. **The pages get slow with every entry.** The Journal over the whole sample, a ledger recomputing its balance per line, a panel per payment — any per-row query or unbounded read shows up as seconds on CI's slower machine. Mitigation: one query per page with `limit` at 50 and `has_more`, the running balance computed inside that query, the panel one query per record it already has, frontend tests on mocked fetch with no server; the walk times every unit test against the intent's second. Phase 1, 5.
10. **Stale placeholders.** `Accounting.test.tsx`'s "makes no request of its own" and its Journal copy, and `e2e/accounting.spec.ts`'s placeholder lines, both describe a Journal that no longer exists. Mitigation: both are enumerated above — the test keeps the three pages that still make no request, the spec file is rewritten rather than extended. Phase 3, 5.
11. **An account key reaches the screen as a key.** No name map exists anywhere, so `expense_contractors` in a heading or a filter is what a first draft would show. Mitigation: one `lib/accounts.ts` with the twelve names from accounting decision 1, used by the filter, the Journal's column, the ledger's heading and every link, with a test pinning all twelve. Phase 2.
12. **Coverage falls under 80%, or a new test breaks the one-second rule.** Every new file above has its test beside it; the backend cases run on the existing fixtures with no extra seed, the frontend cases mock fetch, and nothing sleeps or starts a server. `npm run check:quick` fails the run otherwise. Phase 5.

## Proof

`npm run check:quick` runs everything below except the end-to-end walk, which CI's `npm run check` and the lead's machine run; it fails if any of it fails. The five criteria map to the tests that prove them:

1. **`npm run check passes`.** The whole suite — Prettier, ESLint, ruff, complexity, `tsc`, `ty`, gitleaks and both unit suites with 80% coverage — new tests included.
2. **The Accounting panel on an invoice, a payment or a bill shows exactly the entries it made, reversals included.** `test_accounting.py`'s record filter for each of the four kinds; `AccountingPanel.test.tsx`, `Invoice.test.tsx` and `Bill.test.tsx` for the three panels and their per-payment queries; `invoices.spec.ts` in the browser, including the panel after Record payment.
3. **Each ledger's running balance ends at the account's balance in the books.** `test_accounting.py` ends the list at `/api/accounting/balance` for the same day with earlier entries and a reversal in the list; `Ledger.test.tsx` puts the last row on screen after Load more; `accounting.spec.ts` reads the page's last line against the balance route's reply, and the Phase 5 walk repeats it for three accounts by hand.
4. **The filters and search find the right entries.** `test_accounting.py` pins the account, date and `q` matches and refusals on SQLite, the only database the suite runs (design.md); the matching is `ilike`, so Postgres answers the same by construction rather than by a test. `Journal.test.tsx` pins the query string driving the request and two different query strings at one mounted route; `accounting.spec.ts` filters and searches on the sample and gets the expected entries.
5. **On a fresh copy the Journal, the ledgers and the panels are full.** The Phase 5 walk on a fresh sample: the Journal with its entries, three ledgers with a line for each account that moved, an issued invoice with payments and a paid bill each showing their entries — and the seed's counts are already pinned by `test_seed.py`, so "full" is the same data everywhere.

### Unit — backend (pytest)

- `test_accounting.py` — no parameters: every entry, newest first, whole entries with all their lines and equal totals; `account` optional but an unknown one still `Unknown account "bank".`, and the filter returns the entries touching it with every line intact; `record_kind` + `record_id` return exactly that record's entries for an invoice, a payment, a bill and the settings, a draft invoice's answer is empty, an unknown kind is refused and a record id that exists with no entries is an empty list; `from` after `to` still the same 400; `q` matches the description and the document number ignoring case and misses a non-match, and pages over its matches across a page boundary without losing or repeating one — on SQLite, the only database the suite runs, through `ilike`, so Postgres answers the same by construction; `limit`/`offset` page with `has_more` and no repeats or gaps in either order; each entry carries `reversed_by` beside `reverses_entry_id`, both marks on a reversed pair; every entry carries its record's label and path (invoice `/money/invoices/{id}`, payment the invoice it paid, bill `/money/bills/{id}`, settings `/settings`); asked with `account` and `order=old`, the lines run oldest first with a running balance ending at `/api/accounting/balance` for that account on the same day, counting entries before any window and a reversal in the middle.
- `test_bills.py` — `GET /api/bills/{id}` returns the bill as the list's rows carry it with `created_by` and `updated_by`, an unknown id is a 404 naming it, and the reply never posts anything (the books' counts around it are unchanged).
- Unchanged and still running: `test_books_checks.py` (frozen), `test_books.py`, `test_seed.py`, `test_every_route.py` (its sweep collects the new bill route), `test_bills.py`'s existing cases, `test_invoices.py`, `test_payments.py`, `test_months.py`, `test_cashflow.py`, `test_dashboard.py`, `test_reset.py`, `test_migrations.py`.

### Unit — frontend (Vitest)

- `components/AccountingPanel.test.tsx` — one entry's lines in two columns with its totals equal at the foot; a reversal marked as cancelling its entry and the cancelled one marked reversed; each account a link to its ledger and the record a link to its path; no control on the page that would change an entry.
- `pages/accounting/Journal.test.tsx` — the URL's account, dates and search drive the request; two different query strings at one mounted route re-run it; entries come back newest first; Load more appends the next page without repeating a row; a filter that finds nothing says so plainly.
- `pages/accounting/Ledger.test.tsx` — the chart asks for the account's months and draws them with the dashboard's tooltip styling on the tokens; the lines come back oldest first with their running balance and Load more appends; an unknown account key shows the server's sentence; the heading names the account from `lib/accounts.ts`.
- `pages/money/Bill.test.tsx` — the bill's details and both attribution lines, its panel with its entries, and an unknown id's message.
- `pages/money/Invoice.test.tsx` — the panel below the payments with the invoice's and each payment's entries under two query keys; a save that changes nothing leaves the panel showing the server's reply.
- `pages/money/BillsTab.test.tsx`, `OrganizationBills.test.tsx` — the number opens `/money/bills/{id}` while Mark paid, Edit and Delete still act, and the supplier's panel links the same way.
- `pages/accounting/Accounting.test.tsx` — the four tab links and the unknown sub-path stay; the three placeholders still say their lines and make no request; the Journal is no longer in that list.
- `lib/accounts.test.ts` — all twelve keys and names, no key left as its own label; `api/accounting.test.ts` — the query strings the three pages ask for.

### End-to-end (Playwright, `e2e/`)

- `accounting.spec.ts` — the three placeholders keep their lines; on the sample the Journal lists entries newest first with the debit and credit columns and equal totals; the account filter, the two dates and the search each narrow it to the right entries; Load more adds rows; an entry's link opens its invoice or bill; clicking an account opens its ledger with the chart, its lines oldest first and its last line equal to the balance route's reply for that day; no console errors.
- `invoices.spec.ts` — the invoice's panel shows its issue entry and each payment's entries; recording a payment adds its entry to the panel at once (criteria 2 and the invalidation rule).
- `bills.spec.ts` — the bill's number opens its page with its panel, back returns to the tab with its status filter intact, and the row's Mark paid still works.
- `menu.spec.ts` — the theme sweep walks the Journal, the ledger and the bill page in both modes with no console errors.
- `security.spec.ts` — `/api/accounting/entries` and `GET /api/bills/1` refuse without a token.
- The existing specs — startup, crud, contacts, pipeline, activities, dashboard, products, quotes, payments, search, settings, sign-in, menu, screenshots, readme-shots — still pass untouched.
