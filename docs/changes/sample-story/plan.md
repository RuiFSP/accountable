# Plan: one story in the sample data

Based on `docs/changes/sample-story/intent.md` (the bar) and `docs/spec.md` with `docs/specs/running.md`, `docs/specs/quotes.md`, `docs/specs/invoices.md` and `docs/specs/dashboard.md` (the product). The change touches sample data and its tests only: no schema, no routes, no pages. The one spec edit is `running.md`'s sample-data paragraph, updated with the build.

Working rule: the story lives in one place in the seed — one row per won deal of the year, holding the lines its documents carry and the quote that won it where there is one — and both documents are generated from that row, so the accepted quote and its invoice cannot drift apart again. Nothing else moves: the quote numbers and their counter, the invoice numbers and theirs, the statuses, the aging buckets and the payments are exactly what the quotes and invoices changes wrote.

## Files that change

**Edited — backend**

- `backend/app/seed.py` — `WON_STORY` replaces `INVOICE_PLAN` and the four accepted rows inside `_quotes`: one row per won deal with the lines its documents carry (`None` = one line for the whole deal's value), the day the accepted quote was created (`None` = invoiced without a quote), the invoice's lag, whether it is issued and its payments. `OPEN_OFFERS` holds the eight open quotes beside it. `_quote_lines` becomes `_document_lines`, the rows both documents share, and `_invoice_lines` maps them onto an invoice, naming each line after its product. The accepted quotes are built from `WON_STORY` inside `_quotes`, keeping every created day and so every quote number; the invoices keep their issue dates, totals and payments.
- `backend/tests/test_seed.py` — `test_every_recent_win_has_one_accepted_quote_and_one_invoice_with_the_same_lines` replaces `test_an_accepted_quote_rounds_to_its_deals_value` and proves the story at the window's boundary as well as inside it, with `RECENT_WIN_DAYS` naming the window; `test_the_dashboard_figures_agree_with_each_other` pins the reconciliations in intent decision 5 on the real seed. `test_every_won_deal_of_the_last_year_has_one_invoice_whose_lines_add_up` and the pinned counts test stay as they are.

**Edited — docs**

- `docs/specs/running.md` — the sample-data paragraph: the accepted quote's subtotal is exactly the deal's value, the invoice bills the same lines where there is a quote, and the deals, quotes and invoices tell one story behind the dashboard's figures.

## Proof

- `npm run check`, all gates green, with the backend's `test_seed.py` carrying the story and the figure agreements.
- By hand on a fresh `npm run seed`: a won deal from the last three months opens with its accepted quote and its invoice showing the same lines and the same subtotal, and the dashboard's KPIs, charts and Money figures reconcile against the records behind them.
