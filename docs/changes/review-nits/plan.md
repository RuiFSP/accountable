# Plan: the standing review nits

Based on [intent.md](intent.md) with its decisions, and [docs/spec.md](../../spec.md) with [accounting.md](../../specs/accounting.md) — the only area file the change moves, decisions 20 and 27, both clauses the intent's Decisions record as reaching past the nit-fix criterion. The specs are the authority: where this plan and them disagree, the spec wins, and any correction the build needs goes in `docs/STATUS.md` in the same change. No new dependency, no schema, no migration, no new route and no seed edit: five of the ten are code fixes inside pages that already exist, two are the tests the reviews asked for, three are documents that disagree with the code, and the docs pass then carries the two spec sentences. `backend/tests/test_books_checks.py` stays frozen. Every count below comes from the code or the command that produced it (AGENTS, Numbers in docs).

## Files that change

### Backend — tests

- `backend/tests/test_aged_balances.py` — one new case, `test_a_day_with_nothing_outstanding_answers_the_empty_reply` (nit 4): a day before the fixture's first entry, read for both sides, asserting the route's own zero path — `rows: []`, the five buckets each zero, `total_cents: 0` — with `invoice_state.AGING_BUCKETS` named from the code rather than repeated. The file's other cases do not move.

### Frontend — the five code fixes

- `frontend/src/lib/pl.ts` (nit 1) — `clampToCurrent`, a period after the one holding today read as that one, applied where the page reads the period (`periodFromQuery`) and inside `nextPeriod`, so a future `?kind=&on=` opens on the period holding today and a step never lands past it. The query string is not rewritten: refresh, back and an outside link keep their address and clamp the same way on every render. `periodFromQuery`'s comment carries the rule.
- `frontend/src/pages/accounting/Journal.tsx` (nit 2) — the error line shows `query.error.message` with "Could not load entries." as the fallback for a failure that carries no message, the way `Ledger.tsx` already does.
- `frontend/src/lib/invoice.ts` (nit 6) — `agingColor(bucket)` beside `AGING_COLORS`: the ramp's colour for one of the five, and the ramp's alarming end (`AGING_COLORS["over 90"]`) for a bucket it does not know, so an unexpected string from the API paints a segment instead of leaving it invisible.
- `frontend/src/pages/Dashboard.tsx` and `frontend/src/pages/accounting/AgedBalances.tsx` (nit 6) — both cast sites take `agingColor(row.bucket)` / `agingColor(part.bucket)`; the Aged balances page's local `bucketColor` wrapper goes with the cast. `AgedBar.tsx` is not one of them: it fills from `AGING_BUCKETS`' own values, so it never casts.
- `frontend/src/pages/accounting/BalanceSheet.tsx` (nits 9 and 10) — `rowLink`'s bill branch takes `entry.record_path ?? "/money/bills"`, so a bill row opens the bill and keeps the tab for a reply that carries no path; the dialog takes `empty="No entries on this day."`.
- `frontend/src/components/EntriesDialog.tsx` (nit 10) — an `empty` prop defaulting to "No entries in this period.", so Profit and loss passes nothing and its dialog does not move.

### Frontend — the tests

- `frontend/src/lib/pl.test.ts` — "clamps a future month, quarter or year to the one holding today": `periodFromQuery` and `nextPeriod` for the three kinds (nit 1).
- `frontend/src/pages/accounting/ProfitAndLoss.test.tsx` — "stops a future period in the query string at the one holding today": the statement names the current period, the read asks for its window and the forward arrow is disabled (nit 1).
- `frontend/src/pages/accounting/Journal.test.tsx` — "shows the server's sentence when a read is refused" (nit 2) and "keeps the generic line when the failure carries no message".
- `frontend/src/lib/invoice.test.ts` — "gives a bucket it does not know a defined color from the same ramp" (nit 6).
- `frontend/src/pages/accounting/AgedBalances.test.tsx` — the strip's five dots asserted against `AGING_COLORS[bucket]` in ramp order, over the names and totals it already pinned (nit 7).
- `frontend/src/pages/accounting/BalanceSheet.test.tsx` — "links a bill row to the bill itself", "keeps the Bills tab as the fallback for a bill row with no path" (nit 9) and the empty line reading "No entries on this day." (nit 10); the bill fixture carries the path the entries read really sends (`/money/bills/{id}`) rather than the tab.
- `frontend/src/components/EntriesDialog.test.tsx` — "says the sentence it is given when the list is empty", with the existing default case still pinning "No entries in this period." (nit 10).

### Docs

