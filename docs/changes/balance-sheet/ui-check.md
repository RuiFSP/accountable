# UI check — balance sheet

A read-only browser pass over the pages this change adds or changes, following
`.opencode/agents/ui-check.md`, run inline in this session (no subagent) so
every navigation, screenshot and finding appears in the log as it happened.

- **Setup**: the app already running on `localhost:5173` with `/api` on
  127.0.0.1:8000 — never started, stopped or restarted, nothing edited.
- **Signed in** by choosing Alex Rivera on the made-up-teammates screen
  (`docs/specs/sign-in.md` decision 13); the four teammates and their emails
  were on the screen first.
- **Judged against**: the `brand` skill (fonts, colors, surfaces, tone) and the
  area files this change touches — `docs/specs/accounting.md` (decisions 25 to
  27), `docs/specs/look-and-feel.md` (product and design parts, decisions 7,
  11, 18, 30 and 33), `docs/specs/sign-in.md`, `docs/specs/running.md`'s
  sample paragraph, and `docs/spec.md`'s Accounting bullet.
- **Screenshots**: 15, all in `.playwright-mcp/` (git-ignored), listed per page
  at the end.
- `npm run check:quick` was green before this pass (exit 0, 1286 unit tests);
  no code changed during it.

## Findings

### Broken

**None.** Across the whole session: 0 console errors and 0 warnings
(`browser_console_messages` returned 3 messages, all at info level); every API
request answered 200, and the balance sheet made exactly one read on load
(`GET /api/accounting/balance-sheet?day=2026-12-02 → 200`) with no further
request until a figure was clicked. No content missing, clipped or overlapping:
at 1024×768 the page does not scroll sideways — `scrollWidth` 1024 equals
`clientWidth` 1024 with no element past the right edge — and the dialog scrolls
its own content (scrollHeight 2,425 against clientHeight 612) so its foot
`Total Cash $70,719.89` is reachable while Close stays in the header. The
controls all do something obvious: the slider moves the day, each figure opens
its list, the tabs navigate, the theme menu applies.

### Off-brand

**None.** Measured rather than eyeballed:

- **Fonts** — money and the slider's date are JetBrains Mono
  (`"JetBrains Mono"` on the column's `.num` and on the tooltip's `.num`),
  headings and body Instrument Sans.
