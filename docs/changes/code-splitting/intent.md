# Intent: route-level code splitting

## Problem

The production build is one JavaScript chunk: `dist/assets/index-*.js` at **1,180.32 kB (gzip 331.51 kB)** against Vite's own 500 kB warning, with the CSS at 36.89 kB. Every visitor downloads all of it — CRM, pipeline, money, accounting and every chart — including the person who only ever sees the sign-in screen. `frontend/src/routes.tsx` imports roughly twenty-five page components statically, so nothing can be loaded on demand.

## Proposed outcome

Each section's code loads when its route is opened, and the shell a person always gets — sign-in, the top bar, the nav — carries only what it needs. The build reports a chunk table with the initial chunk well clear of the warning and one chunk per section, and nothing about using the app changes: same routes, same redirects, same query strings, same pages.

**What the build showed (2026-12-02):** one chunk per section, and the initial chunk down from 1,180.32 kB to **523.43 kB (gzip 151.90 kB)** with every page, panel and section module and all three libraries out of it — but still over Vite's 500 kB line, so the warning this outcome set out to clear still prints. What remains is the shell's own graph, with no section code left to move; the target above was not met. The table and the numbers are in `docs/STATUS.md`.

## Decisions

- **Split at the section, not at every leaf.** `routes.tsx` lazy-imports the section components and the detail pages behind them through `React.lazy` with one `Suspense` boundary whose fallback is a plain line in the app's own voice (the muted "Loading…" the pages already use), not a spinner the brand has not agreed to. Tabs inside a section (Money's Quotes/Invoices/Bills, Accounting's four reports) load with their section: they are one screen away and share its chrome.
- **The shell stays eager.** `SignedIn`, the top bar, `SearchBox`, `UserMenu`, `SECTIONS` and the route table itself are not lazy — the sign-in screen must never wait on a chart library. The evidence is the chunk table: `recharts`, `@dnd-kit` and `@tanstack/react-table` must sit in the chunks of the sections that use them, and the initial chunk must lose their share.
- **One shared vendor chunk only where the build earns it.** If a library used by three or more sections would otherwise be duplicated, let the bundler factor it; do not hand-roll `manualChunks` beyond what the default gives unless a measured duplication shows up in the table.
- **No behaviour, no styling, no copy changes.** This is a loading change: every route, redirect, query-string rule, dialog and figure stays exactly as the specs describe it, and the built pages are visually identical.

## Constraints

- No new dependencies: `React.lazy`, `Suspense` and Vite's own splitting are what this uses.
- `backend/tests/test_books_checks.py` is frozen, as for every change.
- Every unit test, old and new, runs in under a second on this computer.
- The end-to-end suite must pass; where a lazy boundary genuinely changes timing, the wait a test needs is added with a comment saying which boundary it waits on — never a blanket sleep.
- The unit tests that render routes must still assert what they assert today; if `React.lazy` needs a tick in jsdom, the test awaits the boundary rather than the assertion being weakened.
- Numbers in `docs/` come from the build output, not from memory (AGENTS, Numbers in docs): the chunk table quoted in `docs/STATUS.md` is copied from the run.

## Not in this change

- Preloading a section on hover or on nav focus.
- Splitting the CSS, changing the design, or touching any page's markup.
- Route-level data loading, streaming server rendering, or any change to how React Query fetches.
- Bundle-size budgets as a gate — that would be a separate decision about CI.

## Success criteria

1. `npm run check` passes (the person's gate; the factory runs `check:quick`).
2. The build's chunk table shows an initial chunk that no longer carries every section, with `recharts`/`@dnd-kit`/`@tanstack/react-table` in the chunks that use them; the table and the before/after numbers are recorded in `docs/STATUS.md` from the run.
3. Every route still renders what it renders today — the end-to-end suite green, and the ui-check's pages unchanged in both themes with no console errors.
4. The sign-in screen and the shell are in the initial chunk: opening the app at `/` while signed out shows the four teammates without waiting on any section's chunk.
5. No new dependency, and no page's markup, styling or copy changed.

## Decisions

- The panels wired into `DEAL_PANELS` and `ORGANIZATION_PANELS` — the quotes, invoices and bills panels on a deal or an organization page — stay listed in `routes.tsx`, where each area adds its entry, but their `Panel` components lazy-load with the detail page that renders them and never sit in the initial chunk.
- The one `Suspense` boundary wraps `<Routes>` inside `<main>`, so the top bar, nav, search and menu stay on screen while a section's chunk arrives; its fallback is the pages' own line, `<p className="muted">Loading…</p>`.
- A section is one dynamic import: its list page, its tabs or reports and the detail pages behind it all come from the same `import()` — each element still its own `React.lazy` — so the chunk table shows one chunk per section plus whatever shared vendor chunk the bundler factors, and nothing below a section is split further.
- `Settings` lazy-loads like any other page: `/settings` is opened from the user menu, so it sits behind the shell rather than in it.
- No new area file, and no sizes in the specs: this change is how the app is built, so `docs/specs/design.md` carries the loading rules and `docs/specs/look-and-feel.md` gains decision 34 for the wait itself — the muted "Loading…" line the pages already use, never a spinner — while `docs/specs/sign-in.md` keeps its wording because its rule is unchanged, and the chunk table's numbers stay out of the specs until `docs/STATUS.md` copies them from the build run.
- The end-to-end suite runs on Vite's dev server, where every module is its own request, so it proves routes, redirects and timing while the production chunk table — criteria 2 and 4's evidence — comes from the build; the signed-out boundary test and the existing sign-in spec hold criterion 4's screen, and no new network-shape test pins Vite's URL shapes.
