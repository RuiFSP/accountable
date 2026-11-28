# Intent: cash flow

## Problem

The dashboard shows what customers owe us and what we owe suppliers, but not the question a small business asks every week: how much cash will we have, and when?

## Proposed outcome

A cash flow chart at the top of the dashboard's Money section. For each of the last 12 calendar months it shows the money that came in from customers' payments and the money that went out on paid bills, and a line for the cash balance at the end of each month — the current month counting only what has happened so far. From today's balance the line continues as a dashed forecast over three more month ends — this month's end, then the next two — built from the open invoices and the unpaid bills. A switch adds the likely deals as a lighter band on top of the forecast. Hovering a month shows its figures, and clicking a forecast month lists the invoices, bills and deals behind it.

## Constraints

- The balance starts from an opening cash balance and the date it applies to, entered once in Settings as two optional fields. The balance is the cash at the end of that day: the line is drawn from that month onward and not before it, and every month end after it counts all the payments received and all the paid bills since that date, however far back, not only the ones in the visible months. Without one, the chart shows money in and out with no balance line.
- Money in is the payments received, by payment date. Money out is the paid bills, by the date they were paid.
- In the forecast, each open invoice's unpaid balance is expected on its due date plus that customer's average days late over the invoices they've paid in full — signed days, so paying early pulls the expectation earlier — or the average over all customers' fully paid invoices if they have none of their own, and never before tomorrow. Each unpaid bill is expected on its due date, and never before tomorrow.
- Likely deals are the open deals' value times their probability, expected on the close date plus the payment terms in Settings. They're off by default and drawn apart from the forecast, so the forecast stays what the invoices and bills say.
- The backend works out every figure when the dashboard loads. Nothing is stored, and the chart only draws what the backend sends.
- The chart matches the dashboard's other charts: the same chart library, the brand's colors in light and dark mode, the same tooltips, and the same 12 monthly buckets every other chart uses.
- The sample company has an opening balance, so the chart shows a full year of history and three months of forecast from the first visit.
- Every unit test, old and new, runs in under a second on this computer, because CI runs on a much slower machine.
- No new dependencies unless the plan makes the case for one.

## Not in this change

- Bank feeds or reconciling with a bank statement.
- Scenarios, such as what happens if a big customer pays late.
- Predicting recurring bills that haven't arrived yet.

## Success criteria

1. npm run check passes.
2. Each past month's money in and money out match the payments and paid bills exactly.
3. Tests with fixed dates prove where each open invoice and unpaid bill lands in the forecast, including overdue ones and customers with and without a payment history.
4. The balance line starts from the opening balance in Settings, and turning likely deals on or off doesn't change the forecast line.
5. On a fresh copy with the sample data, the chart shows a year of history and three months of forecast, and looks like it belongs on the dashboard.
