import { configure } from "@testing-library/react";

// How long a findBy/waitFor keeps looking before it gives up. The default
// of 1000 ms is too tight on CI: `npm test` runs this suite beside
// Playwright and pytest on a small runner (package.json's `concurrently`),
// and a section's first cold import — the accounting section's graph pulls
// recharts — did not land inside it, so run 47063879649 failed
// Accounting.test.tsx's first wait with the muted "Loading…" still on
// screen, while the same test passed in the factory's check:quick (nothing
// beside it) and locally, and the four tests after it passed in that same
// run once the module was cached. That was 1000 → 4000.
//
// 4000 then met the same fate locally: two concurrent runs — the turn-end
// hook's check:quick beside an agent's full check, the overlap AGENTS.md
// allows, "no more than two go at once" — took the app shell's first cold
// import (routes.test.tsx's Dashboard, routes.extra's Deals) to **10.7 s
// and 11.1 s** (vitest --reporter=verbose, 2026-12-04), so both tests
// failed on main and on copilot alike while every quiet run passed
// (4/4), and the hook's own check:quick failed the same way during the
// overlap. The failure is contention on a cold module graph, not the code
// under test — the same file passes alone in ~4 s total.
//
// 30000 covers the measured worst case with room for the heavier overlap
// (a check beside a Playwright e2e run), where only ">4000" was ever
// observed. Waits still end the moment the element arrives, so nothing
// gets slower when things work; the ceiling stays under Vitest's own
// 60000 ms test timeout (frontend/vite.config.ts `test` block), so a
// missing element still fails on the query's message rather than the
// runner's. No test asserts on a wait *expiring* (no `rejects` on a
// `find*`, no `waitForElementToBeRemoved`), so nothing is weakened.
configure({ asyncUtilTimeout: 30000 });
