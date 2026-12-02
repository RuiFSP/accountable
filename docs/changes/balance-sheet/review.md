# Review — `balance-sheet` vs `main`

**Scope reviewed:** `git diff 1201ff0...HEAD` (33 files, +3383/−173), every changed file read in full, plus `docs/spec.md`, the touched area files (`accounting.md`, `design.md`, `look-and-feel.md`, `running.md`), `docs/STANDARDS.md`, `AGENTS.md`, `docs/REVIEW.md`, and `docs/changes/balance-sheet/{intent,plan,ui-check}.md`. Findings below; verdict is conditional — see "What I could not run".

---

## Important

1. **`docs/changes/balance-sheet/plan.md:62`** — risk 4 still says a right-column total fans out over "nine" accounts, but `figureAccounts("right_total")` returns **ten** (`frontend/src/lib/balance.ts:98`: three accounts + profit's seven, pinned by `frontend/src/lib/balance.test.ts:184-195`), and `docs/STATUS.md:1045` claims "Both lines now say ten" when plan.md line 62 still says nine. **Consequence:** a wrong count written into `docs/` (AGENTS.md, "Numbers in docs" — counts come from counting the code, never from memory) and a STATUS claim the reader cannot trust; fix line 62 to "ten" and keep the STATUS sentence true.

## Nits

2. **`docs/specs/accounting.md:48`** (same wording in `docs/changes/balance-sheet/intent.md:38`) — decision 27 says each line is "signed in its own account's direction", but expense lines inside profit's and the right column's lists are signed credit-up (the *figure's* direction) so the list totals it (`frontend/src/lib/balance.ts:61-73`); the operative clause "so the list totals the figure it came from" holds, the mechanism clause does not — reword so a future builder doesn't implement it literally and break profit's total.

3. **`frontend/src/pages/accounting/BalanceSheet.tsx:39-41`** — a bill row opens the Bills tab (`/money/bills`), not the bill behind it, although the entries read already sends `record_path = /money/bills/{id}` (which the same function uses for every other kind); the intent says "each row links to its invoice, payment or bill". Mirrors the Profit and loss dialog, so a deliberate-looking copy — but on a new page it is the one record a click cannot reach.

4. **`frontend/src/components/EntriesDialog.tsx:66`** — the shared empty line reads "No entries in this period." even on a balance-sheet dialog that is titled by a single day ("Cash · Dec 2, 2026"); "period" is P&L's word and reads wrong for a point-in-time figure.

5. **`docs/changes/balance-sheet/plan.md:40`** — the "Untouched" list still names `frontend/src/pages/Accounting.tsx`, which this branch edits (the section's doc comment, lines 8-14); `docs/STATUS.md:1046` discloses it, but plan.md itself was not moved, so the plan and the diff still disagree.

6. **`README.md:12`** — still says "Balance sheet is the one report page still to come", which becomes false on merge. `intent.md:42` defers it to `docs/IMPROVE.md` step 5 at Deploy (before the merge), so it is a reminder to make sure that pass actually happens, not a defect of the diff.

---

## Passes that came up clean

- **Bugs** — clean on reading: the route is read-only and clamps a later day with the reply naming the day read (`backend/app/routes/accounting.py:166-169`); the twelve stops, the `?day=` rules (malformed/before/between/after → today) and "the page sends its own day" are implemented and pinned from two query strings at one mounted route; every write-path/empty-control rule is n/a (no writes, no free-text control, `?day=` empty reaches the same fallback as malformed, never the API); dialog loading/error/empty/refusal states are covered; signing and account fan-out check out arithmetically (left = debit-credit, right/profit = credit-debit; totals equal by construction).
- **Security** — clean: the new route sits behind the same `auth.current_user` guard as the rest of `/api/accounting` (`backend/app/main.py:60`), reads only, no secrets in the diff, `record_path` is server-built so no open redirect, and `e2e/security.spec.ts` samples the route.
- **Matches STANDARDS.md** — clean: short single-purpose functions, why-comments only, no commented-out code, no new dependency, no new color (all six marks are `var(--color-*)` tokens, `brand.css` additions token-only), tests assert behavior and arithmetic rather than pixel geometry.
- **Described by the spec** — clean apart from nit 2: the page, slider, stops, query-string day, bars on one shared scale with the loss under the baseline, six colors, drill-down bounded above by the day with no lower bound, and the read-only rule all have homes in `spec.md`'s Accounting bullet, `accounting.md` decisions 25-27, `look-and-feel.md` decision 33, `design.md`'s `/accounting` line and Recharts list, and `running.md`'s sample promise.

---

## What I could not run (verdict conditional)

Shell was limited to read-only git/grep/rg, so I could not run `npm run check`, `npm run check:quick`, either unit suite, the e2e specs, or open a live page. The verdict is therefore conditional on those. What I did verify instead: STATUS's counts are arithmetically consistent with the code (520 baseline at `a5b2f7d`, no test-file changes on main since → +11 parametrized cases in `test_balance_sheet.py` + 1 in `test_seed.py` + the new route in `test_every_route.py`'s per-route sweep = 533; frontend 678 + 40 new `it`s = 718; 533+718+35 = 1286; `accounting.spec.ts` 17 tests, `security.spec.ts` 4, `menu.spec.ts` 10 — all matching the STATUS claims), and I hand-checked the seed's date arithmetic the four edits rest on (Nimbus's invoice at T−343 clears the first stop's worst case of T−337 by five days; its first payment at T−333 stays inside `test_seed.py:1174`'s `window[0]` on every date, but with only a one-day margin — moving that deal a day earlier would break that pin on ~9 days a month; the new unpaid Riverview bill moves no pinned count). Coverage figures, the slowest-test claims, `check:quick`'s exit 0, the reported e2e results and the ui-check's contrast measurements are taken from the author's run output, not re-run here.
