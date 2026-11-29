# Plan: quote to invoice

Based on `docs/changes/quote-to-invoice/intent.md` (the bar) and `docs/spec.md` with `docs/specs/quotes.md`, `invoices.md`, `deals.md`, `tables.md`, `running.md` and `design.md` (the product) — the area files were updated ahead of this plan, spec first. The intent wins over the spec and the spec wins over this plan; if the build shows the spec is wrong, fix the spec in the same change and say so in `docs/STATUS.md`. No new dependencies: the change is one column and its index, one request shape, two reply fields and the pages that read them. Shared machinery is reused as it stands — `tax.py` and `lib/tax.ts` for every sum, `records.py` for the reads and stamps, the holds and the number counters untouched, and the React Query invalidation rules from `AGENTS.md` (every write settles: after a successful write, invalidate every query key its result changes).

## Files that change

### What the sides agree on

- **The link.** `invoices.quote_id`, nullable and unique: one row may point at a quote, on SQLite and Postgres alike. Invoice replies carry `quote_id`; quote replies carry `invoice_id` and their deal's stage (`deal_stage`), so one place works out whether the page offers Create invoice, the way the displayed status works out the quote's state.
- **Creating.** `POST /api/invoices` takes either what it takes today — `{deal_id, lines?}` — or `{quote_id}` in place of the deal and the lines. The quote path reads the quote's stored lines and its deal itself and never trusts line data from the browser. Refusals, each a plain sentence: a missing quote 404; a quote that isn't accepted 400 (`Only an accepted quote can make an invoice.`); a deal that isn't Won 400 (the existing `NOT_WON`); neither or both of deal and quote 400; a quote that already has any invoice — void included — or a deal with one that isn't void 409 (`This quote already has an invoice.` alongside the existing `ALREADY_HAS`), the index-backed guarantee under the sequential check.
- **The sums' target.** `_checked_lines` takes the amount the lines must reach instead of always the deal's value: the deal's current `value_cents` for a deal-made invoice, the quote's subtotal — the sum of its stored lines, which never change after send — for a quote-made one. The same target is used on create and on every `PUT`, so an ordinary draft stays an ordinary draft; the messages keep naming their own target (`The lines must add up to the deal's value.` / `The lines must add up to the quote's subtotal.`). Everything else — line bounds, `_checked_totals`, a draft's tax from Settings — is unchanged and shared.
- **The quote page.** Accepted, deal still Won, no invoice: a **Create invoice** button that posts `{quote_id}`, then invalidates the quote, the quotes list, the invoice lists and the deals, and opens the server's reply at `/money/invoices/{id}`. Once `invoice_id` is set the same button reads **Open invoice** and navigates without creating. A refusal (409, deal not Won) shows the server's message on the quote page and leaves it standing — the walk goes through the page, not the form alone.
- **The invoice page.** When `quote_id` is set the page links back to the quote by its number (the quote's detail, fetched only then), beside the deal link it already has. While the invoice is a draft, if Settings' rate differs from the rate frozen on the sent quote, a short notice beside the paid totals names both — screen only, outside `InvoicePreview`, so it can never reach a document or a PDF, and gone once the invoice issues. The form's allocation row keeps the stored subtotal as its target (already `invoice.subtotal_cents`, equal to the quote's subtotal) and labels it **Quote subtotal** on a quote-made draft, **Deal value** otherwise.
- **The sample.** The seed inserts the accepted quotes first, then hands their ids to `_invoices`, which writes `quote_id` on each story invoice whose deal has one — the four in `WON_STORY` today. `test_seed.py` pins the count from the story, so the number in the docs comes from a run, not from memory.

### Backend — new

- `backend/migrations/versions/0012_quote_invoice.py` — `invoices.quote_id` (nullable, foreign key to `quotes.id`) and the unique index `uq_invoices_quote`; downgrade drops them.

### Backend — edited

