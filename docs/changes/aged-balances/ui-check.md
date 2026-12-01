# UI check: aged balances

Read-only check of the running app in a browser, following `.opencode/agents/ui-check.md`: signed in by choosing a made-up teammate (Alex Rivera), judged against the `brand` skill and the spec area files this change touches — `docs/spec.md`, `docs/specs/accounting.md`, `docs/specs/dashboard.md` and `docs/specs/look-and-feel.md`. Pages this change adds or changes: the Aged balances page at `/accounting/aged-balances` and the Dashboard's Money section, whose aging bars moved onto the ramp. Every screenshot is in `.playwright-mcp/` (git-ignored).

Also checked while walking them: no console errors and no failed requests on any page; the theme menu under the initials has Light, Dark and System with no toggle in the top bar, the choice applies at once and survives a reload; `/api/accounting/aged-balances` returns 200 for every view and day used; and the figures agree with the books — the customers' total equals `/api/accounting/balance?account=receivable&on=2026-12-01` (`4583638` cents), the suppliers' total equals `account=payable` on the same day (`536760`) and on `2026-11-01` (`299160`), each strip adding up to its totals row.

`npm run check:quick` passed before this check and is run again after the fixes below; the only failure on the way was `colors.test.ts` catching a color literal in a comment I had just written, reworded before the next run.

## Broken

1. **Aged balances — hovering a bar tore the tooltip apart.** The five-line tooltip is about 205px tall while a row is 40px, and the rows below the hovered one painted over it: one whole line (`1 to 30: $0`) was invisible behind the next organization's bar, and the rest read as loose text sliced by the bars instead of the box the dashboard's charts show. Rule broken: accounting decision 24 — the bar carries "the same tooltip the dashboard's charts use", which on the dashboard is one solid panel-colored box. Screenshots: before `.playwright-mcp/aged-tooltip-light-hover.png` and `.playwright-mcp/aged-tooltip-hover.png`; after `.playwright-mcp/aged-tooltip-fixed-light.png` and `.playwright-mcp/aged-tooltip-fixed-dark.png`. Fixed in this change: `.aged-table .recharts-tooltip-wrapper { z-index: 5 }` in `frontend/src/styles/brand.css`, so the box floats over the rows it passes (on the last row it reaches the foot of the page and stays reachable by scrolling).

## Off-brand

1. **Aged balances — the hover band wore Recharts' own grey, not a token.** Hovering a bar left a light-grey block hanging off the end of the hovered row, and in dark mode that default grey is a near-white slab against the black panel — brighter than anything else on the row. Rules broken: the rule the app's own charts already state in `CashFlowChart.tsx` — "The cursor and the hover dot wear tokens like every other mark … not Recharts' defaults" (look-and-feel decision 28) — and the brand skill's color list, which holds no grey: its inks are Midnight and Sea Mist. Screenshots: before `.playwright-mcp/aged-tooltip-hover.png` (dark) and `.playwright-mcp/aged-tooltip-light-hover.png` (light); after `.playwright-mcp/aged-tooltip-fixed-dark.png` and `.playwright-mcp/aged-tooltip-fixed-light.png`. Fixed in this change: `cursor={{ fill: "var(--color-page)" }}` on the chart's `Tooltip` in `frontend/src/components/AgedBar.tsx`, so the band takes the page color in both modes (`rgb(4,35,46)` dark, `rgb(240,244,245)` light, read back from the running page), with `AgedBar.test.tsx` pinning the token beside the tooltip's own.

## Spec mismatch

None found. Checked against `docs/specs/accounting.md` decisions 22 to 24 and `docs/specs/look-and-feel.md` decision 32: both views with the five buckets in the ramp's order and colors on both pages; the list oldest money first (151 days past due first on the sample) with the totals row at the foot; the strip's five totals adding up to the grand total; a row expanding in place to its open documents with number, due date, days past due and balance, each linking to its record; the day and the side living in the query string (`?side=suppliers&day=2026-11-01` survives refresh and back), an unknown side falling back to customers, a malformed or later day to today, and the date field refusing a later day; the empty day saying "No money is outstanding on this day."; and only reads — every request on the page was a GET.

## Per page

- Sign-in — clean: four teammates with initials and emails, one click in. `.playwright-mcp/sign-in.png`
- Dashboard, light — clean: the Money section's aging bars in the ramp, everything else as before. `.playwright-mcp/dashboard-light.png`
- Dashboard, dark — clean: same five bars in their dark tones on black panels. `.playwright-mcp/dashboard-dark.png`
- Aged balances, customers, light — one Broken and one Off-brand finding above, both fixed. `.playwright-mcp/aged-balances-light.png`
- Aged balances, customers, dark — clean. `.playwright-mcp/aged-balances-dark.png`
- Aged balances, expanded row, light — clean: `INV-005`, due Jul 3 2026, 151 days past due, balance linked. `.playwright-mcp/aged-balances-expanded.png`
- Aged balances, expanded row, dark — clean: the documents sit on the page-color band. `.playwright-mcp/aged-balances-expanded-dark.png`
- Aged balances, suppliers, light — clean: three suppliers, two-part and three-part bars, totals `536760` cents. `.playwright-mcp/aged-balances-suppliers.png`
- Aged balances, an earlier day (2026-11-01), light — clean: figures move and match that day's books. `.playwright-mcp/aged-balances-earlier-day.png`
- Aged balances, empty day (2020-01-01), dark — clean: the plain empty line. `.playwright-mcp/aged-balances-empty.png`
- Aged balances, bar tooltip, light — fixed (Broken and Off-brand above). Before `.playwright-mcp/aged-tooltip-light-hover.png`, after `.playwright-mcp/aged-tooltip-fixed-light.png`
- Aged balances, bar tooltip, dark — fixed. Before `.playwright-mcp/aged-tooltip-hover.png`, after `.playwright-mcp/aged-tooltip-fixed-dark.png`
- Aged balances, tooltip on the last row — acceptable after the fix: the box reaches the foot of the page, still readable by scrolling. `.playwright-mcp/aged-tooltip-last-row.png`
