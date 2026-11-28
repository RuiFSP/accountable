# Plan: cash flow

The build of [intent.md](intent.md) against [docs/spec.md](../../spec.md) with the area files the Design stage updated: [dashboard.md](../../specs/dashboard.md) decisions 24–26, [company-settings.md](../../specs/company-settings.md) decision 27, [look-and-feel.md](../../specs/look-and-feel.md) decision 28, and the cash flow parts of [design.md](../../specs/design.md) and [running.md](../../specs/running.md). The specs are the authority: where the build finds them wrong, it surfaces the conflict with the person instead of deciding. No new dependency: Recharts already draws bars, lines, dashed strokes and filled areas.

## Files that change

Backend:

- `backend/app/db.py` — `opening_balance_cents` and `opening_balance_date` on `company_settings`, as design.md has them.
- `backend/migrations/versions/0011_cash_flow.py` (new) — revises `0010` and adds the two columns empty; rows that predate the change gain no opening balance (company-settings decision 18), and nothing else is written: the sample row belongs to the seed.
- `backend/app/months.py` — the three forecast month ends from a fixed today: this month's end, then the next two (dashboard decision 25).
- `backend/app/cashflow.py` (new, above the areas) — every figure the chart draws: the money in and the money out of each of the 12 buckets, the balance line from the opening pair, the forecast's expected dates and the lists behind each forecast month, and the likely deals (dashboard decisions 24–26).
- `backend/app/stats.py` — `dashboard_payload` gains `"cash_flow"` from `cashflow.summary`, so the dashboard still comes from one connection and one set of figures.
- `backend/app/routes/company_settings.py` — the pair on `CompanySettingsIn` and `_checked`: both filled or both blank with one clear message, the amount within the money columns' limit and allowed negative for an overdraft, the date a plain calendar date (company-settings decision 27).
- `backend/app/seed.py` — `_settings_row()` gains the sample pair, its date read from the seed's own clock and set before the chart's first month (decision 18, running.md's sample data).

Frontend:

- `frontend/src/api/client.ts` — `CompanySettings` and `CompanySettingsInput` gain the pair; `DashboardPayload` gains `cash_flow` with its month rows, balance points, forecast month lists and deals.
- `frontend/src/lib/settings.ts` — the pair in `SettingsForm`, the both-or-neither rule with the backend's message, and a signed amount parse; `parseUsdToCents` stays positive-only, since prices and payments must never take a minus.
- `frontend/src/lib/charts.ts` — `cashFlowRows()` maps the payload to the chart's points with the existing month labels; the tooltip and axis constants stay the ones every chart uses.
- `frontend/src/components/CashFlowChart.tsx` (new) — the chart: money in and money out bars, the balance line, its dashed forecast, the likely-deals band behind a switch, and a forecast month's list in the shared `Modal`. Its own file so `Dashboard.tsx` stays within the complexity limit.
- `frontend/src/pages/Dashboard.tsx` — the chart at the top of `MoneySection`, under the Money heading and above the two halves (dashboard decision 8).
- `frontend/src/pages/Settings.tsx` — the two fields in the company details form, saved with the one Save; the `sampleSettings` fixture gains the pair.
- `frontend/src/styles/brand.css` — the section's styles on the existing tokens; the marks take `--color-sea-green`, `--color-marigold`, `--color-coral` and `--color-cerulean` in both modes, no new color (look-and-feel decision 28).

Tests, named in Proof: new `backend/tests/test_cashflow.py` and `frontend/src/components/CashFlowChart.test.tsx`; extended `test_dashboard.py`, `test_company_settings.py`, `test_months.py`, `test_seed.py`, `test_migrations.py`, `frontend/src/lib/charts.test.ts`, `frontend/src/lib/settings.test.ts`, `frontend/src/pages/Dashboard.test.tsx`, `frontend/src/pages/Settings.test.tsx`, `e2e/dashboard.spec.ts`, `e2e/settings.spec.ts`.

Docs: `docs/STATUS.md` at the end. The specs were written at Design and change only if the build finds a conflict, which is raised with the person first.

## Order of work

Each phase ends with the tests named in Proof for it passing and the earlier ones still passing.

1. **The opening balance fields.** The two columns in `db.py`, migration `0011`, the pair rule and the amount limit on `PUT /api/settings`, the twin rules in `lib/settings.ts` with the signed parse, and the two fields on the Settings form with `sampleSettings` updated.
2. **The month maths.** `months.py`'s three forecast month ends, from a mid-month today and from a today that is a month end.
3. **The figures on the backend.** `cashflow.py` in the shape the spec fixes — history buckets from `payments.paid_on` and `bills.paid_date`, the balance line anchored on the opening pair, the forecast's expected dates, the per-month lists, the deals — wired into `dashboard_payload` beside the figures already there.
4. **The sample.** `_settings_row()`'s pair from the seed's own clock, so a reset starts the chart right on whatever day it runs.
5. **The chart.** The payload types, `charts.ts`'s mapping, `CashFlowChart` mounted at the top of `MoneySection`, and the styles on the existing tokens.
6. **The full check.** `npm run check`, everything it finds fixed, `docs/STATUS.md` updated. The plan ends with the build; ui-check, the review and `docs/IMPROVE.md` come later.

## Risks

1. **One clock for "today".** The whole dashboard payload already takes its day from the server (`date.today()`): the won buckets, the overdue windows, the 30-day timeline. The cash flow joins it, so one payload never mixes two days, and nothing is stored, so the next load is right. The known cost is the one every figure already has — on Render the day is UTC, so around midnight UTC and a month boundary the current month is the server's. Every cash flow test passes `today` explicitly, so the rules are proven whatever the machine's clock says. Wanting the page's day instead would change every dashboard figure at once, not just this chart.
2. **The pair rule is written twice, and the amount can be negative.** `_checked` in the route and `SettingsForm` in `lib/settings.ts` each hold it with the same message text, as the accent's 4.5:1 check already does. The signed parse is the settings form's own: `parseUsdToCents` refuses a minus on purpose, and widening it would let a negative price through Products and Bills.
3. **Complexity at most 15 per function.** `cashflow.summary` is a composer over small helpers — the history buckets, the balance line, one expected date per invoice, the forecast lists, the deals — and the chart is its own component file, so neither `stats.py` nor `Dashboard.tsx` grows a long function.
4. **What the payload carries.** The lists behind a forecast month travel with the dashboard load, since the click must never refetch; only the three forecast months are listed, so an invoice or bill due after them costs nothing and stays outside the chart (decision 25). The deals come once as the band's own data, so the switch is pure display.
5. **Date arithmetic with no timezone in it.** Due dates, payment dates, paid dates and the opening date are plain calendar dates (design.md), so the arithmetic is too: "never before tomorrow" and "today's balance" come from the one `today` the payload already uses. Overdue items landing on tomorrow, the current month's partial bars and the first dashed point at this month's end are what the fixed dates pin.
6. **Sample data that starts the chart right.** `_settings_row()` must not hard-code a date: the chart's first month moves with the reset, so the pair's date comes from the seed's clock and sits before it. The seed test asserts the pair is there and correctly dated on whatever day it runs, and that a reset restores it, rather than pinning a literal.
7. **The migration's number.** `0011` revises `0010` the way `0010` revises `0009`. A neighbouring branch in flight collides in the known way and is renumbered at the merge, as the invoice migrations were.
8. **One chart, no new dependency.** A single Recharts `ComposedChart`: the two bars, the balance line, the forecast as a second line with a dashed stroke, and the band as a filled area stacked above the forecast — drawn apart, so the line's values never move when the switch flips (decision 26). The switch is local state, off by default on every load, and the month list comes from the payload already loaded.
9. **The look.** The four marks are the existing tokens in both modes, so `colors.test.ts`, the contrast tests and the dark-mode block gain nothing new and nothing raw; the hover takes `TOOLTIP_STYLE` and `AXIS_TICK`, so it reads like every other chart's. The band's lighter fill is its token at a fill opacity, not a new hex.
10. **The gates.** Coverage at least 80%, complexity at most 15 per function, ty and gitleaks clean, and every unit test — old and new — under a second: the cash flow tests use fixed dates and a handful of rows, never a year of them. `npm run check:quick` runs as each phase lands; the full `npm run check` closes the build, and with no more than two test runs going at once on this computer it can wait for a turn — start it with a generous timeout or in the background.

## Proof

Backend unit tests, pytest:

- `backend/tests/test_cashflow.py` (new), every date fixed — each past month's money in equals the payments' `paid_on` amounts in that bucket and money out the paid bills' totals by `paid_date`, to the cent, and a row outside the 12 months is in no bar (criterion 2); with no pair the payload carries money in and money out and no balance points and no forecast; a pair dated after today is the same until its day arrives; with a pair there is no point before the opening month, that month's point is the opening balance plus the payments received and less the paid bills since the date — those before the chart's window included — later points carry each later month's money in and money out, and a negative opening balance is carried and takes the line below zero (criterion 4); with a customer's two fully paid invoices 10 and 0 days late, an open invoice due D lands at D+5, paying early counts negative, and a customer with no fully paid invoice takes the all-customer average; an invoice due yesterday and a bill due today both land tomorrow, a bill due next week lands on its due date, nothing lands before tomorrow, and on a month's last day everything due today or earlier lands in the next forecast month (criterion 3); each forecast month's end is today's balance plus the invoices expected up to it and less the bills expected by then, and an invoice due after the third month end adds nothing and appears in no list; the lists carry the invoice's number, expected date and unpaid balance, the bill's supplier, due date and total, and the deals as value times probability expected on the close date plus the settings' payment terms; the forecast figures are identical with and without the deals in the payload, since the band never enters the line (criterion 4).
- `backend/tests/test_dashboard.py` (extended) — the payload carries `cash_flow` beside `money` and `payables`; its 12 months match the payments and paid bills behind the payments and spending figures; its three forecast month ends from a fixed `today` are this month's end and the next two.
- `backend/tests/test_company_settings.py` (extended) — the pair saves with the rest and comes back on GET; both blank saves; a half-filled pair, either way round, is refused with its message and the stored row is unchanged; a negative amount within the limit saves and an amount past it is refused; a save that changes nothing leaves the last-change line alone.
- `backend/tests/test_months.py` (extended) — three forecast month ends from a fixed mid-month today and from a today that is a month end (Jan 31 giving Jan 31, Feb 28, Mar 31).
- `backend/tests/test_seed.py` (extended) — the sample settings row carries the pair, dated before the chart's first month on the day the seed ran, and a reset restores it.
- `backend/tests/test_migrations.py` (extended) — a database at `0010` upgrades to `0011` with its rows intact and both new columns empty, and the schema the migrations build is the one `db.py` defines.

Frontend unit tests, Vitest:

- `frontend/src/components/CashFlowChart.test.tsx` (new) — 12 months of bars and the balance line from a fixture payload; with no balance in the payload, no line and no forecast are drawn while the bars still are; the forecast is a dashed line from today's balance over the three month ends; the switch starts off and turning it on adds the band while the forecast line's values are unchanged (criterion 4); hovering a month shows its figures in the shared tooltip style; clicking a forecast month opens the modal listing the invoices, bills and deals with their dates and amounts, and a past month opens none; the four marks take the brand's tokens and no raw hex (decision 28).
- `frontend/src/lib/charts.test.ts` (extended) — `cashFlowRows` keeps the months in order with their labels, keeps cents as numbers, carries each forecast month's list, and a negative balance formats below zero.
- `frontend/src/lib/settings.test.ts` (extended) — both-or-neither with the backend's message; a signed amount parses; `parseUsdToCents` still refuses a minus, so prices and payments are untouched.
- `frontend/src/pages/Dashboard.test.tsx` (extended) — the chart is the first thing in the Money section, above the two halves, and its figures come from the payload.
- `frontend/src/pages/Settings.test.tsx` (extended) — the two fields load from the payload, save with the company details and come back; a half-filled pair shows the server's message and keeps what was typed; a save that changes nothing leaves the last-change line as it was.

End-to-end tests, Playwright in `e2e/`:

- `e2e/dashboard.spec.ts` (extended) — on fresh sample data the chart shows the 12 months of history and the three forecast months and sits above the two halves (criterion 5); each past month's money in and money out match the payments and paid bills behind them, read through the API (criterion 2); hovering a month shows its figures; clicking a forecast month lists the invoices and bills behind it — the month found in the payload, so the test holds on a month's last day — and the deals behind the band; flipping the switch adds the band and the forecast line keeps its values (criterion 4); clearing the pair on the Settings page leaves money in and out with no balance line, and setting it again brings the line back.
- `e2e/settings.spec.ts` (extended) — the amount and the date save and survive a reload; a half-filled pair is refused with its message and nothing is stored; a save that changes nothing leaves the last-change line alone.

Success criterion 1 — `npm run check` passing — is the end of the build, and the tests above are the evidence for the other four.