- `backend/app/db.py` — the column and the index on `invoices`; `_unversioned_revision` stamps `0012` when `invoices` carries `quote_id` and `0011` when it doesn't, with the docstring's ladder extended.
- `backend/app/routes/invoices.py` — `InvoiceCreateIn` gains `quote_id` (with `deal_id` optional, exactly one path taken); the quote path's reads and refusals; `_checked_lines` takes its expected subtotal from the deal or the quote; `PUT` picks the same target from the invoice's own `quote_id`; the `IntegrityError` handler answers with the quote's message when the quote path raced; `_reply_row` carries `quote_id`.
- `backend/app/routes/quotes.py` — `_base_stmt` adds `db.deals.c.stage` as `deal_stage` and a left join to `invoices` on `quote_id` for `invoice_id`; `_row` and the detail reply carry both.
- `backend/app/seed.py` — collect the accepted quotes' ids by deal as they are inserted; `_invoices` takes the map and sets `quote_id` where the story has a quote.
- `backend/tests/test_invoices.py`, `backend/tests/test_quotes.py`, `backend/tests/test_seed.py`, `backend/tests/test_migrations.py` — the Proof below.

### Frontend — edited

- `frontend/src/api/client.ts` — `InvoiceDetail` gains `quote_id: number | null`; `InvoiceCreateInput` becomes the deal with optional lines, or the quote's id, commented either way.
- `frontend/src/api/quotes.ts` — `QuoteDetail` gains `deal_stage: Stage` and `invoice_id: number | null`.
- `frontend/src/pages/money/Quote.tsx` — the button rule (status, `deal_stage`, `invoice_id`), the create call through `invoicesApi.create({ quote_id })`, the invalidations, the navigation and the error line it already has.
- `frontend/src/pages/money/Invoice.tsx` — the quote link (conditional `["quote", quote_id]` query for its number and frozen rate), the notice beside the paid totals while a linked invoice is a draft, and the invoice it hands the form, which labels the allocation row from the invoice's own `quote_id`.
- `frontend/src/components/InvoiceForm.tsx` — the allocation row's first figure labeled `Quote subtotal` for a quote-made draft.
- `frontend/src/pages/money/Quote.test.tsx`, `Invoice.test.tsx`, `components/InvoiceForm.test.tsx` — the new tests and the mocks that gain the new required reply fields (the compiler lists any missed); `frontend/src/pages/Deal.test.tsx`, `routes.test.tsx`, `routes.extra.test.tsx`, `QuoteForm.test.tsx` — mock fixtures gain the fields where they build a `QuoteDetail` or `InvoiceDetail`.

### End-to-end

- `e2e/quotes.spec.ts` — the walk below.
- `e2e/invoices.spec.ts` — the link back and the changed-rate notice.

### Docs

- `docs/STATUS.md` — what lands in each phase and the check result.
- `docs/specs/*` — already updated ahead of the plan; the build keeps them true, and any correction goes in `STATUS.md`.
- `docs/changes/quote-to-invoice/plan.md` — only if the build moves the plan.

### Untouched

- `backend/app/tax.py`, `documents.py`, `holds.py`, `records.py`, `stages.py`, `quote_pdf.py`, `invoice_pdf.py`, `document_pdf.py` — the sums, numbers, rules and documents already do this work; no hold is added because a quote is never deleted, and the notice is screen-only by design.
- `backend/app/main.py`, `backend/tests/test_every_route.py`, `test_reset.py`, `test_holds.py`, `test_cascade.py`, `test_characterization.py` — no new route (the sweep covers the same one), the reset test compares against the live head, there is nothing new to hold or cascade, and the characterization pins the deal path this change keeps.
- `frontend/src/components/InvoicePreview.tsx`, `QuoteDocument.tsx`, `pages/money/QuotesTab.tsx`, `InvoicesTab.tsx`, `DealInvoices.tsx`, `OrganizationInvoices.tsx`, `routes.tsx`, `pages/Money.tsx` — no new route, tab or panel, and the documents never see the notice.
- `package.json`, `pyproject.toml`, `uv.lock`, `scripts/` — no new dependency and no new script.

