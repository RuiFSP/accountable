# Intent: the combined quotes/invoices/bills review fixes

## Problem

The bills, quotes and invoices merges each had their own review, but nobody has reviewed the three together, where they meet: the dashboard's money figures, payments against invoices, quote acceptance moving a deal that invoices already invoice, and company settings all three read. A combined review of `git diff before-erp...HEAD` (the file: `independent-review.md` in this folder) found two Important bugs in that shared ground.

## Proposed outcome

1. **Accepting a quote honours the invoice's value lock.** `docs/specs/deals.md` decision 5 and `docs/specs/invoices.md` decision 1 say the API refuses a change to a deal's value with a 409 while a non-void invoice points at the deal — but only the deal's edit route checked it. `POST /api/quotes/{id}/accept` wrote the value unconditionally, so accepting a sent quote after an invoice existed silently moved the value out from under the invoice's lines, and every later invoice save was refused with `LINES_MUST_ADD_UP`. The guard now lives once in `holds.py`, and both routes call it: an accept that would move a held value is refused with the same 409 before anything is written, and an accept that would not move it still stands.

2. **The edit dialog moves an unfollowed due date.** `docs/specs/bills.md` decision 3 says the due date moves when the bill date changes until it is changed by hand. The edit dialog seeded `dueEdited: Boolean(bill)`, so every stored due date was treated as hand-set and never moved: correcting a bill date left the due date tied to the old one, wrongly overdue. The form now infers hand-set from the stored value — a due date that is the bill date's 30 days out still follows the bill date, one set to anything else stands.

Both fixes stay inside the spec: no spec rule changes, only `quotes.md` decision 6, `design.md` and this folder record the refusal the deals rule already implied.

## Not in this change

- The review's other four Important findings, all in its "code that does the same job twice" half — the quote actions' missing pending state and non-conditional accept, the invoices search's `like` beside bills' `ilike`, the server-clock dates in quotes and invoices, and the writes that leave `["dashboard"]` stale — are left with the person, as is every nit.
- No commits: the person makes them.

## Success criteria

1. `npm run check` passes.
2. Accepting a quote while a non-void invoice holds the deal's value is refused with 409 `VALUE_HELD`, the quote stays sent and the deal's value and timeline are untouched; deleting the draft frees it and the same accept lands; an accept that would not move the value still stands.
3. The bills edit dialog moves a due date that still follows its bill date when the bill date changes, and keeps one that was set by hand.
