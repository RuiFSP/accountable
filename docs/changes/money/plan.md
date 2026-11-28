# Plan: money

Based on `docs/changes/money/intent.md` (the bar) and `docs/spec.md` with `docs/specs/dashboard.md`, `docs/specs/look-and-feel.md` and `docs/specs/money.md` (the product). This change is one section's design: no backend, no data, no figures — the same payload rendered as one composition. This plan stops at the build and the checks; the review and `docs/IMPROVE.md` come later.

Working rule: the figures, their labels and their copy are frozen; only the section around them changes. Every color comes from the existing tokens, so `colors.test.ts` keeps its sweep. The tests' lookups already scope by class (`.money-customers`, `.money-suppliers`, `.kpi`, `.aging-*`) or by the nearest `section` to a heading, so the restructure keeps them working; only the end-to-end locators that matched "any `.panel` with this heading" need to name the block instead.

## Files that change

**Edited — frontend**

- `frontend/src/pages/Dashboard.tsx` — `MoneySection` rebuilt as one `section.panel.money-section`: a heading block (the `Money` h2 beside a serif italic line naming the two sides), then `.money-halves` holding `.money-group.money-customers` and `.money-group.money-suppliers` side by side. Each half is its title (h3), its `.money-kpis` figures row, and its two visuals as `section.money-block` (h4, sub line, content) — the aging bars and the payments line on the left, the due timeline and the spending chart on the right. `DueTimeline` and `SpendingChart` render their own `money-block`. The KPI cards, aging rows, line chart, timeline rows, spending bars and every label and note are unchanged.
- `frontend/src/styles/brand.css` — the money styles consolidated into one block beside the dashboard's: the section as a panel with its `Money` heading and serif subtitle; `.money-halves` as a two-column grid whose rows line up across the halves (CSS subgrid, each `.money-group` spanning the four rows, with a plain grid as the fallback and one column below 860px); the KPI figures flat on the panel with a clamped mono value so three fit a half at 1024px; and `.money-block` as a quiet rounded card in the page's own color, no outline. The old rules this replaces — `.money-group + .money-group`, the `money-kpis-two` max-width, `.money-charts`, `.money-panels` and the second `.money-title`/`.money-charts` block near the settings styles — go; the aging, timeline and spending styles keep their values and move under the same block.
- `frontend/src/pages/Dashboard.test.tsx` — the existing cases keep their assertions (the lookups already find the half or the nearest `section`); one case added for the shape the change is about: both halves live inside the one Money section.
- `e2e/dashboard.spec.ts` — the payments and timeline locators scope to their block (they matched any `.panel` containing the heading, which is now the whole section and would match twice), and a new case measures the composition: one `.money-section`, the customers' half left and the suppliers' half right on the same row at 1440px and at 1024px, the page no wider than the laptop, and every figure's value inside its card.
- `e2e/screenshots.spec.ts` — the dashboard settle check's "Payments received" locator scopes to its block for the same reason.

**Edited — docs**

- `docs/specs/dashboard.md` — decision 8 rewritten for the one panel and the two halves side by side; the summary line follows it.
- `docs/specs/look-and-feel.md` — the Design paragraph names the Money section's quiet inner cards, so the surfaces paragraph stays true.
- `docs/STATUS.md` — the record of the change, with the check's numbers.

## Risks

1. **Subgrid support.** The rows line up through CSS subgrid (Chrome 117+, the browser this app targets). Without it the declaration is dropped and each half stacks its own rows — no overlap, no clipping, just unaligned rows. The e2e layout case runs on the supported browser.
2. **The strict-mode locators.** `e2e/dashboard.spec.ts` found "the panel with this heading" through `.panel`; inside one big panel those match the section and, for the month labels, two charts at once. Fixed by naming the block, and the layout case covers the new structure.
3. **Three figures in a half at 1024px.** The suppliers' half keeps three figures in a row; their values are clamped down before the layout gives way (the five quotes totals use the same trick), and the e2e case asserts no value overflows its card at 1024px.
4. **Specificity against `.dashboard h2`.** The dashboard's rule sizes every h2 at 16px and would flatten the Money heading; the money rules are written under `.money-section`, which wins.
5. **The frozen copy.** The figure names match the Bills tab and the tests that read them; a rename would break `docs/specs/dashboard.md` decision 6 and its checks. Only the two half titles and the new subtitle are new words.
6. **Dark mode.** The surfaces are the existing tokens (`--color-panel`, `--color-page`), so both themes move together; the contrast test's pairs are unchanged, and the ui-check sweep covers the section in both modes.
7. **The dark-mode screenshots.** `e2e/screenshots.spec.ts` rewrites the four committed PNGs as the checks run, so they pick up the new section — expected, and committed with the change.

## Proof

- Unit: the Dashboard suite's existing cases unchanged in their assertions (the two halves' figures, the five aging buckets and their bar widths, the payments chart, the three payables figures and counts, the timeline's order, the spending chart's twelve bars and six legend keys, the empty timeline), plus one new case for both halves inside the one section.
- End to end: the new layout case — one Money section, halves side by side on the same row at 1440px and 1024px, no sideways scroll, no value overflowing its card — and the two existing figure-matching cases still green.
- By hand: the dashboard in the browser in light and dark at 1440px and 1024px — one section reading as a composition, both halves side by side, figures aligned across, no console errors.
- `npm run check` exits 0.