## Order of work

### Phase 1 — Schema and the sample data

1. Add `quote_id` and its unique index to `invoices` in `backend/app/db.py`; extend `_unversioned_revision` with the `0012` branch.
2. Add `0012_quote_invoice.py` with the column and the index.
3. Map accepted quotes to their deals in `backend/app/seed.py` and write `quote_id` on the story invoices that have one.
4. Update `test_migrations.py` (schema, 0011→0012 keeping rows, both unversioned stampings, the index refusing a second row) and `test_seed.py` (the links and their invariants).

Done when: the migration tests pass; a 0011 database with records reaches 0012 with its rows; a seed links exactly the invoices whose story carries an accepted quote, each to its own deal's quote; re-seeding keeps the counts.

### Phase 2 — The API

1. Give `_checked_lines` the target it holds to and keep the deal path's message and behaviour byte for byte.
2. Build the quote path in `create_invoice`: payload shape, reads, `NOT_ACCEPTED`, `NOT_WON`, the quote's 409 and its `IntegrityError` mapping, the insert with `quote_id`.
3. Make `PUT` use the same target the invoice's `quote_id` implies.
4. Carry `quote_id` on invoice replies; carry `deal_stage` and `invoice_id` on quote replies.
5. Write the `test_invoices.py` and `test_quotes.py` cases below.

Done when: the backend suite passes; a quote with a cents subtotal creates and re-saves its invoice while the deal path still refuses a cent of drift; a second create is refused sequentially and by the index, refused again after a void, and allowed again only after the draft is deleted.

### Phase 3 — The pages

