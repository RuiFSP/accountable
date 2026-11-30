# Plan: the books

Based on `docs/changes/books/intent.md` (the bar, with its ten decisions) and `docs/spec.md` with `docs/specs/accounting.md`, `design.md`, `invoices.md`, `bills.md`, `company-settings.md`, `money.md`, `running.md` and `look-and-feel.md` (the product) — the area files were updated ahead of this plan, spec first. The intent wins over the spec and the spec wins over this plan; if the build shows the spec is wrong, fix the spec in the same change and say so in `docs/STATUS.md`. No new dependencies: the change is two tables, one posting module, one migration, one router, the hooks in the writes that already exist, and four placeholder pages. Shared machinery is reused as it stands — `records.py`'s stamps and `read_or_404`, `months.py`'s buckets for the default ranges, `bill_status`/`invoice_state` for what is owed, `cashflow.py` untouched, Money's shell and tab classes for the section, and the React Query rules from `AGENTS.md` (they barely apply: the four pages make no requests of their own).

## Files that change

### What the sides agree on

- **The chart.** Twelve account keys, fixed: `cash`, `receivable`, `payable`, `tax_payable`, `owners_equity`, `revenue`, and `expense_software`, `expense_contractors`, `expense_travel`, `expense_office`, `expense_marketing`, `expense_other`. A line stores its account by key; the balance of a debit-nature account (cash, receivable, the expenses) is debits less credits, of a credit-nature one (payable, tax_payable, owners_equity, revenue) credits less debits, so every balance reads as what the account holds in its own direction.
- **Events and records.** `event` is one of `issue_invoice`, `void_invoice`, `record_payment`, `delete_payment`, `add_bill`, `change_bill`, `delete_bill`, `pay_bill`, `unpay_bill`, `opening_balance`; `record_kind` is `invoice`, `payment`, `bill` or `settings`, with the record's id beside it. The event names what happened, so a change's reversal and its replacement both carry `change_bill`.
- **Posting.** Issue: debit `receivable` with the total, credit `revenue` with the subtotal and `tax_payable` with the tax, on the stored issue date. Payment: debit `cash`, credit `receivable`, on the stored payment date. Bill: debit its category's `expense_*` with the total — tax included — and credit `payable`, on the stored bill date. Mark paid: debit `payable`, credit `cash`, on the stored paid date. Opening balance: debit `cash`, credit `owners_equity`, on its date; a negative amount swaps the legs so Owner's equity is debited and Cash credited by the magnitude. A leg of zero cents is not written, and an event whose legs are all zero — a $0 bill, a $0 opening pair — posts no entry at all. Draft invoices post nothing.
- **Reversals.** Entries are never updated or deleted. An undo mirrors the legs of the entry it cancels — debit becomes credit and back — dated the **stored** entry's date, never the clock, with `reverses_entry_id` naming it and the undoing event as its own. The entry that stands for a record is the one that is neither a reversal nor has been reversed; `books.py` holds that one lookup, scoped to the event kinds being undone, and every undo and repost goes through it. A change posts its reversal first and its replacement after, so id order agrees with time.
- **Together with the record.** Every post happens on the connection inside the same `begin()` as the record's write, so neither can exist without the other and a refused or no-op write posts nothing. `created_by` is the signed-in user's email; the seed and the backfill copy the record's own.
- **The books start complete.** The seed posts each sample record's entries as it inserts it, through the same `books.py` code the routes use. The migration that adds the tables backfills the records already in a database: issued invoices (a void one nets to nothing, so it posts nothing), every payment, every bill with its paid entry when it has one, and the settings' opening pair — dates, accounts and `created_by` taken from the rows themselves.
- **The three routes** under `/api/accounting`, read-only:
  - `GET /api/accounting/balance?account=<key>&on=<date>` — entries dated on or before the day (the end of that day), `on` defaulting to today, replying `{account, on, debit_cents, credit_cents, balance_cents}`. An unknown account is a 400 (`Unknown account "x".`).
  - `GET /api/accounting/months?account=<key>&from=<date>&to=<date>` — one row per calendar month in the range with that month's `debit_cents` and `credit_cents` and `balance_cents` at that month's end counting every entry up to it, defaulting to the last twelve months (`months.py`), replying `{account, from, to, months: [...]}`. `from` after `to` is a 400.
  - `GET /api/accounting/entries?account=<key>&from=<date>&to=<date>` — the lines on that account in the range, same defaults, ordered by date then id, each row `{entry_id, entry_date, event, record_kind, record_id, reverses_entry_id, debit_cents, credit_cents, created_by}` so a page can link to the invoice, payment or bill behind it.
