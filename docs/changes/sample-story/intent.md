# Intent: one story in the sample data

## Problem

The sample data for quotes and invoices was written separately, one feature per branch, and the two describe different events. A deal won in the last three months carries an accepted quote offering product lines and an invoice whose single line is the deal's name at its value: the same win, two documents that cannot both be right. Nothing pinned the values either — the accepted quote's subtotal only had to round to the deal's value — so the numbers a person compares across the deal, the quote, the invoice and the dashboard were held together by hand.

## Proposed outcome

The sample data tells one story. Every won deal from the last three months has an accepted quote and an invoice with the same lines and the same value as the deal: the quote that won the deal offers the lines, the invoice bills the same lines, and the deal's value, the quote's subtotal and the invoice's subtotal are one number, before tax. The dashboard's figures agree with each other: what was won is what was invoiced, month by month, what came in plus what is still owed is what was issued, and every figure on it adds up to the bars beside it.

## Decisions the prompt leaves open

1. **The last three months is 92 days** — the longest three calendar months can be — so the same won deals fall inside the window whatever day the seed runs. The sample's four most recent wins (0, 30, 61 and 91 days back) carry accepted quotes; the next win, four months back, carries its invoice and no quote.
2. **"The same lines" is the same products, quantities and unit prices**, in the same order, and both documents name each line after its product: the quote line carries the name in its product column with the product's description beside it, and the invoice line carries it as its description — the way the invoice form writes a line added from a product.
3. **The value is exact, not rounded.** The spec's accept rule rounds the subtotal to the nearest dollar; the sample's values are whole dollars, so the deal's value, the quote's subtotal and the invoice's subtotal are the same number of cents with nothing to round.
4. **The older wins keep their invoices as they are** — one line carrying the whole deal's value, the shape invoices decision 2 starts from — so the invoices change's sample stays whole: the paid, part paid, overdue and draft spread and its thirteen payments are untouched.
5. **"The dashboard's figures agree with each other" is pinned on the sample**, in `backend/tests/test_seed.py`, which runs the real seed: the won figure agrees with the funnel chip and the monthly bars, what was won agrees with what was invoiced month by month before tax, what came in plus what is still owed agrees with what was issued, the aging bars add up to what is owed with the overdue figure as the rest, the payments chart is every payment, the pipeline agrees with the funnel bars, and the suppliers' three figures add up.

## Not in this change

- The dashboard's layout, its charts or any figure's wording.
- What any quote or invoice is about: the products, the deals and the payment spread stay as the quotes and invoices changes wrote them, apart from the shared lines.
- Older wins gaining quotes; the spec has quotes only on the last three months' wins.

## Success criteria

1. `npm run check` passes.
2. Every won deal from the last three months has one accepted quote and one invoice, their lines are the same products, quantities and prices, and the deal's value, the quote's subtotal and the invoice's subtotal are the same number of cents.
3. On the seeded sample the dashboard's figures agree with each other as decided above, and the tests that pin it fail if the sample drifts from the story.