1. Add the reply fields and the request shape to `api/client.ts` and `api/quotes.ts`; fix the fixtures the compiler names.
2. Quote page: button rule, create → invalidate → navigate, Open invoice, the refusal message on the page.
3. Invoice page: the quote link, the changed-rate notice (draft only, settings against the quote's frozen rate, outside the document), the form's label.
4. Write the `Quote.test.tsx`, `Invoice.test.tsx` and `InvoiceForm.test.tsx` cases; `npm run dev` and walk it once.

Done when: the Vitest suites pass; the quote page offers the button only when it would work and a refused second attempt stays on the page with the message; the notice appears only when the rates differ and never inside the document.

### Phase 4 — Build

1. Extend `e2e/quotes.spec.ts` with the walk and `e2e/invoices.spec.ts` with the link and the notice.
2. Run `npm run check:quick` on this machine — every gate but the end-to-end and speed runs, which CI's `npm run check` and the lead's own machine take.
3. Walk criteria 2–4 in the browser: the quote's lines, quantities and prices on the invoice exactly, the second invoice refused through the page and the API with no row added, the click-through both ways. Time every unit test, old and new: each stays under a second.
4. Update `docs/STATUS.md` with the result and any spec correction the build needed.

Done when: `npm run check:quick` passes with the new tests in, and criteria 1–4 hold. ui-check, the review and `docs/IMPROVE.md` come after this plan, not inside it.

## Risks

Most damaging first.

1. **The deal-value rule refuses the quote's own lines.** Accepting rounds the quote's subtotal to whole dollars, so on a quote with cents the lines that match criterion 2 exactly do not add to the deal's value — the flow would 400 out of the box; the wrong fix would loosen the check for deal-made invoices too and let them drift. Mitigation: one expected-target parameter through `_checked_lines`, chosen by the invoice's `quote_id`, used on create and on every save; a quote whose subtotal carries cents creates, edits and re-saves, while the deal path keeps its old refusal to the cent. Phase 2.
2. **A second invoice slips through, or the wrong one is refused.** Check-then-insert races, and the void/delete semantics decide whether criterion 3 holds over time. Mitigation: the unique index on `quote_id` is the real guard with the `IntegrityError` mapped to the quote's 409 (told apart from the deal's index), a sequential pre-check for the plain message, and tests for all three states: refused while one exists even after void, allowed again only once the draft is deleted. Phase 1 and 2.
3. **The screens settle on optimistic values.** This has broken twice before (AGENTS): fire the create and drop the reply, and the quote still offers Create invoice or the deal's invoice panel misses the row. Mitigation: after the reply, invalidate the quote, the quotes list, the invoice lists and the deals, and navigate from the server's reply; `Quote.test.tsx` asserts the invalidations, not just the request. Phase 3.
4. **The changed-rate notice lies or reaches the document.** A draft has no stored rate to compare, the notice must vanish at issue, and it must never sit inside `InvoicePreview` where it would colour the document. Mitigation: compare Settings against the quote's frozen rate only while a linked invoice is a draft, render it beside the paid totals outside the document; tests for differing rates (notice names both), equal rates (none) and issued (none), with the preview's own test untouched. Phase 3.
5. **The button offers what the API refuses.** An accepted quote whose deal has been dragged off Won: the spec says no button, the API says no invoice, and the two can drift. Mitigation: `deal_stage` on the quote reply works the view out in one place (the quoted-status precedent), the button rule is tested both ways, and the API refuses both ways independently. Phase 2 and 3.
6. **The form and the API hold different targets.** The form already holds lines to `invoice.subtotal_cents` while the API will hold a quote-made draft to the quote's subtotal — equal in fact, but the row would label a rounded-away figure `Deal value`. Mitigation: keep the stored subtotal as the shared target and relabel it `Quote subtotal` on quote-made drafts; `InvoiceForm.test.tsx` on the label, the backend PUT test on the refusal. Phase 3.
7. **The sample data drifts.** An invoice linked to a quote on another deal, two invoices on one quote (the index stops the seed outright), or a hard-coded count in docs that a story edit breaks. Mitigation: the map is built from the inserted accepted quotes by deal id, `test_seed.py` asserts each link's own deal and pins the count by running, and a re-seed stays idempotent. Phase 1.
8. **An existing database is stamped past the migration it needs.** `_unversioned_revision` answering `0012` for a schema without the column would skip it entirely. Mitigation: branch on `quote_id` itself, and test both shapes — a 0011-shaped schema stamps 0011 and upgrades, a full one stamps 0012 — plus a 0011 database with rows upgrading and keeping them. Phase 1.
9. **Coverage or the one-second rule slips.** New backend cases on the existing fixtures and new frontend cases on mocks stay cheap; no PDF, no sleeps, no extra server. Mitigation: the Phase 4 walk times every unit test and `npm run check:quick` fails the run if coverage drops under 80%.

## Proof

`npm run check:quick` runs everything below except the end-to-end walk, which CI's `npm run check` and the lead's machine run; it fails if any of it fails. The four criteria map to the tests that prove them:

1. **`npm run check passes`.** The whole suite — Prettier, ESLint, ruff, complexity, `tsc`, `ty`, gitleaks and both unit suites with 80% coverage — new tests included.
2. **The invoice's lines, quantities and prices match the quote's exactly.** `test_invoices.py` compares the created invoice's stored lines to the quote's row for row (product, description, quantity, unit price, position), with the product repriced after acceptance to prove the snapshot; `Quote.test.tsx` proves the page sends only the quote's id and no lines; `quotes.spec.ts` reads the lines off both pages.
3. **A second invoice from the same quote is refused.** `test_invoices.py`: refused sequentially with a 409, refused by the index when the pre-check is raced, refused again after the invoice is voided, allowed only after the draft is deleted — and the deal path still refuses its own second; `Quote.test.tsx` walks the refusal through the quote page (message shown, still standing, no navigation); `quotes.spec.ts` posts a second `POST /api/invoices` from the browser and counts the rows.
4. **The quote and the invoice link to each other.** `test_quotes.py` and `test_invoices.py` assert `invoice_id` and `quote_id` on the replies (list and detail); `Quote.test.tsx` and `Invoice.test.tsx` assert the navigation both ways; `quotes.spec.ts` clicks from quote to invoice and back.

