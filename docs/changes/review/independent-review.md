# Combined review: bills + quotes + invoices

Review of `git diff before-erp...HEAD` — the three merges since the tag, reviewed together rather than one at a time — following `docs/REVIEW.md` with the person's narrower brief: most interested in code that does the same job twice and in bugs where the three features meet; report only, style excluded. Read-only: the reviewer changed no code. Findings are ordered by the brief's two areas, then severity.

## Priority 1 — code that does the same job twice

### Important 1. Accepting a quote is not single-shot: no pending state in the UI and no conditional update in the API, where the invoices area built both

- `frontend/src/pages/money/Quote.tsx:153` — `onClick={() => act(action)}` with no busy/disabled state anywhere in `act` (`Quote.tsx:101-130`), and `backend/app/routes/quotes.py:356-360` — `connection.execute(db.quotes.update().where(db.quotes.c.id == quote_id).values(status="accepted", ...))` after a plain read, with no lock and no DB constraint (unlike `backend/app/db.py:230-236` `uq_invoices_deal_not_void` and `backend/app/routes/invoices.py:356-372` `_locked_invoice` — "the no-op update is the lock on both databases").
- Failure: a double-click on **Copy** creates two new drafts (`quotes.py:389-422` is not idempotent) that can never be deleted (quotes.md decision 7: "Nothing is deleted"); a double-click or two concurrent clicks on **Accept** both pass `_accepted_on` (`quotes.py:354`) and both commit, giving one deal two accepted quotes (quotes.md decision 6: "A deal has at most one accepted quote") and two `stage_change` timeline entries. The quotes independent review (`docs/changes/quotes/independent-review.md:44-46`) already flagged this; it is unfixed at HEAD.

### Important 2. Table search is implemented twice and the copies diverged: invoices search case-sensitive `like`, bills search case-insensitive `ilike`

- `backend/app/routes/invoices.py:529-533` — `db.invoices.c.number.like(pattern), db.organizations.c.name.like(pattern), db.deals.c.name.like(pattern)` vs `backend/app/routes/bills.py:168-173` — `db.organizations.c.name.ilike(pattern), db.bills.c.bill_number.ilike(pattern)` with the comment "ilike, not like: SQLite's LIKE ignores case but Postgres's does not."
- Failure: on Postgres (the deployed mode), `GET /api/invoices?q=acme` misses "Acme Manufacturing" while `GET /api/bills?q=acme` finds it — the same search job behaves differently per feature and per database, against `docs/specs/tables.md:12` ("ignoring case, the same on SQLite and Postgres"). The visible tab search boxes are client-side (`DataTable.tsx:47-52`), so the UI hides it, but the server-side copy is a diverged second implementation of the same rule (also dead code: no frontend caller ever sends `q`).

### Important 3. The AGENTS.md clock rule is followed by bills but not by quotes or invoices

- `backend/app/routes/quotes.py:277` — `created = date.today()` (same in `copy_quote`, `quotes.py:396`), which stamps `created_at` and derives `valid_until`; both are shown on the page (`QuoteDocument.tsx:56-64`) and the PDF (`quote_pdf.py:268-269`). The form previews the local day (`QuoteForm.tsx:268`), so an evening click in the Americas saves a quote "created tomorrow".
- `backend/app/routes/invoices.py:315` — `if payload.paid_on > date.today(): raise ... PAYMENT_DATE`, while the page sets `max={isoToday()}` and defaults to `isoToday()` (`Invoice.tsx:221,269`) — the page's local day. For a user east of UTC in the first hours of the local day, a payment dated **today** is refused as "in the future".
- The bills change got this right and AGENTS.md names it as the pattern: `BillsTab.tsx:150-159` sends the day the click happened on; `bills.py:254` uses the body's day. Three features, two date conventions (AGENTS.md "Dates and times", third bullet).

### Important 4. "Every write settles on the server's copy" (AGENTS.md) misses `["dashboard"]` on three paths

- `frontend/src/pages/money/Quote.tsx:119-123` — accept (which wins the deal: `["quotes"]`, `["deals"]`, `["activities"]` only) while `stats.py`'s `won_summary`/`pipeline_totals`/`funnel` all change; `frontend/src/pages/money/InvoicesTab.tsx:38-42` — `refresh()` invalidates only `["invoices"]`, `["deals"]`, though **Void** drops what customers owe; `frontend/src/pages/money/DealInvoices.tsx:106-110` — create/issue issues an invoice into the dashboard's owed figure without touching `["dashboard"]`.
- Contrast `frontend/src/pages/money/Invoice.tsx:402-408` and `BillsTab.tsx:102-106`, which do invalidate `["dashboard"]`. Failure: after any of those three writes the dashboard keeps showing the pre-write figure until something else stales it — the exact class of drift AGENTS.md says has broken twice. (Same pattern, weaker impact: `Settings.tsx:145,308-309` saves settings — which per quotes.md decision 3 "moves" every draft quote's and draft invoice's totals — without invalidating `["quotes"]`/`["invoices"]`.)

### Nits (Priority 1, substantive)

