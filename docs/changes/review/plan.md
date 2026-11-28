# Plan: the combined quotes/invoices/bills review fixes

The two Important findings of `independent-review.md` in this folder that are about bugs where the three features meet, fixed together because both sit on shared ground. The review's other half — code doing the same job twice — and every nit stay open with the person.

## The two fixes

1. **The accept honours the invoice's value lock** (`docs/specs/deals.md` decision 5, `docs/specs/invoices.md` decision 1): the refusal moves from `deals.py` into `holds.py` — the shared module both areas already use for what another area's records hold — as `refuse_value_change`, with `VALUE_HELD` beside it. `update_deal` calls it where it did; `accept_quote` now computes the quote's won value first and calls it before anything is written, only when the value would actually move, so an accept that leaves the value alone still stands. One copy of the rule, so the edit dialog and the quote page cannot drift apart.
2. **The bills edit dialog moves an unfollowed due date** (`docs/specs/bills.md` decision 3): `BillForm` seeds `dueEdited` from the stored pair rather than from the bill's presence — a due date that is the bill date's 30 days out still follows the bill date when the bill date changes, and one set to anything else stands. The spec's rule needs no schema change to hold: "changed by hand" is readable off the stored dates.

## Files

- `backend/app/holds.py` — `VALUE_HELD` and `refuse_value_change` move here; the module docstring says what holds a deal's value as well as what holds it from deletion; `func` and `app.db` imported.
- `backend/app/routes/deals.py` — local `VALUE_HELD` and `_refuse_value_change` deleted; `holds.refuse_value_change` called instead; the now-unused `HTTPException` import dropped.
- `backend/app/routes/quotes.py` — `accept_quote` reads the deal, works out the won value and refuses a held move before the quote, the board move or the value are written; `stages.move`'s reply feeds `stamp_updated`, as the route already re-read the deal for.
- `backend/tests/test_invoices.py` — `VALUE_HELD` imported from `app.holds`.
- `backend/tests/test_quotes.py` — `test_accept_is_refused_while_a_non_void_invoice_holds_the_deal_value` (409, quote still sent, value and timeline untouched, deleting the draft frees it and the same accept then lands) and `test_accept_stands_when_the_invoice_holds_a_value_the_quote_would_not_move` (the no-move path), with three small helpers beside the existing ones.
- `frontend/src/pages/money/BillForm.tsx` — `dueEdited` inferred from the stored due date against `isoAddDays(bill_date, 30)`.
- `frontend/src/pages/money/BillForm.test.tsx` — the two edit paths: a 30-days-out due date moves with the bill date, a hand-set one stands, including a hand edit in the same session.
- `frontend/src/pages/money/Quote.test.tsx` — the refusal walked through the page: the 409's message is on the page and the quote still offers Accept.
- `docs/specs/quotes.md` — decision 6 records the refusal the deals rule already implied.
- `docs/specs/design.md` — the shared-code line says `holds.py` holds the value too; the API and accept lines name the refusal.
- `docs/STATUS.md` — the section for this work, with the run's numbers.
- `docs/changes/review/` — this folder: `intent.md`, `plan.md`, `independent-review.md`.

## Not in this change

Findings 1-4 of the review (the quote actions' pending state and conditional accept, the `like`/`ilike` search split, the server-clock dates, the writes that leave `["dashboard"]` stale) and nits 5-9: all in the "code doing the same job twice" half the person kept. No commits: the person makes them.

## Proof

`npm run check` exits 0 — 1016 tests (376 backend, 516 frontend, 34 script, 90 end-to-end), backend coverage 98.20%, frontend 92.32% statements / 88.04% branches / 91.89% functions / 92.33% lines, gitleaks clean, Prettier/ESLint (the one pre-existing `DataTable.tsx` warning)/ruff/`ty` clean. `npm run check:quick` exits 0 as well.