- **The section.** Accounting is the eighth top-bar link, after Money, at `/accounting`: a shell in Money's shape (`page-title` with an h1 and subtitle, the `.tabs` nav, an `Outlet`), its index redirecting to Profit and loss and an unknown sub-path to it too. Four pages, each a panel saying plainly what it will show — Profit and loss: the revenue and the expenses over a period, and the profit between them; Balance sheet: what the business owns and what it owes on a chosen day — cash and what customers owe against what is owed to suppliers and tax, with the owner's equity and the profit made so far; Journal: every entry in date order, its debits and credits, and the record it came from; Aged balances: what customers owe the business and what the business owes its suppliers, each by how late. No new colors, no requests, light and dark from the existing tokens.
- **The four checks** live in `backend/tests/test_books_checks.py` and no later change may edit that file: every entry balances; the books as a whole balance; Receivable equals what the issued invoices say is still owed; Payable equals the total of the unpaid bills. They are written as four assertion functions on a connection, each wrapped in one test over the session's seeded sample, so `test_books.py` can run the same four against its own database after every kind of change.

### Backend — new

- `backend/app/books.py` — the chart (keys and natures), the five line builders with the zero-leg and swapped-leg rules, `post` (entry + legs, refusing unbalanced lines) and `reverse` (mirror, stored date, `reverses_entry_id`), the standing-entry lookup, and the three reads behind `/api/accounting` (balance, month totals with running balances, entries in range).
- `backend/migrations/versions/0013_books.py` — `journal_entries` and `journal_lines` with the columns `design.md` lists (`entry_date`, `event`, `record_kind`, `record_id` required; `reverses_entry_id`, `created_by` and one of `debit_cents`/`credit_cents` per line optional; `entry_id` a foreign key to `journal_entries.id`; `record_id` carries no foreign key, it points at four different tables), row-level security on Postgres the way `0007_bills.py` does it, and the backfill above.
- `backend/app/routes/accounting.py` — the three routes behind the sign-in guard.
- `backend/tests/test_books.py`, `backend/tests/test_books_checks.py` (frozen), `backend/tests/test_accounting.py` — the Proof below.

### Backend — edited

