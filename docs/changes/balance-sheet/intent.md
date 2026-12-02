# Intent: balance sheet

## Problem

Nobody can see what the business owns and what it owes on a given day, or see for themselves that the books balance.

## Proposed outcome

The Balance sheet page under Accounting shows two columns side by side. On the left, what the business owns: Cash and Receivable. On the right, what it owes and what belongs to the owner: Payable, Tax payable, Owner's equity and the profit to date. Each column's total sits at the bottom, with a clear mark when the two are equal. Above the columns, two stacked bars of the same height, one for each side, are made of the accounts in their own colors. A slider runs across the last 12 months, stopping at each month's end and at today. Moving it redraws the bars and the figures for that date, so you can watch the business change month by month and stay balanced. Clicking any figure opens the entries behind it, up to that date.

## Constraints

- Every figure comes from the books, as they stood at the end of the chosen date.
- The profit to date is all revenue less all expenses up to that date, since the books are never closed.
- If the two sides ever differ, the page says so plainly, with the difference, rather than hiding it.
- The slider works with the keyboard as well as the mouse.
- The bars match the dashboard's charts: the same chart library, the brand's colors in light and dark mode, and the same tooltips.
- Every unit test, old and new, runs in under a second on this computer, because CI runs on a much slower machine.
- No new dependencies unless the plan makes the case for one.

## Not in this change

- Comparing two dates side by side.
- Financial ratios.
- Exporting or printing the statement.

## Success criteria

1. npm run check passes.
2. For every date on the slider, each account's figure matches its balance in the books on that date, and the two sides are equal.
3. Clicking a figure lists exactly the entries behind it up to that date.
4. On a fresh copy with the sample data, the bars and columns are full for every month and the page looks like it belongs in the app.

## Decisions

- One new read-only route under `/api/accounting`, `GET balance-sheet?day=YYYY-MM-DD`, answers with the day actually read, the five accounts' balances (cash, receivable, payable, tax_payable, owners_equity), the profit to date — revenue less the six expense accounts through that day, since the books are never closed — both totals and their difference, all from one read of the journal lines dated on or before the day, so the two sides are equal by construction while every entry balances and the page compares the figures it is given instead of re-deriving them from invoices and bills; the page always sends the day it is showing rather than leaving the server to its own clock, a later day is read as today, and the reply's day is the day the page shows, so the figures and the date above them always agree — the rule Aged balances learned the hard way — and because the day is a parameter the tests pass fixed dates instead of freezing one.
- The slider's stops are the twelve calendar months every other chart in the app shows — the last twelve, ending with this one — each month stopping at its month's end, with a month's end that hasn't arrived read as today, so today is always the last stop, a stop that would repeat collapses to one and no stop falls on a day the books haven't reached; the page opens on today and keeps the day in the page's query string (`day=YYYY-MM-DD`) like the Aged balances day, so refresh, back and a link from elsewhere land on the same day rather than at whichever stop the component seeded once, and the control is one `<input type="range">` stepped over the stops' indices — the arrows, Home and End move it as well as the mouse, and its accessible value carries the date rather than an index nobody sees.
- Every figure — the column totals among them — opens the entries behind it up to that day through the existing entries route, asked for the accounts behind that figure with the day as the upper bound and no lower one, the client paging until it holds them all and reading them oldest first like a ledger: each line signed in its own account's direction so the list totals the figure it came from and each row links to its invoice, payment or bill; profit's dialog reads revenue's lines plus the six expense accounts', and a column total's reads every account on that side together, with the dialog taken from the Profit and loss drill-down and shared rather than copied now that there are two of them.
- The two bars are drawn with Recharts on one shared scale — equal sides stand the same height, a difference shows as the shorter one — carrying the dashboard's chart tooltip in both modes; each figure keeps one color of its own, pinned in `docs/specs/look-and-feel.md` with no new color: Cash Cerulean, Receivable Sea Green, Payable Marigold, Tax payable Raspberry, profit Coral (the tone the profit and loss line already runs) and Owner's equity the quiet ink-muted tone the way Other, New and Draft are quiet — cool on the left, warm on the right — and a profit that has gone negative draws its part below the zero line instead of as a positive block, so the bars never claim more than the books hold while the columns below carry the arithmetic exactly.
- `docs/spec.md` and the area files keep pace: its out-of-scope line drops "— the balance sheet" so it reads "reports beyond profit and loss", exporting or printing gains the balance sheet beside the other two reports, and comparing two dates and financial ratios join the list from this intent's "Not in this change"; its Accounting bullet carries the built page and the new route among the figures the backend gives, `docs/specs/accounting.md`'s placeholder bullet and decision 11 stop calling Balance sheet the page still to come, the areas index line names it, the new design decisions continue each area file's own numbering — `accounting.md` after 24, `look-and-feel.md` after 32 for the six colors — and the end-to-end assertion that the page still promises what it will show goes with the placeholder it replaces.
- The sample data promise is criterion 4's own: `running.md` says the balance sheet's bars and columns carry all six figures on each of its twelve days from the first visit, and if any stop comes up empty the seed gains what fills it the way Aged balances gave its two missing buckets the unpaid bills they needed, with `backend/tests/test_seed.py`'s pinned counts updated in the same change.
- The root `README.md` still calls Balance sheet "the one report page still to come"; it sits outside `docs/` and is `docs/IMPROVE.md` step 5's pass at Deploy, so this change touches `docs/spec.md` and `docs/specs/` only and the README is brought up to date before the merge.
