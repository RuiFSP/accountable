# Intent: aged balances

## Problem

The dashboard shows how much is overdue in total, but not who owes it or for how long. The same goes for what we owe our suppliers.

## Proposed outcome

The Aged balances page under Accounting has two views: what customers owe us, and what we owe suppliers. Each lists the organizations with money outstanding, splitting what each owes into not yet due, 1 to 30, 31 to 60, 61 to 90 and over 90 days past due. Each organization has a horizontal bar made of those parts, in colors that go from calm to alarming, and the list starts with whoever has the oldest money outstanding. A totals row sits at the bottom. Clicking an organization shows its open invoices or bills, and a date picker shows the balances as they stood on an earlier day.

## Constraints

- Money is aged by its due date.
- The totals agree with the books: what customers owe equals Receivable, and what we owe equals Payable, on the chosen date.
- The parts use the same colors as the overdue chart in the dashboard's Money section.
- The bars match the dashboard's charts: the same chart library, the brand's colors in light and dark mode, and the same tooltips.
- Every unit test, old and new, runs in under a second on this computer, because CI runs on a much slower machine.
- No new dependencies unless the plan makes the case for one.

## Not in this change

- Sending statements or reminders.
- Exporting or printing the report.

## Success criteria

1. npm run check passes.
2. Each organization's parts add up to what it owes, and the totals equal Receivable and Payable in the books on the chosen date.
3. Tests with fixed dates prove which part each invoice and bill falls in, including on the boundary days.
4. On a fresh copy with the sample data, both views have customers and suppliers in every part and the page looks like it belongs in the app.

## Decisions

- One new read-only route under `/api/accounting` takes the day and which side is being read, defaults to today and never accepts a later day, and ages the books' own lines: every Receivable (or Payable) line dated on or before that day, grouped by the invoice or bill it came from, groups netting to zero dropped — drafts, voids, bills and invoices fully paid by that day, deleted records — and each surviving group put in one of the five buckets by its record's due date, so the totals equal Receivable and Payable by construction rather than by check, and because the day is a parameter the tests pass fixed dates instead of freezing a clock.
- The list shows only organizations with money outstanding on that day, ordered by the most days past due among their open items — an invoice with no due date counts as not yet due — ties broken by the total owed descending and then the name, with a totals row at the foot; clicking a row expands it in place to list that organization's open invoices or bills as of that day, number, due date, days past due and balance, each linking to its record's page, rather than navigating away.
- Each organization's bar is a Recharts stacked horizontal bar carrying the dashboard's chart tooltip — the dashboard's own aging rows are plain divs, so the intent's "same chart library" means the charts around them — and the five parts take one cool-to-warm ramp of the brand's five chart colors, not yet due Cerulean, 1 to 30 Sea Green, 31 to 60 Marigold, 61 to 90 Coral, over 90 Raspberry, a hue step from blue through green, yellow and orange to red whose ends are the tones the dashboard's aging bars already use; the dashboard's aging bars move from their two colors onto the same five so both agree, and the ramp is pinned in `look-and-feel.md` as a decision after 31.
- `docs/spec.md`'s out-of-scope line — "reports beyond profit and loss — the balance sheet and aged balances" — narrows to the balance sheet alone, its Accounting bullet stops calling Aged balances a report page to come, and `docs/specs/accounting.md`'s placeholder bullet and decision 11 leave Balance sheet as the only page still to say what it will show, all kept up to date with the code in this change.
- The sample data gains unpaid supplier bills whose due dates land in the 61 to 90 and over 90 buckets — the suppliers' side has none of either today — so a fresh copy shows customers and suppliers in every part, and the seed's pinned counts are updated in the same change.
- The intent's "Not in this change" joins `docs/spec.md`'s out-of-scope line the way profit and loss's did: "payment reminders" becomes payment reminders or statements to customers, and printing or exporting covers the aged balances report beside the profit and loss statement.
- The chosen day and the chosen view live in the page's query string, so refresh, back and a link from elsewhere land on the same view — the URL-state rule the Profit and loss period already follows — rather than in component state seeded once.
- New design decisions continue each area file's own numbering — `accounting.md` gains 22–24 and `look-and-feel.md` gains 32 — so every "file decision N" reference keeps landing where it points, and `dashboard.md` decision 6 carries the dashboard's aging bars onto that same ramp, since the intent's "same colors as the dashboard" holds after the change rather than before it.
- The one read carries the drill-down: each row in the reply comes with its open documents — number, due date, days past due (shown as "Not yet due" while it isn't), balance and link — so expanding a row makes no second request, and the list and what sits behind it are the same figures for the same day.
- The five colors are named and totalled above the table — a strip of a color dot, the bucket name and that bucket's total across the list — so no color is the only name it carries and every part being filled shows without hovering; the totals row at the foot carries the list's grand total, and the strip's five totals add up to it.
- "As of an earlier day" is the books' own lines on or before that day, reversals included where they stand: a void or a deletion made after the day is reversed on the entry's own day, so it is already gone from that earlier day too, and a payment made after the day leaves that day's balance standing — the page equals `/api/accounting/balance` for the same day by construction, which is what the totals constraint asks for.
