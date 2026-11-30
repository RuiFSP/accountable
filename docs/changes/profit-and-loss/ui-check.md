# UI check — profit and loss (2026-11-30)

The `ui-check` subagent's report on the pages the `profit-and-loss` change adds or changes, checked in the running copy at http://localhost:5173 with `/api` proxied to the backend on 127.0.0.1:8000, signed in. Nothing was edited by the checker; its screenshots are in `.playwright-mcp/`.

Scope given to it: `/accounting/profit-and-loss` — the page this change adds — plus the three sibling pages and the section shell as context (the tabs, the index redirect, the unknown sub-path, the top bar), in both themes and at 1024px, judged against `docs/specs/accounting.md` (the Profit and loss page bullet and design decisions 10, 13, 14 and 15) and `docs/specs/look-and-feel.md` (decisions 21 and 30 for the chart's colors, 7 for dark-mode contrast, 18 for the 1024px laptop), with the brand skill deciding what "on-brand" means.

## Broken

**None.** Everything in scope worked:

- All five routes load (`/accounting` index → `/accounting/profit-and-loss`, the three siblings, and `/accounting/nonsense` → redirect to profit-and-loss), with no app console errors (the only error in the log is a 401 from the checker's own unauthenticated probe of `/api/accounting/profit-and-loss`, not the app) and every app request returning 200 — the three reads the page makes (`…?from=2025-12-01&to=2026-11-30`, `…11-01…11-30`, `…10-01…10-31`).
- Controls all do something: the Month/Quarter/Year switch (URL follows: `?kind=quarter&on=2026-11`, `?kind=year&on=2026-11`), back/forward stepping (forward disabled on the current period in all three kinds), all ten statement figures, a revenue bar, an expense segment and a profit dot on the chart (the dots are also keyboard-focusable — Enter opens the dialog), and the dialog's Close. After closing, the page is still there with its period intact.
- Figures reconcile with `/api/accounting/profit-and-loss` to the cent (Nov: revenue $12,000, total expenses $3,562.92, profit $8,437.08, margin 70.309% → 70.31%; Q4 revenue $16,800; Jun profit −$7,734.92), and each drill-down totals the figure it came from for exactly the chosen period (`Revenue · Q4 2026` = Oct $4,800 + Nov $12,000 = $16,800).
- Theme: menu under the initials offers Light/Dark/System with no top-bar toggle; Dark applies immediately and survives a reload; System follows the emulated device setting (light → light, dark → dark). Light restored at the end.
- Period in the query string survives a reload; an unknown pair (`?kind=fortnight&on=not-a-month`) opens on the current month (accounting decision 14).
- At 1024px `scrollWidth === clientWidth` (look-and-feel decision 18), and dark-mode text measures 6.72:1–14.44:1 against its surface (decision 7).

## Off-brand

1. **Profit and loss — the drill-down's total line stutters: "Total Total expenses $3,562.92".** The label is rendered as `Total` + the figure's name, and this one figure is already called "Total expenses", so the sentence reads "Total Total expenses". Every other figure is fine ("Total Revenue $12,000", "Total Software $614.52", "Total Profit $8,437.08"), which shows the intent. Breaks the brand skill's **Tone**: *"Plain business English. Short labels, no jargon, no exclamation marks."*
   Screenshots: `.playwright-mcp/profit-and-loss-dialog-total-expenses.png` (light), `.playwright-mcp/profit-and-loss-dialog-dark.png` (dark).

## Spec mismatch

1. **Profit and loss — the statement's "Expenses" group label is printed at the right edge, over the Change column, while the six category rows it groups are left-aligned and indented.** It reads as belonging to the Change column rather than introducing Software…Other. The CSS gives `.pl-group td` no `text-align`, so it inherits `.pl-statement tbody td { text-align: right }`. Breaks `docs/specs/accounting.md` — **"Every page follows the app's design in light and dark mode"** (the four pages bullet) read with decision 14, *"Below the chart is the statement for a chosen period: revenue, each expense category, total expenses, profit and the profit margin"* — the app's tables keep the line's name in the left column; this label sits at the opposite edge from the names it heads.
   Screenshots: `.playwright-mcp/profit-and-loss-light.png`, `.playwright-mcp/profit-and-loss-1024-light.png`, `.playwright-mcp/profit-and-loss-dark.png`.

No other rule-backed findings: fonts (Instrument Sans / Instrument Serif tagline / JetBrains Mono money), surfaces (light `#F0F4F5` + white panels, dark `#04232E` + black panels, rounded, no outlines, no one-edge borders), chart marks (revenue Sea Green, profit Coral, the six category colors from decision 21, identical in both modes, CSS variables rather than raw hex), money with its currency, and neutral copy (including the required "profit is not the same as cash" line) all check out. The checker did not raise the three-decimal "+24.287 points" or the axis tick "$-15k": no brand or spec line covers their rounding/placement.

## Per-page status

| Page / check | Status | Screenshot |
| --- | --- | --- |
| Sign-in (four teammates, click to enter) | Clean — four entries with initials and emails, click-through works | — |
| `/accounting` index redirect | Clean — redirects to profit-and-loss, opens on the current month | — |
| `/accounting/nonsense` unknown sub-path | Clean — redirects to profit-and-loss | — |
| `/accounting/profit-and-loss` (light) | Two findings above (dialog total copy, Expenses label); otherwise clean | `.playwright-mcp/profit-and-loss-light.png`, `.playwright-mcp/profit-and-loss-dialog.png`, `.playwright-mcp/profit-and-loss-dialog-total-expenses.png`, `.playwright-mcp/profit-and-loss-tooltip.png`, `.playwright-mcp/statement-detail.png` |
| `/accounting/profit-and-loss` (dark) | Same two findings; surfaces, contrast and chart colors clean | `.playwright-mcp/profit-and-loss-dark.png`, `.playwright-mcp/profit-and-loss-dialog-dark.png` |
| `/accounting/profit-and-loss` @1024px | Clean — no sideways scroll, everything fits | `.playwright-mcp/profit-and-loss-1024-light.png` |
| `/accounting/balance-sheet` | Clean — tab active (`aria-current`), plain "Coming soon" copy matching decision 11 | `.playwright-mcp/balance-sheet-light.png` |
| `/accounting/journal` | Clean — same shell, copy matches decision 11 | `.playwright-mcp/journal-light.png` |
| `/accounting/aged-balances` | Clean — same shell, copy matches decision 11 | `.playwright-mcp/aged-balances-light.png` |
| Section shell (four tabs, top bar) | Clean — Accounting pill active in the top bar, no theme toggle there, theme menu under the initials | `.playwright-mcp/profit-and-loss-light.png`, `.playwright-mcp/profit-and-loss-dark.png` |

## After the report

Both findings were caused by this change and both are fixed; nothing else needed a move.

1. **The stuttering total.** `lib/pl.ts` gains `totalLabel(figure)`: the foot of a drill-down says `Total <figure>` — "Total Revenue", "Total Software", "Total Profit" for the margin's profit — except where the figure's name already carries the word, so the total-expenses list reads "Total expenses" and never "Total Total expenses". `ProfitAndLoss.tsx` renders that label instead of composing it at the call site. `pl.test.ts` pins all five shapes, and `e2e/accounting.spec.ts` asserts the foot on the real Total expenses dialog contains "Total expenses" and not "Total Total".
2. **The group label's edge.** `.pl-statement .pl-group td` now carries `text-align: left` and the same `padding-left: 20px` as the six rows it heads, so "Expenses" sits at their left edge instead of out over the Change column. The e2e pins the computed style on the live page (`getComputedStyle(cell).textAlign === "left"`), so the inheritance cannot quietly come back.

**Check after the fixes:** `npm run check:quick` exits 0 — **1143 unit tests (489 backend, 619 frontend, 35 script)**, backend coverage 98.25% (`books.py` 97%, `routes/accounting.py` 100%), frontend 93.35% statements / 88.56% branches / 93.45% functions / 93.33% lines, gitleaks clean, Prettier/ESLint (the one pre-existing `DataTable.tsx` warning)/ruff/`ty` clean. The touched end-to-end spec re-ran green — 7 of 7, including the two assertions above.