5. **Money/date formatting and font loading duplicated across the two PDF modules, and the font copies have already diverged.** `quote_pdf.py:115-132` `money`/`percent`/`date_label` vs `invoice_pdf.py:368-381` `_usd`/`_rate`/`_date` (invoice's `_usd` renders garbage for any negative, e.g. `f"${cents // 100:,}.{cents % 100:02d}"` on −150 → "$-2.-50"); fonts load from two directories with different contents: `quote_pdf.py:22` `FONT_DIR = ... parent.parent / "fonts"` (Serif, no Bold) vs `invoice_pdf.py:20` `FONTS_DIR = ... parent / "fonts"` (Bold, no Serif). One font fix now needs two edits in two places.
6. **Three implementations of "the local date N days from a date".** `QuoteForm.tsx:66-71` `isoDate(offsetDays)`, `InvoiceForm.tsx:111-117` `plusDays(isoDate, days)`, `dates.ts:84-87` `isoAddDays` — `lib/dates.ts` already owns this job.
7. **The quote and invoice `LineIn` schemas diverged on the same fields.** `quotes.py:44-48` `quantity: int`, `unit_price_cents: int` (lax: accepts `"3"` and `true`) vs `invoices.py:71-75` `quantity: StrictInt`, `unit_price_cents: StrictInt`; bounds are then checked by two different hand-rolled loops (`quotes.py:157-188`, `invoices.py:392-415`).
8. **`frontend/src/lib/invoice.ts:82-131` re-implements `backend/app/invoice_state.py` but has no production caller.** `displayStatus`/`daysOverdue`/`agingBucket` are used only by `invoice.test.ts`; every screen shows the server's worked-out status (contrast `bills.ts:34` `billStatus`, which `BillsTab.tsx:156` does use). The mirror is kept alive purely by `shared/invoice-cases.json` parity tests and drifts the moment one side is "fixed".
9. **Blank-text normalization differs per feature.** `invoices.py:326-331` `_text` trims and turns `""` into `None` server-side; `bills.py:196` stores `payload.model_dump()` verbatim, so `notes: "  "` or `""` is stored raw, and quote line descriptions are only trimmed client-side (`QuoteForm.tsx:315`). The same blank reaches three different stores.

## Priority 2 — bugs where the features meet

### Important 10. Accepting a quote changes the deal's value behind the invoice lock: `accept_quote` bypasses the 409 that `update_deal` enforces

- `backend/app/routes/quotes.py:361-370` — `subtotal_cents = _subtotal(...); ... won = stamp_updated(deal, {"value_cents": _won_value_cents(subtotal_cents)}, user)` writes the value unconditionally, while `backend/app/routes/deals.py:120-121` (`if values["value_cents"] != existing["value_cents"]: _refuse_value_change(...)`) and `:191-202` `VALUE_HELD = "This deal has an invoice that isn't void, so its value can't be changed."` guard the only other write path.
- Failure scenario (reachable): quote sent on an open deal → deal dragged to Won → invoice created (draft or issued) → the sent quote is marked Accepted (allowed: `quotes.py:352-355` only checks the quote's own status and `_accepted_on`). The deal's value silently becomes the quote's subtotal while a non-void invoice exists; the invoice's lines no longer add up to the deal's value and every later `PUT /api/invoices/{id}` is refused with `LINES_MUST_ADD_UP` (`invoices.py:400-401`). Breaks `docs/specs/invoices.md` decision 1 and `docs/specs/deals.md` decision 5 ("the API refuses a change with a 409"). No test covers accept-vs-invoice.

### Important 11. The bills due-date rule is not implemented for edits; the spec still says it is

- `frontend/src/pages/money/BillForm.tsx:43-45` — `dueEdited: Boolean(bill)` — so for every existing bill `changeBillDate` (`:74-78`) never moves the due date, and `backend/app/routes/bills.py:142-143` `_due_date` only defaults when the payload's due date is `None`.
- `docs/specs/bills.md:12` — "the due date moves when the bill date changes **until it is changed by hand**". Failure: a bill added Jan 1 (due Jan 31, never hand-edited) whose bill date is corrected to Feb 1 keeps the stale Jan 31 due date instead of moving to Mar 3 — and can flip to "overdue" wrongly. `docs/changes/bills/independent-review.md:32-34` asked for the rule to be decided and either implemented or written into the spec; neither happened, and `BillForm.test.tsx:78` pins only the add-dialog behaviour.

## Could not verify

- The reviewer ran **no tests or checks** — its shell is read-only git/grep by design; `npm run check`, pytest, Vitest and Playwright were not run, and it could not click the pages, render the PDFs or exercise a Postgres run (the `like`/`ilike` divergence is from reading SQLAlchemy semantics, not from a live Postgres run). All findings come from reading the diff and the current files.
- Race behaviour (double Accept, concurrent payment/void) is reasoned from the code, not reproduced; the existing thread tests in `test_payments.py` were read, not executed.
- `seed.py`/`test_seed.py` was not audited line-by-line beyond the invoice/payment/bill date caps (`seed.py:1095`, `:1373-1404` — all clamped to today, correct).

Pass status: **Bugs** — findings 1, 3, 4, 10, 11. **Matches the spec/plan** — findings 2, 10, 11. **Security** — clean (every router is mounted behind `Depends(auth.current_user)` in `main.py:47-58`; no secrets added). **Described by the spec** — clean (no undocumented behavior found in the three features). **Matches STANDARDS.md** — clean apart from the duplication flagged under Priority 1.

Filed with the evidence spot-checked by the agent that filed it: the `like`/`ilike` split (`invoices.py:530-532`, `bills.py:168-172`), `dueEdited: Boolean(bill)` (`BillForm.tsx:45`), `date.today()` in the quote and payment paths (`quotes.py:277,396`, `invoices.py:315`) and the deals-side guard (`deals.py:13,121,191-202`) all sit where the findings say. This change fixes Important 10 and 11 — the half of the report about bugs where the three features meet; the Priority 1 findings and every nit stay open with the person, recorded in `plan.md`.