- `docs/changes/review-nits/intent.md` (given) and this `plan.md`.
- `docs/changes/journal/plan.md` (nit 3) — `frontend/src/api/client.ts` joins "Files that change" with the one line the build added to it, `get: (id: number) => request<Bill>(\`/api/bills/${id}\`)`, counted from `git show e2ef05e`.
- `docs/changes/aged-balances/plan.md` (nit 5) — `frontend/src/pages/Accounting.tsx` and `frontend/src/pages/accounting/ReportPlaceholder.tsx` move out of "Untouched" and into "Frontend — edited" with the comment-only edits the build made, counted from `git show 5568692`.
- `docs/specs/accounting.md` (nit 8 and the docs pass) — decision 27's mechanism clause reworded to what `lib/balance.ts` does ("signed in the figure's own direction — debit less credit on the left, credit less debit on the right and for profit"), keeping "so the list totals the figure it came from"; decision 20 gains the pair still to come; decision 27's dialog sentence gains the empty line's two wordings. No decision is added and no other area file moves — the reach past criterion 4 is recorded under "Decisions" in the intent.
- `docs/STATUS.md` — what landed, which nits are taken and which remain, and the check's own numbers.

### Untouched

- `backend/app/` — no production code moves: the route's zero path (`_aged_totals([])`), the entries read and its `record_path` already do what the nits need.
- `backend/tests/test_books_checks.py` (frozen) and every other backend suite.
- `frontend/src/api/` — `api.bills.get` is listed in the journal plan, not added here.
- `frontend/src/pages/accounting/ProfitAndLoss.tsx` (the clamp lives in `lib/pl.ts`; the page already disables the arrow on the current period) and `frontend/src/pages/accounting/Ledger.tsx` (it already shows the server's sentence).
- `frontend/src/components/AgedBar.tsx` and its test, `Dashboard.test.tsx`, `Accounting.test.tsx`, `Ledger.test.tsx` — none of them casts or asserts anything this change moves; their pins stay green as they are.
- `e2e/` — no spec changes: the walks in Proof still pin the behaviour, including the two hrefs either side of nit 9.
- `docs/spec.md` and the other seventeen area files — checked against the ten, they already describe the merged product; only `accounting.md` moves.
- `package.json`, `pyproject.toml`, `uv.lock`, `scripts/` — no new dependency and no new script.

## Order of work

### Phase 1 — Profit and loss stops at today (nit 1)

1. `lib/pl.ts`: `clampToCurrent`, applied in `periodFromQuery` and `nextPeriod`.
2. `pl.test.ts` +1 and `ProfitAndLoss.test.tsx` +1 to the Proof below.

Done when: a future month, quarter or year in the query string opens on the period holding today with the forward arrow disabled; a past pair steps exactly as before — the existing anchor, mounted-route and stepping cases untouched and green — and the address is left alone, so refresh and back land on the period it names.

### Phase 2 — The Journal shows the reason (nit 2)

1. `Journal.tsx`: the server's sentence with the generic line as the non-Error fallback.
2. `Journal.test.tsx` +2: the refused read and the fallback.

Done when: a backwards date range or an unknown `?account=` puts the route's own sentence on the alert, a failure with no message still says "Could not load entries.", and nothing else on the page moved.

### Phase 3 — The aging colour accessor (nits 6 and 7)

1. `lib/invoice.ts`: `agingColor` beside `AGING_COLORS`; `invoice.test.ts` +1.
2. Both cast sites onto it — `Dashboard.tsx` and `AgedBalances.tsx`, whose `bucketColor` wrapper goes.
3. `AgedBalances.test.tsx`: each strip dot's background against `AGING_COLORS[bucket]`.

Done when: a bucket outside the five still paints with a defined token, the five keep their own colours — the dashboard's five fills, `AgedBar`'s five segments and the strip's new assertion all green — and no `as AgingBucket` cast is left in the pages.

### Phase 4 — The balance sheet reaches the record and says the day (nits 9 and 10)

1. `BalanceSheet.tsx`: `rowLink`'s bill path with the tab as the fallback; the dialog's `empty` sentence.
2. `EntriesDialog.tsx`: the `empty` prop defaulting to Profit and loss's wording.
3. `BalanceSheet.test.tsx` +2 and its empty line, `EntriesDialog.test.tsx` +1, and the bill fixture carrying the reply's real path.

Done when: a bill row opens `/money/bills/{id}` and a reply without a path still opens the tab; the day-titled dialog says "No entries on this day."; Profit and loss's dialog says "No entries in this period." exactly as before.

### Phase 5 — The backend's empty day (nit 4)

1. `test_aged_balances.py`: the route's zero path on both sides.

Done when: a day before the fixture's first entry answers `rows: []`, five zero buckets and `total_cents: 0`, and the file's other cases — the boundary walk, the totals read back against `books.balance`, the clock at call time, the refusals — are untouched and green.

### Phase 6 — The documents (nits 3, 5, 8 and the two spec sentences)

1. `docs/changes/journal/plan.md`: `client.ts` with the line counted from `git show e2ef05e`.
2. `docs/changes/aged-balances/plan.md`: the two files moved from "Untouched" to edited, counted from `git show 5568692`.
3. `docs/specs/accounting.md`: decision 27's mechanism clause (nit 8), then the docs pass's two sentences — decision 20's pair still to come, decision 27's empty line — each extending a decision that already exists.
4. The intent's Decisions note the reach past criterion 4; `docs/STATUS.md` at the end.

Done when: every file and figure in the three documents comes from the code or the command that produced it, no area file but `accounting.md` moves, and no decision is added.

### Phase 7 — Build

1. `npm run check:quick` — every gate but the end-to-end and the speed runs, which CI's `npm run check` and the lead's own machine take.
2. `npm run test:e2e:raw -- e2e/accounting.spec.ts` by name: the one spec over all four pages this change touches (check:quick skips the end-to-end; the runner forwards its arguments to Playwright and takes its own port slot and database).
3. Run each code fix's test with the source fixes reverted and see it fail there — the seven named in Proof — then restore the fixes: a fix with a test that never fails is not evidence it landed.
4. Time the new tests: each stays under the intent's second on this machine.
5. `docs/STATUS.md` with the result, the nits taken and any that remain.

Done when: `npm run check:quick` passes with the new tests in and criteria 1–4 hold. The plan ends with the build; ui-check and the review come later.

## Risks

Most damaging first.

1. **The clamp moves a pair the page was meant to keep.** A comparison against the wrong period — or a clamp that fires on a past pair — would make refresh, back and a second visit land on a different period than the address names (AGENTS, URL state; the MVP's New deal bug). Mitigation: compare `period.from` with the current period *of the same kind* and clamp only when it is later, so month, quarter and year each stop at their own window; leave the query string unwritten, so every render clamps the same address the same way; `pl.test.ts` keeps the past-pair cases green, `ProfitAndLoss.test.tsx` drives a future pair at one mounted route, and `accounting.spec.ts`'s "back and refresh keep the chosen period" still passes. Phase 1.
2. **The bill link moves the wrong page's links.** The end-to-end pins Profit and loss's Software figure at `/money/bills` and the balance sheet's row hrefs at `^/(money/|settings)`; moving both `rowLink`s, or neither, breaks one walk or leaves the nit standing. Mitigation: only `BalanceSheet.tsx` moves — Profit and loss keeps its own links exactly, as its intent recorded — and `/money/bills/{id}` meets the balance sheet's regex; `BalanceSheet.test.tsx` pins the bill's own page and the no-path fallback. Phase 4.
3. **The shared dialog's new prop moves Profit and loss's copy.** Passing the day's sentence from the balance sheet without a default, or with the wrong default, puts one page's wording under the other's title. Mitigation: the prop defaults to the sentence the dialog shows today, Profit and loss passes nothing, `EntriesDialog.test.tsx` pins both wordings, and `ProfitAndLoss.test.tsx`'s dialog cases are untouched and green. Phase 4.
4. **`agingColor` repaints one of the five.** A broken membership test or a wrong fallback would move a colour the brand pins (look-and-feel decision 32), where the review's complaint was only about a bucket outside the five. Mitigation: the accessor returns each known bucket's own colour, asserted for all five, and the alarming end only for one it does not know; the dashboard's five fills, `AgedBar`'s five segments and the strip's new ramp assertion stay green as they are. Phase 3.
5. **The Journal's message change shows something that is not a sentence.** The route's refusals are plain sentences, but a rejection that is not an `Error`, or a failure with no detail, must not put `undefined` or an object on the alert. Mitigation: `instanceof Error` with the generic line as the fallback, exactly the shape `Ledger.tsx` uses, and both branches tested — the refused read's sentence and the generic line for a string rejection. Phase 2.
6. **A document's count is written from memory.** The journal plan's file, the aged plan's two files and STATUS's test totals are all counts, and this repo has been caught wrong on each kind before (AGENTS, Numbers in docs). Mitigation: each comes from the command that produced it — `git show e2ef05e`, `git show 5568692`, and the `check:quick` run's own summary — and Proof lists test names read from the files rather than totals recited. Phase 6, 7.
7. **The frozen checks or the one-second rule.** `test_books_checks.py` must not move, and a new case that builds a year of rows or waits on a server would break the intent's second on this slower machine. Mitigation: the file is untouched, the new backend case runs on the fixture that file already seeds and the new frontend cases run on mocked fetch with fixed days, and the build times every new test against the intent's second. Phase 5, 7.

## Proof

`npm run check:quick` runs everything below except the end-to-end walk, which the build runs by name and which is otherwise left to CI's `npm run check` and the lead's machine; it fails if any of it fails. The intent's four criteria map to the tests that prove them:

1. **`npm run check` passes (the person's gate; the factory runs `check:quick`).** The whole suite — Prettier, ESLint, ruff, complexity, `tsc`, `ty`, gitleaks and both unit suites with 80% coverage — new tests included.
2. **Each of the ten nits is fixed, and each code fix has a test that fails against the pre-fix code.** The seven named below are run with the source fixes reverted and fail there — seven tests across six files — then pass with the fixes in: the fix's proof rather than a restatement. The two test-only nits (4 and 7) are proven by the test the reviews asked for, and the three docs-only nits (3, 5 and 8) by the document the nit names; none of those five has a fix to fail against.
3. **`docs/STATUS.md` records which nits are taken and which remain**, so nothing is left standing without a sentence someone can find — including the one nit from those four reviews this change does not take (`docs/changes/balance-sheet/plan.md`'s "Untouched" list).
4. **The spec edits are decision 27's mechanism clause and the two sentences the intent's Decisions record** — decision 20's pair still to come, decision 27's empty line: no new decision, no other area file moved, `docs/spec.md` untouched.

### Unit — backend (pytest)

- `backend/tests/test_aged_balances.py` — `test_a_day_with_nothing_outstanding_answers_the_empty_reply`: a day before the fixture's first entry, both sides, `rows: []`, the five buckets each zero and `total_cents: 0` (nit 4). Unchanged and still running: the boundary walk on both sides, the parts, rows and totals read back against `books.balance`, the order and its tie-breaks, the documents and their paths, the clock at call time, the unknown side's refusal and "the reply writes nothing".
- Unchanged and still running: `test_books_checks.py` (frozen), `test_accounting.py`, `test_profit_and_loss.py`, `test_balance_sheet.py`, `test_books.py`, `test_seed.py` and the rest of the backend suite.

### Unit — frontend (Vitest)

- `lib/pl.test.ts` — "clamps a future month, quarter or year to the one holding today": `periodFromQuery` and `nextPeriod` for the three kinds (nit 1); the existing anchor, mounted-route, stepping and stop-at-today cases untouched and green.
- `pages/accounting/ProfitAndLoss.test.tsx` — "stops a future period in the query string at the one holding today": the statement names the current period, the read asks for its window and the forward arrow is disabled (nit 1).
- `pages/accounting/Journal.test.tsx` — "shows the server's sentence when a read is refused" (nit 2) and "keeps the generic line when the failure carries no message".
- `lib/invoice.test.ts` — "gives a bucket it does not know a defined color from the same ramp": the unknown bucket against the ramp's token and all five known ones against their own (nit 6).
- `pages/accounting/AgedBalances.test.tsx` — the strip's five dots' backgrounds against `AGING_COLORS[bucket]` in ramp order, over the names and totals it already pinned (nit 7).
- `pages/accounting/BalanceSheet.test.tsx` — "links a bill row to the bill itself" at the bill's own path and "keeps the Bills tab as the fallback for a bill row with no path" (nit 9); the empty line reading "No entries on this day." (nit 10).
- `components/EntriesDialog.test.tsx` — "says the sentence it is given when the list is empty", with the default case still pinning "No entries in this period." (nit 10).
- The seven that must fail against the pre-fix source: the clamp (`pl.test.ts`), the future URL (`ProfitAndLoss.test.tsx`), the refused read (`Journal.test.tsx`), the unknown bucket (`invoice.test.ts`), the bill link and the empty line (`BalanceSheet.test.tsx`), the given sentence (`EntriesDialog.test.tsx`).

### End-to-end (Playwright, `e2e/`)

- `accounting.spec.ts`, run by name in the build — it walks all four pages this change touches: "the switch and the arrows walk month, quarter and year and back through earlier periods" (the forward arrow disabled at the current period), "back and refresh keep the chosen period", "clicking a figure lists exactly the entries behind it, linked to their records" (the Software figure's Bill link still `/money/bills`, since Profit and loss did not move), "the Journal lists the sample's entries newest first, fifty at a time" and "an entry's link opens the invoice or the bill behind it", "clicking a figure lists the entries the books hold for it up to that stop, totalling it" (every row's href matching `^/(money/|settings)`, which `/money/bills/{id}` meets), the two aged walks with the strip's five totals over the table, and no console errors on any of them.
- `security.spec.ts` — the five sampled `/api/accounting` routes still refuse without a token; `menu.spec.ts` — the sweep still shows all four pages in both themes.
- The rest of the suite — startup, crud, contacts, deals, pipeline, activities, dashboard, invoices, quotes, bills, payments, products, search, settings, sign-in, screenshots, readme-shots — untouched and left to CI's `npm run check` and the lead's machine.