- `backend/app/db.py` — the two tables on `metadata`; `_unversioned_revision` gains the `0013` branch first in the ladder (a schema carrying `journal_entries` is at 0013 whatever else it carries), with the docstring's ladder extended.
- `backend/app/routes/invoices.py` — post on issue and void, record a payment, delete a payment; drafts untouched.
- `backend/app/routes/bills.py` — post on add; on change reverse the entry that stands and post the new one, and when the bill is paid do the same for its paid entry (the intent's decision: Payable keeps matching the unpaid bills); on delete reverse what stands, both entries while it is paid; paid and unpaid actions post and reverse; a save `stamp_updated` says changed nothing posts nothing, and marking an already-paid bill paid on a different day moves its cash entry (reverse on the old day, post on the new).
- `backend/app/routes/company_settings.py` — the opening pair set, changed, cleared or left alone: post, reverse-and-post, reverse only, nothing.
- `backend/app/main.py` — register the accounting router with the same guard as every other.
- `backend/app/seed.py` — post each sample record's entries at the point it is inserted, using the row's own dates and `created_by`; `ensure_settings` posts the opening entry when it is the call that inserts the row; `_clear` already walks `metadata.sorted_tables`, so the journal tables go with the rest.
- `backend/tests/test_migrations.py`, `backend/tests/test_seed.py`, `backend/tests/test_reset.py` — the Proof below.

### Frontend — new

- `frontend/src/pages/Accounting.tsx` — the shell: `page-title` (h1 "Accounting", subtitle), the `.tabs` nav with the four links, `Outlet`, mirroring `Money.tsx`.
- `frontend/src/pages/accounting/ProfitAndLoss.tsx`, `BalanceSheet.tsx`, `Journal.tsx`, `AgedBalances.tsx` — each a `.panel` with its h2 and its coming-soon line.
- `frontend/src/pages/accounting/ReportPlaceholder.tsx` — the panel and line the four pages share, so the copy lives in one place.
- `frontend/src/pages/accounting/Accounting.test.tsx` — the shell and the four pages.

### Frontend — edited

- `frontend/src/routes.tsx` — `SECTIONS` gains `{path: "/accounting", label: "Accounting"}` after Money; routes gain `/accounting` with the index redirect to `profit-and-loss`, the four children and the unknown-sub-path redirect, the way `/money` is wired.
- `frontend/src/routes.test.tsx` — the "links to every section" list gains Accounting.
- `frontend/src/styles/brand.css` — the Phase 5 walk showed the gap risk 10 predicted: with eight links the search box had 29px at 1024 and 87px at 1440. The top bar's gap and its links' padding tighten at every width (a little) and harder below 1180px, with the brand a size smaller there, so the search keeps room without hiding a link; look-and-feel decision 18 says so.

### End-to-end

- `e2e/accounting.spec.ts` — the walk below.
- `e2e/startup.spec.ts` — its `sections` list gains `{path: "/accounting", label: "Accounting"}`.
- `e2e/menu.spec.ts` — its path list gains `/accounting` and the four page addresses (the theme sweep walks them), and the test named "the top bar links to the seven sections and fits at 1024px" says eight.
- `e2e/products.spec.ts` — the comment counting sections at 1024px says eight; its assertions (search over 100px, New deal on one line, no sideways scroll) stay as they are and are what proves the bar still fits.
- `e2e/security.spec.ts` — `/api/accounting/balance` joins the sample of routes that refuse without a token.

### Docs

- `docs/STATUS.md` — what lands in each phase and the check result.
- `docs/specs/*` — already updated ahead of the plan; the build keeps them true, and any correction goes in `STATUS.md`.
- `docs/changes/books/plan.md` — only if the build moves the plan.

### Untouched

- `backend/app/tax.py`, `documents.py`, `holds.py`, `records.py`, `stages.py`, `months.py`, `cashflow.py`, `stats.py`, `invoice_state.py`, the PDFs, `images.py`, `auth.py` — the sums, stamps, holds, buckets and figures this change reads but never changes; `holds.py` gains no hold because nothing new is deleted through a record's link.
- `backend/tests/test_every_route.py` (the sweep collects the new router by itself), `test_characterization.py`, `test_holds.py`, `test_cascade.py`, `test_who.py`, `test_settings.py`, `test_company_settings.py`, `test_quotes.py`, `test_documents.py`, `test_invoices.py`, `test_payments.py`, `test_bills.py`, `test_dashboard.py`, `test_cashflow.py`, `test_months.py`, `test_tax.py`, `test_auth.py`, `test_built_app.py`, `test_search.py`, `test_images.py`, `test_quote_pdf.py`, `test_invoice_pdf.py`, `test_crud.py`, `test_products.py`, `test_stage_move.py` — they write through the routes, which now post with them, or they run on fixture databases that hold no books; each must still pass unchanged.
- `frontend/src/api/*`, `components/*`, `pages/money/*`, `pages/Money.tsx`, `pages/Dashboard.tsx`, `routes.extra.test.tsx` — the pages make no requests and the shell reuses `.page-title`, `.tabs` and `.panel` as Money does; no new style unless the Phase 5 walk shows a gap, in which case this plan is updated (it did: `brand.css` is edited above).
- `package.json`, `pyproject.toml`, `uv.lock`, `scripts/` — no new dependency and no new script.

## Order of work

### Phase 1 — Schema, the posting core and the sample

1. Add `journal_entries` and `journal_lines` to `backend/app/db.py` exactly as `design.md` lists them; extend `_unversioned_revision` with the `0013` branch, first in the ladder.
2. Write `backend/app/books.py`: the chart with each account's nature; the five line builders (zero legs dropped, the negative opening balance swapping legs); `post` and `reverse` with the stored date and the mirror; the standing-entry lookup; the balance, month and entries reads.
3. Write `0013_books.py`: the two tables, row-level security on Postgres, then the backfill — issued invoices, payments, bills with their paid entries, the opening pair — copying dates, amounts, accounts and `created_by` from the rows.
4. Teach `backend/app/seed.py` to post as it inserts (bills, invoices with their payments, the settings row) and `ensure_settings` to post when it inserts the row.
5. Extend `test_migrations.py`, `test_seed.py` and `test_reset.py`, and write `test_books_checks.py`.

Done when: the migration tests pass — a 0012 database with records reaches 0013 with its rows and its entries, the four checks hold on it, both unversioned shapes stamp their own revision, the offline SQL carries both tables and their row-level security; the seed tests pass — every sample invoice, payment, bill and the opening pair carry their entry and drafts carry none, re-seeding is idempotent, a reset restores the books; and the four checks pass on the seeded sample.

### Phase 2 — Every write posts

1. `routes/invoices.py`: issue, void, record a payment, delete a payment — each inside the write's own `begin()`, drafts untouched.
2. `routes/bills.py`: add, change (reverse and repost, both entries when paid), delete (reverse what stands), paid, unpaid, the moved-paid-date case, and the no-op paths posting nothing.
3. `routes/company_settings.py`: the opening pair set, changed, cleared, unchanged.
4. Write `test_books.py`: every event's exact legs, dates, event, record and user; every reversal mirrored on the stored date with its `reverses_entry_id`; the no-op and refused paths posting nothing; and every case ending with the four checks from `test_books_checks.py` run against its own database.

Done when: the backend suite is green; every kind of change leaves the four checks true; a save that changes nothing and a write the API refuses leave the books untouched.

### Phase 3 — The three routes

1. `routes/accounting.py` to the contract above, registered in `main.py` behind the guard.
2. `test_accounting.py`: a balance counting the day itself and reading in the account's own direction, defaulting to today, refusing an unknown account; months calendar month by calendar month with the running balance including entries before the range, the twelve-month defaults, the reversed range refused; entries carrying event, record kind and id, `reverses_entry_id` and `created_by`, ordered and range-filtered.

Done when: the routes answer the contract, the sweep picks them up as guarded, and the suite is green.

### Phase 4 — The section and its four pages

1. `routes.tsx`: the eighth `SECTIONS` entry and the `/accounting` routes with both redirects.
2. `Accounting.tsx` in Money's shape; the four pages through `ReportPlaceholder` with the copy above.
3. `Accounting.test.tsx` and the `routes.test.tsx` label list.

Done when: Vitest is green; `/accounting` lands on Profit and loss, an unknown sub-path lands there too, each page shows its heading and says plainly what it will show, and the four links sit in the top bar.

### Phase 5 — Build

1. Write `e2e/accounting.spec.ts` and make the four count edits (`startup`, `menu`, `products`, `security`).
2. Run `npm run check:quick` on this machine — every gate but the end-to-end and speed runs, which CI's `npm run check` and the lead's own machine take.
3. Walk the criteria in the browser on a fresh sample: the top bar at 1440 and at 1024 (search over 100px, New deal on one line, nothing scrolls sideways), all four pages in light and dark with no console errors, and criterion 4 by hand — `/api/dashboard`'s `cash_flow.today_cents` against `/api/accounting/balance?account=cash` on the same day. Time every unit test, old and new: each stays under a second.
4. Update `docs/STATUS.md` with the result and any spec correction the build needed.

Done when: `npm run check:quick` passes with the new tests in, and criteria 1–5 hold. ui-check, the review and `docs/IMPROVE.md` come after this plan, not inside it.

## Risks

Most damaging first.

1. **A record and its entry come apart.** A posting written after the record's `begin()` commits, an early return between them, or a path that writes one and forgets the other — every check downstream depends on the two landing together. Mitigation: the post runs on the same connection inside the write's own transaction, with no return between the write and the post; `test_books.py` walks every event and ends each case with the four checks; the checks stand over the sample. Phase 2.
2. **A paid bill is edited without reposting its paid entry.** The expense side would move while the cash side stayed, and Payable would stop matching the unpaid bills — the intent names this decision because it is the easy one to miss. Mitigation: the change path reverses and reposts both entries when the bill is paid, each on its own date, and `test_books.py` edits a paid bill and an unpaid one and runs the checks after both. Phase 2.
3. **The backfill disagrees with `books.py`.** An upgraded copy would carry different dates, accounts or `created_by` than a seeded one, and a void invoice posted as if issued would double Receivable. Mitigation: the backfill takes everything from the rows themselves, posts the net effect only (a void invoice posts nothing), and the migration test upgrades a 0012 database holding every record kind and runs the four checks plus spot assertions on dates, accounts and attribution. Phase 1.
4. **An existing database is stamped past the migration it needs.** `_unversioned_revision` answering `0012` for a schema that already has the books would try to create them again. Mitigation: the `journal_entries` branch comes first in the ladder, and both shapes are tested — a quote-carrying schema stamps 0012, one carrying the books stamps 0013. Phase 1.
5. **No-op and refused writes post anyway.** A settings save that changes nothing, a bill saved with its exact values, a payment over the balance refused — each must leave the books untouched (AGENTS: test the path where nothing changes). Mitigation: posting is driven by what `stamp_updated` and the status transitions say actually changed, and by the write succeeding; `test_books.py` covers each no-op and one refusal per kind. Phase 2.
6. **Zero amounts make noise or empty entries.** A $0 bill or opening pair would post an entry with no legs; a zero-tax invoice would post a $0 credit. Mitigation: legs of zero cents are dropped and an event with no legs left posts nothing; tests pin the zero-tax issue (two legs) and the zero bill and zero opening balance (none). Phase 1 and 2.
7. **The four checks depend on run order.** They run on the session's seeded database; a test that wrote money rows into that database straight through SQL — bypassing the routes — would break them or hide behind them depending on where it runs. Mitigation: every suite that needs its own data shadows `engine` with a `tmp_path` database, the house pattern, and none writes money rows into the session database; `test_books.py` runs the same four assertions on its own database after every kind of change, so a real break is caught wherever it surfaces. Phase 2, and named in `STATUS.md`.
8. **A reversal is dated today instead of the original's day.** Then past months stop matching the records, which is the whole point of the rule. Mitigation: `reverse()` reads `entry_date` off the stored entry and never the clock; tests void, unpay and delete entries dated in the past and assert the reversal's date is the original's. Phase 2.
9. **The standing-entry lookup picks the wrong entry.** After a change the record has a reversal and a replacement, after an unpay a reversal and possibly a later re-pay — reversing the wrong one corrupts the books quietly. Mitigation: one lookup in `books.py`, defined as the entry that is neither a reversal nor has been reversed, scoped to the event kinds being undone, used by every undo; tests change a bill twice, pay-unpay-pay a bill, and assert the net after each. Phase 2.
10. **The top bar does not fit at 1024px with eight links.** `menu.spec`'s fit test and `products.spec`'s search-width and New-deal assertions are exactly where it shows. Mitigation: tighten gaps and link padding below 1180px per look-and-feel decision 18 — never hide a link; measure at 1024 in the Phase 5 walk before the specs run. Phase 4 and 5. *The walk measured it: at 1024 the search had 29px and at 1440 87px with eight links, so the tightening was applied at every width — the bar's own gap and the links' padding eased at the base too, and decision 18 now says so — and the walk re-measured 109px at 1024 and 147px at 1440, both over 100, with nothing scrolling sideways.*
11. **The section-count tests go stale.** `startup.spec`'s list, `menu.spec`'s name and path list, `products.spec`'s comment and `routes.test.tsx`'s label list all count the bar. Mitigation: they are enumerated in Files that change and updated in Phases 4 and 5, and the walk looks at the bar before the suite does. Phase 4 and 5.
12. **Criterion 4 fails on the sample.** A sample cash event outside the chart's window — dated after today or before the opening balance's date — would put the books' Cash and the chart's balance apart. Mitigation: the seed already caps payments and paid bills at today and dates them within their months, from the opening date onward; `test_seed.py` computes both figures from the same seed with one `today`, the seed's own clock, so they cannot disagree or flip at midnight. Phase 1.
13. **Coverage or the one-second rule slips.** New backend cases on the existing fixtures and new frontend cases on mocks stay cheap; no seed per test beyond what exists, no sleeps, no server. Mitigation: the Phase 5 walk times every unit test, and `npm run check:quick` fails the run if coverage drops under 80%.

## Proof

`npm run check:quick` runs everything below except the end-to-end walk, which CI's `npm run check` and the lead's machine run; it fails if any of it fails. The five criteria map to the tests that prove them:

1. **`npm run check passes`.** The whole suite — Prettier, ESLint, ruff, complexity, `tsc`, `ty`, gitleaks and both unit suites with 80% coverage — new tests included.
2. **Every event has exactly its entries, and a reversal cancels its entry exactly.** `test_books.py` asserts the legs, dates, event, record and user of each of the ten events and the mirrored reversal with its `reverses_entry_id`; `test_seed.py` asserts the sample's records each carry their entry.
3. **Receivable matches the invoices, Payable matches the bills, the books balance — on the sample and after every kind of change.** `test_books_checks.py` runs the four checks on the seeded sample; `test_books.py` runs the same four functions after every kind of change on its own database.
4. **The books' Cash equals the chart's balance for today on a fresh sample.** `test_seed.py` computes `cashflow.summary`'s `today_cents` and the books' cash balance from the same seed and the same `today`; the Phase 5 walk checks the same two figures through the API by hand.
5. **The Accounting section appears with its four pages, each saying what's coming.** `routes.test.tsx` and `Accounting.test.tsx` on this machine; `startup.spec`, `menu.spec` and `accounting.spec` in the browser.

### Unit — backend (pytest)

- `test_books_checks.py` — `test_every_entry_balances`, `test_the_books_balance`, `test_receivable_equals_what_the_invoices_say_is_still_owed`, `test_payable_equals_the_unpaid_bills`, each over the session's seeded sample; the four assertion functions are what `test_books.py` imports, and the file is never edited again.
- `test_books.py` — issuing posts Receivable against Revenue and Tax payable on the issue date with the signed-in email; a zero-tax issue writes no tax leg; voiding mirrors the issue entry on the issue date; a payment posts Cash against Receivable and deleting it reverses on the payment date; a bill posts its category's expense and Payable on the bill date, with each of the six categories reaching its own account; editing an unpaid bill reverses the old and posts the new on the new date; editing a paid bill does the same for both entries; deleting reverses what stands, both entries while paid; marking paid and unpaid posts and reverses the cash entry on the paid date, and marking paid again on a new day moves it; the opening balance posts Cash against Owner's equity, changing it reverses and reposts on their own dates, clearing it only reverses, a negative amount swaps the legs, a zero amount posts nothing; a no-op settings save, a no-op bill save and a refused payment each post nothing; every case ends with the four checks run against its own database.
- `test_accounting.py` — a balance counts the day itself and reads in the account's own direction; it defaults to today; an unknown account is a 400; month totals run calendar month by calendar month with the running balance including entries before the range; the defaults cover the last twelve months; a from date after the to date is refused; entries behind a figure carry their event, record kind and id, `reverses_entry_id` and `created_by`, ordered by date and filtered by the range.
- `test_migrations.py` — the schema carries both tables and their columns; the offline SQL creates them and turns on row-level security for both; an unversioned schema with the books stamps 0013 and one without stamps 0012; a 0012 database with an issued invoice, a payment, a paid bill and an opening pair upgrades to 0013 keeping its rows, gaining exactly the entries the seed would post (checked through the four functions) with the rows' dates and `created_by`.
- `test_seed.py` — `test_schema_has_the_tables`, `_counts` and `test_schema_fields_match_the_data_model` gain the two tables; every issued sample invoice, payment and bill carries its entry, drafts and void ones carry none, the opening pair carries its; the sample's counts are pinned by running; `test_the_books_cash_equals_the_cash_flow_charts_balance_today` computes both figures from one seed and one `today`.
- `test_reset.py` — `_counts` gains the two tables, so a refused reset leaves the dirty books as they are and a confirmed one restores the sample's books with the rest.
- Unchanged and still running: `test_every_route.py` (the sweep collects `/api/accounting`), `test_invoices.py`, `test_payments.py`, `test_bills.py`, `test_company_settings.py`, `test_settings.py`, `test_quotes.py`, `test_documents.py`, `test_who.py`, `test_holds.py`, `test_cascade.py`, `test_characterization.py`, `test_dashboard.py`, `test_cashflow.py`.

### Unit — frontend (Vitest)

- `pages/accounting/Accounting.test.tsx` — the shell shows the four tab links; each of the four pages renders its heading and its plain coming-soon line (four cases); an unknown sub-path opens Profit and loss; no page makes a request.
- `routes.test.tsx` — the section list gains Accounting, so the top bar links to every section including it.

### End-to-end (Playwright, `e2e/`)

- `accounting.spec.ts` — from the top bar open Accounting and land on Profit and loss; click through Balance sheet, Journal and Aged balances, each saying what it will show; back and refresh keep the page the URL names; no console errors.
- `startup.spec.ts` — the link is visible among the sections on a fresh load.
- `menu.spec.ts` — "the top bar links to the eight sections and fits at 1024px", with the theme sweep walking `/accounting` and the four pages in both modes.
- `products.spec.ts` — the unchanged fit assertions at 1024px with eight links: search over 100px, New deal on one line, no sideways scroll.
- `security.spec.ts` — `/api/accounting/balance` refuses without a token.
- The existing specs — startup, crud, contacts, pipeline, activities, dashboard, products, quotes, invoices, payments, bills, search, settings, sign-in, menu, screenshots — still pass untouched.