### Unit — backend (pytest)

- `test_invoices.py` — create from an accepted quote: 201 with `quote_id` on the reply, the invoice's lines equal to the quote's stored lines, subtotal equal to the quote's subtotal, tax from Settings, Bill to from the deal as any draft reads it; a product repriced after acceptance changes nothing; a quote whose subtotal carries cents creates while the deal's rounded value differs; refused: missing quote 404, draft/sent/declined quote 400, deal not Won 400, both paths or neither 400, a quote that already has one 409 (void included), the deal's own 409 still standing; allowed again after the draft is deleted; a quote-made draft saves repeatedly (lines changed, held to the quote's subtotal, refused when they reach only the deal's rounded value) and the no-op save leaves `updated_by` and the lines alone; the deal-made path refuses a mismatch with its old message; issue, void, PDF, payments and the money-column bounds keep passing unchanged.
- `test_quotes.py` — list and detail replies carry `invoice_id` (null before, the id after, still there when the invoice is void) and `deal_stage`, with the rest of the quote unchanged.
- `test_seed.py` — every linked invoice points at the accepted quote of its own deal; the count matches the story (pinned by the run); invoice subtotal = deal value = quote subtotal on each; no invoice on a deal without an accepted quote carries a `quote_id`; re-seeding keeps the counts.
- `test_migrations.py` — the schema includes `quote_id` and `uq_invoices_quote` (two rows on one quote refused); a 0011 database with records upgrades to 0012 keeping them; an unversioned 0011-shaped schema stamps 0011 and a full one stamps 0012; the offline SQL adds the column and the index.
- Unchanged and still running: `test_characterization.py` (the deal path pinned), `test_every_route.py` (no new route), `test_holds.py`, `test_cascade.py`, `test_reset.py`, `test_who.py`, `test_tax.py`, `test_documents.py`.

### Unit — frontend (Vitest)

- `pages/money/Quote.test.tsx` — Create invoice offered only on an accepted quote whose deal is Won and which has no invoice; the create call posts `{ quote_id }` and nothing else; the invalidations follow the reply and the page opens the new invoice; already linked, the button reads Open invoice and navigates without creating; not accepted or deal not Won, no button; a 409 shows the server's message on the quote page and leaves it open (the refusal walked through the page that owns the dialog, not the form).
- `pages/money/Invoice.test.tsx` — the quote link with its number when `quote_id` is set and none when it isn't, navigating to the quote; the notice naming both rates when Settings differs from the quote's on a draft; none when the rates match and none once issued; the notice outside the document; the quote fetched only when the invoice has one.
- `components/InvoiceForm.test.tsx` — the allocation row reads `Quote subtotal` on a quote-made draft with still-to-allocate at $0.00 over the quote's lines, and `Deal value` on a deal-made one.
- Existing suites — `api/quotes.test.ts`, `routes.test.tsx`, `routes.extra.test.tsx`, `QuoteForm.test.tsx`, `InvoicePreview.test.tsx` keep passing with the fixtures that gained the reply fields.

### End-to-end (Playwright, `e2e/`)

- `quotes.spec.ts` — the walk: on the sample data open an accepted quote, Create invoice, land on its invoice with the same lines, quantities and prices on screen as the quote; back on the quote the button reads Open invoice; the invoice's page links to the quote and clicking it returns; a second `POST /api/invoices` with the quote's id answers 409 and the invoices list gains no row; a draft made this way opens its Edit dialog with the allocation row reading `Quote subtotal` and the quote's lines already in it; no console errors.
- `invoices.spec.ts` — an invoice from a quote carries its link; changing Settings' tax rate makes the draft's notice appear naming both rates, restoring it clears the notice, and issuing takes it away; the deal-made invoice on the same seed shows no notice.
- The existing specs — startup, crud, dashboard, pipeline, contacts, activities, products, search, settings, sign-in, security, menu, screenshots — still pass untouched.