- **Surfaces** — dark mode on this page is page `rgb(4, 35, 46)` (#04232E),
  panels `rgb(0, 0, 0)`, ink `rgb(205, 216, 219)` (#CDD8DB); light mode page
  `rgb(240, 244, 245)` (#F0F4F5) — the brand's values for both modes.
- **Contrast** (decision 7) — dark: 14.44:1 for the column headings, figure
  names, amounts and the status line, 8.64:1 for the muted total label, slider
  label and panel sub-line. Light: 12.08:1 and 4.56:1 — the muted lines clear
  4.5:1 on the app's existing `--color-ink-muted`, which light mode freezes.
- **Tooltip** — `role="status"`, `aria-live="assertive"`, background
  `--color-panel` and ink `--color-ink` in both modes (dark: black panel, Sea
  Mist ink, the tooltip-border token), hover band `--color-page`: the same
  tokens the dashboard's charts carry (look-and-feel 30).
- **The six marks** (decision 33) — both bars draw the figures in their own
  tokens in both modes (dark Cerulean `#3FB8E4`, Sea Green, Marigold, Raspberry,
  Coral, quiet ink-muted), each figure named beside its dot in the column and
  named with its money in the tooltip, so no color carries a number alone.
- **Copy** — plain and neutral ("What the business owns and what it owes, read
  from the books' own lines", "Both sides balance at $116,556.27."), no
  exclamation marks, every amount with its currency. No new gradient and no
  one-edge border: only hairline row rules inside the existing rounded panel.

### Spec mismatch

**None.**

- **Decision 25** — the page opens on today (slider at index 11, "Balance as
  at Dec 2, 2026", no query string); the slider is one native range stepped
  over the stops' indices; the keyboard works — focus plus ArrowLeft moved 11 →
  10, wrote `?day=2026-11-30`, redrew the figures and set `aria-valuetext` to
  "Nov 30, 2026" rather than an index, and End returned to 11 with
  `?day=2026-12-02`; refresh and back keep the day (pinned in
  `accounting.spec.ts`, which also drives the same two query strings at one
  mounted route). The bars are one chart on one value axis, so equal sides
  stand level, and both are full-height against each other in every capture.
- **Decision 26** — the request carries the day the page shows; a day later
  than the server's is read as today with the reply naming it (the route's rule,
  `test_balance_sheet.py`), and the page displays the reply's day.
- **Decision 27** — the Cash dialog starts at **Dec 31, 2025**, the books' first
  entry, which is what "no lower bound" looks like on screen; rows carry date,
  event, record and amount, each linked (invoice → its page, bill → the Bills
  tab, a payment → the invoice it paid, the opening balance → Settings), and
  the foot `Total Cash $70,719.89` equals the figure the column shows.
- **Decision 33** — hovering the left bar names the side and its two figures in
  money, hovering the right bar its four, each under `role="status"`; profit is
  "Profit to date" beside Coral in the column, the tooltip and the dialog.
- **Decision 11 / sign-in** — the menu under the initials holds Settings, the
  theme (Light pressed, Dark, System) and Sign out; Dark applied at once,
  survived a reload, and System followed the emulated device (dark → dark,
  light → light). The app was returned to Light, its default, at the end.
- **Criterion 4 / `running.md`** — all six figures are above zero at each of
  the twelve stops (the API walk in `accounting.spec.ts`), and both bars were
  drawn full at the two stops visited in the browser (today and Jun 30, 2026,
  where the figures matched the stop walk's own numbers to the cent).
- **The section** — no page in Accounting says what is coming: "Coming soon"
  was searched for on all four tabs and found nowhere.

## Left alone — taste, no rule broken

1. **The bars stack in the reverse of the column's order.** The left bar draws
   Receivable above Cash while the column and the tooltip both read Cash first;
   on the right the two negatives sit in the column's order but the positives
   are swapped. No rule fixes a stacking order — decision 33 only requires each
   figure to be named beside its color, which the columns and the tooltip do —
   and Recharts cannot match the column exactly in both sign groups at once
   (`stackOffset="sign"` has to separate positives from negatives), so it is
   left as it is. Screenshot: `balance-sheet-light.png`.
2. **The two totals sit at different heights** (y≈611 against y≈690) because
   the left column has two rows and the right four. Each total is at the foot of
   its own column as decision 25 asks, and the status line states the comparison
   in words. Screenshot: `balance-sheet-light.png`.

## Not this change's

Every Recharts `<svg>` in the app — dashboard, ledger and aged bar as well as
these two bars — carries `role="application"` with no accessible name. It is
Recharts 3's own attribute, present on every chart long before this change, and
the balance sheet's six figures are all readable from the columns beside it, so
it is recorded here rather than filed against this page.

## Page status

- **Sign-in** — clean: the four made-up teammates with initials and emails,
  clicking one signs you in. `.playwright-mcp/sign-in.png`
- **Accounting, the section** — clean: four tabs, the heading and subtitle, no
  "Coming soon" on any of them. `.playwright-mcp/profit-and-loss-light.png`,
  `.playwright-mcp/journal-light.png`, `.playwright-mcp/aged-balances-light.png`
- **Balance sheet (light)** — clean: one read, six figures with their dots and
  totals, both bars level, the status line, no console errors.
  `.playwright-mcp/balance-sheet-light.png`
- **Balance sheet (slider and keyboard)** — clean: Jun 30, 2026 in the URL,
  the label, the handle and `aria-valuetext`, figures redrawn and both sides
  still level. `.playwright-mcp/balance-sheet-slider-light.png`
- **Balance sheet (1024px)** — clean: no sideways scroll, both columns intact.
  `.playwright-mcp/balance-sheet-1024-light.png`
- **Balance sheet (tooltip, both bars)** — clean: the side's figures in money,
  JetBrains Mono, the dashboard's tooltip tokens, `role="status"`.
  `.playwright-mcp/balance-sheet-tooltip-light.png`,
  `.playwright-mcp/balance-sheet-tooltip-right-light.png`
- **Balance sheet (dialog, light)** — clean: rows from the books' first entry,
  linked records, the total at the foot, scrollable to it.
  `.playwright-mcp/balance-sheet-dialog-light.png`,
  `.playwright-mcp/balance-sheet-dialog-foot-light.png`
- **Balance sheet (dark)** — clean: brand dark surfaces, the six marks on their
  dark tokens, contrast from 8.64:1 to 14.44:1.
  `.playwright-mcp/balance-sheet-dark.png`,
  `.playwright-mcp/balance-sheet-dialog-dark.png`,
  `.playwright-mcp/balance-sheet-tooltip-dark.png`
- **Profit and loss (changed: its drill-down is now the shared dialog)** —
  clean: the page renders as before and the dialog keeps its title, rows, links
  and `Total Revenue` foot. `.playwright-mcp/profit-and-loss-light.png`,
  `.playwright-mcp/profit-and-loss-dialog-light.png`
- **Journal and Aged balances (unchanged)** — clean: both render, neither says
  "Coming soon", no console errors. `.playwright-mcp/journal-light.png`,
  `.playwright-mcp/aged-balances-light.png`
