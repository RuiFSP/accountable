# Review: `profit-and-loss` (against `main`, merge base `6b482c7`)

Evidence: read the full diff (`git diff --stat`, all 27 changed files in full), `docs/spec.md`, `docs/specs/accounting.md`, `docs/specs/design.md`, `docs/specs/look-and-feel.md`, `docs/STANDARDS.md`, `AGENTS.md`, and `docs/changes/profit-and-loss/{intent,plan,ui-check}.md`.
**Could not run:** the checks, the unit suites, the end-to-end run or a live page (read-only review), so criterion 1 (`npm run check`), the counts and coverage figures quoted in `docs/STATUS.md` and `ui-check.md`, and the ui-check's live-page observations are taken from the branch's own run notes and are conditional on them.

## Important

1. **`frontend/src/pages/accounting/ProfitAndLoss.test.tsx:321` — the chart's axis assertion is locked to November, so the suite goes red on 1 December 2026.**
   The rows come from `chartRange(new Date())` (line 303), but `expect(monthTicks()).toEqual(["Dec", …, "Nov"])` (lines 321–335) is a literal list of the twelve months ending in November. Every other test in the file, in `pl.test.ts`, and in `e2e/accounting.spec.ts` derives its expectation from the clock (`currentPeriod`, `chartRange`, the injected `today`); this one does not, and no fake clock is configured (`frontend/vite.config.ts` has none, `vi.setSystemTime` is used only in `BillForm.test.tsx`). Consequence: the only month in which `npm run check` can pass is November — the change's own success criterion 1 — and the gate fails from tomorrow. Derive the expected labels from `today` the way the e2e does (line 147–149 of `e2e/accounting.spec.ts`).

## Nits

1. **`frontend/src/lib/pl.ts:144` with `frontend/src/pages/accounting/ProfitAndLoss.tsx:85` — the forward arrow only stops when the period *is* the current one.** A URL naming a future anchor (`?kind=month&on=2027-12`) is accepted, so the arrow stays enabled and steps further into the future, showing zeros for periods the spec's decision 14 (`docs/specs/accounting.md:31`) says the arrow stops at the current period. Only reachable by hand-editing the query string, so non-blocking; clamping a future period to the current one, or disabling the arrow for any period at or past today, closes it.

2. **`docs/specs/accounting.md:31` — the period living in the query string has no spec home.** `ProfitAndLoss.tsx:166` drives the whole page from `kind`/`on` so refresh, back and an outside link land on the same period — behaviour the intent and plan record as a decision and two tests pin — but no line in `spec.md` or an area file says it. `docs/specs/money.md:3` sets the precedent ("each tab has its own address … so refresh and back work"); one clause in decision 14 would fix it.

3. **`docs/specs/accounting.md:35` — decision 15 enumerates what a click opens and leaves the margin out.** The margin row opens the profit's entries and its list totals the profit (`ProfitAndLoss.tsx:286`, `pl.ts:341`), a rule stated only in the intent. Add "and the margin's are the profit's" so the behaviour the tests pin is in the authority.

## Passes that came up clean

- **Security** — clean: the new `GET /api/accounting/profit-and-loss` rides the accounting router's `auth.current_user` guard (`backend/app/main.py:60`), `e2e/security.spec.ts` now samples it, the drill-down's accounts come from the fixed list in `pl.ts:301` (and `/api/accounting/entries` still 400s an unknown account), no secrets or personal data are exposed beyond what the existing entries route already returns to a signed-in user.
- **Matches STANDARDS.md** — clean: short single-purpose functions, comments explain the why, no dead code, no new dependency, and the tests assert behaviour rather than internals (the one clock-tied expectation is Important 1 above, a broken assertion rather than an implementation coupling).
