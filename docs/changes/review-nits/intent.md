# Intent: the standing review nits

## Problem

Four merged changes each left review nits standing, recorded in `docs/STATUS.md` as "for the person": profit and loss (1), journal (2), aged balances (4) and balance sheet (3). Every Important finding was fixed before its merge; these ten are the residue. They are small, but each one is a place where the code, the docs and the reviews disagree — a sentence a future builder would implement literally, a link that stops one record short, an assertion that pins the easy half of a rule.

## Proposed outcome

All ten taken, each with the test the review implies where code changes, and `docs/STATUS.md` updated to say which nits are now taken and which (if any) remain — so nothing is left "standing" without a sentence someone can find.

## The ten, as the reviews state them

1. **Profit and loss — the forward arrow can pass today.** `frontend/src/lib/pl.ts` `nextPeriod` only stops when the period *is* the one holding today, so a `?kind=&on=` naming a future period keeps the arrow enabled and steps further into the future, showing zeros for periods `docs/specs/accounting.md` decision 20 says the arrow stops at. Clamp a future period to the current one (decision 20's rule), in `lib/pl.ts` where the period maths lives, with `pl.test.tsx` covering a future month, quarter and year and `ProfitAndLoss.test.tsx` covering the page's step from such a URL.
2. **Journal — the server's reason is hidden.** `frontend/src/pages/accounting/Journal.tsx` (~line 129) shows the fixed "Could not load entries." where `Ledger.tsx` (~line 208) shows `error.message`, so a backwards date range or an unknown `?account=` loses "The from date must be on or before the to date." / `Unknown account "x".` behind a generic line. Show the server's sentence with the generic line as the fallback for a non-Error, as Ledger does, and cover it in `Journal.test.tsx` with a refused read.
3. **Journal's plan is missing a file.** `docs/changes/journal/plan.md`'s "Files that change" omits the `api.bills.get` the build added in `frontend/src/api/client.ts`. Add it, counted from the code rather than from memory.
4. **Aged balances — no backend case for an empty day.** `backend/tests/test_aged_balances.py` never asserts the route's own zero path: a day with nothing outstanding must reply `rows: []`, the five buckets each zero and `total_cents: 0`. The page's empty state is covered only by a stubbed reply.
5. **Aged balances' plan claims files it did not touch.** `docs/changes/aged-balances/plan.md` (~line 38) lists `frontend/src/pages/Accounting.tsx` and `frontend/src/pages/accounting/ReportPlaceholder.tsx` as "Untouched"; the build edited both (comments only). Correct the list to what the build did.
6. **The aging colour cast hides an unknown bucket.** `frontend/src/pages/Dashboard.tsx` (~line 175) and `frontend/src/pages/accounting/AgedBalances.tsx` (~line 49) do `AGING_COLORS[bucket as AgingBucket]`, so an unexpected bucket string from the API yields an `undefined` fill and an invisible segment where the old index-based colours always painted. Put one safe accessor beside `AGING_COLORS` in `frontend/src/lib/invoice.ts` — a bucket it does not know still gets a defined colour rather than nothing — and use it at every site that casts, with a test for the unknown-bucket path.
7. **The strip test pins the names, not the ramp.** `frontend/src/pages/accounting/AgedBalances.test.tsx` (~lines 210-217) asserts the five totals and that a `.chip-dot` exists, but never that each dot wears `AGING_COLORS[bucket]` — the rule intent calls "a color is never the only name it carries". Assert each dot's background against the ramp.
8. **Balance sheet — decision 27 describes the wrong signing.** `docs/specs/accounting.md` decision 27 says each line is "signed in its own account's direction", but expense lines inside profit's and the right column's lists are signed by the *figure's* direction so the list totals it (`frontend/src/lib/balance.ts`). Reword the mechanism clause to what the code does while keeping "so the list totals the figure it came from"; `docs/changes/balance-sheet/intent.md` keeps the original ask on the record, the way aged balances' decision 22 keeps its own.
9. **A bill row stops at the Bills tab.** `frontend/src/pages/accounting/BalanceSheet.tsx` `rowLink` sends a bill to `/money/bills`, although the entries read already carries `record_path = /money/bills/{id}` and uses it for every other kind — so on a new page one record a click cannot reach. Link to the bill itself, keeping the tab as the fallback when there is no path, and cover it in `BalanceSheet.test.tsx`.
10. **"In this period" on a single-day figure.** `frontend/src/components/EntriesDialog.tsx` (~line 66) always says "No entries in this period.", which reads wrong on a balance-sheet dialog titled by one day ("Cash · Dec 2, 2026"). Give the empty line a prop that defaults to today's sentence so Profit and loss is unchanged, and pass a point-in-time sentence from the balance sheet, with both cases tested.

## Constraints

- Fix these ten and nothing else: no drive-by refactors, no rewording beyond what each nit names.
- `backend/tests/test_books_checks.py` is frozen (the books' checks) — as for every change.
- Every unit test, old and new, runs in under a second on this computer.
- No new dependencies.
- Where code changes, the test that would have failed before it: a fix with a test that never fails is not evidence the fix landed.
- Counts in `docs/` come from counting the code, never from memory (AGENTS, Numbers in docs).

## Not in this change

- Anything the four reviews raised as Important — all were fixed before their merges.
- The other standing observations the reviews marked "left alone" or "taste, no rule broken".
- Reworking the four changes' behaviour beyond nit 1.

## Success criteria

1. `npm run check` passes (the person's gate; the factory runs `check:quick`).
2. Each of the ten nits is fixed, and each code fix has a test that fails against the pre-fix code.
3. `docs/STATUS.md` records which nits are now taken and which remain, so nothing is left standing without a sentence someone can find.
4. The only spec edit is decision 27's mechanism clause (nit 8); no new decisions, no other area file moved.

## Decisions

- Nit 1's `pl.test.tsx` is `frontend/src/lib/pl.test.ts` — the period maths' tests live there as `.ts`, and no `.tsx` of that name exists.
- The clamp runs where the page reads the period (`periodFromQuery` opens a future `?kind=&on=` on the period holding today, of that kind) and inside `nextPeriod` (a step never lands past it); the query string itself is not rewritten, so refresh, back and an outside link keep their address and clamp the same way on every render.
- A bucket the ramp does not know gets the ramp's own alarming end, `AGING_COLORS["over 90"]` — a defined token from the five look-and-feel decision 32 pins, rather than a colour the aging bars have never used.
- The balance sheet's point-in-time empty line reads "No entries on this day."; Profit and loss keeps "No entries in this period." through the prop's default, so its dialog and tests do not move.
- The Journal fix is pinned on both of its branches: the refused read's own sentence, and the generic line kept for a failure that carries no message.
- The docs pass reaches past the nit-fix criterion 4 ("the only spec edit is decision 27's mechanism clause"): `accounting.md` decision 20 now names a pair still to come and decision 27 the shared dialog's empty line, both extending decisions that already exist — no decision added, no area file created or moved. `docs/spec.md` needs nothing, since it describes no period stepping, dialog wording or error copy, and the Journal's server sentence gets no line of its own because the section gives no page's error copy a home.
