# Intent: profit and loss

## Problem

The dashboard shows sales and cash, but nobody can see whether the business is making a profit, or where its money goes.

## Proposed outcome

The Profit and loss page under Accounting opens with a chart of the last 12 months: revenue as one bar each month, expenses beside it stacked by category in each category's color, and a bold line for the profit. Below the chart, the statement for a chosen period: revenue, each expense category, total expenses, profit, and the profit margin as a percentage. A switch picks a month, a quarter or a year, with arrows to step back through earlier periods, and each figure shows its change from the period before. Clicking any figure, in the chart or the statement, opens the entries behind it, each linking to its invoice or bill.

## Constraints

- Every figure comes from the books, never worked out again from the invoices and bills.
- Revenue counts when an invoice is issued, and expenses on the bill date, so the page explains in one line that profit isn't the same as cash.
- The expense categories use the same colors as the spending chart in the dashboard's Money section.
- The chart matches the dashboard's other charts: the same chart library, the brand's colors in light and dark mode, and the same tooltips.
- A change from a period with nothing in it shows as new, never as a percentage, and nothing divides by zero.
- Every unit test, old and new, runs in under a second on this computer, because CI runs on a much slower machine.
- No new dependencies unless the plan makes the case for one.

## Not in this change

- Budgets, or comparing against a budget.
- A cash basis view.
- Exporting or printing the statement.

## Success criteria

1. npm run check passes.
2. Each month's revenue and expenses match the books' entries for that month exactly, and the statement adds up.
3. Clicking a figure lists exactly the entries behind it.
4. The month, quarter and year switches and the arrows show the right periods, with the right changes from the period before.
5. On a fresh copy with the sample data, the chart shows a full year and the page looks like it belongs in the app.

## Decisions

- The page reads its figures from the books server-side: one new read-only profit-and-loss route over a date range returns revenue, expenses by category, profit and margin — for the chosen period and for each of the chart's 12 months — computed from the journal entries through the books' own helpers, and the drill-downs reuse the existing entries route; nothing is re-derived from invoices and bills.
- Periods are calendar periods — a month, a calendar quarter (Jan–Mar, and so on) or a calendar year — the switch opens on the current month, and the arrows step back one period at a time and forward again, stopping at the current period; a period with no entries shows zeros.
- Each statement figure's change is against the immediately previous period of the same kind — the previous month, quarter or year; when that earlier figure is zero or its period is empty the change reads "New" and no percentage is computed; profit's change is a money difference and margin's is in percentage points, because a percentage against a negative or empty base means nothing.
- The statement follows the accounts exactly: revenue is the Revenue account (invoice subtotals, tax excluded), expenses are the six expense accounts (bill totals, tax included), profit is revenue less total expenses and margin is profit over revenue, with no tax row of its own.
- Clicking a figure opens exactly the entries behind it for exactly that period — revenue's, one category's, all six categories' for total expenses, and profit's as revenue's plus the expenses' — each row linking to its invoice or bill, and the list totalling the figure it came from.
- `docs/spec.md`'s out-of-scope line is narrowed from "reports beyond the dashboard" to "reports beyond profit and loss" — this change builds a report beyond the dashboard — and budgets, a cash basis view and exporting or printing the statement join the list from the intent's "Not in this change".
- The two chart marks the intent leaves open are pinned in `look-and-feel.md` decision 30: revenue Sea Green and the profit line Coral, the tones the cash flow chart uses for money in and for its balance, beside the expense stack's six category colors.
- New design decisions continue each area file's own numbering — `accounting.md` gains 13–15 and `look-and-feel.md` gains 30 — so every "file decision N" reference keeps landing where it points.
