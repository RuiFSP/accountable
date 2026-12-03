import { configure } from "@testing-library/react";

// How long a findBy/waitFor keeps looking before it gives up. The default
// of 1000 ms is too tight on CI: `npm test` runs this suite beside
// Playwright and pytest on a small runner (package.json's `concurrently`),
// and a section's first cold import — the accounting section's graph pulls
// recharts — did not land inside it, so run 47063879649 failed
// Accounting.test.tsx's first wait with the muted "Loading…" line still on
// screen, while the same test passed in the factory's check:quick (nothing
// beside it) and locally, and the four tests after it passed in that same
// run once the module was cached. The waits still end the moment the
// element arrives, so nothing gets slower when things work; the ceiling
// stays under Vitest's own 5000 ms test timeout, so a missing element
// still fails on the query's message rather than the runner's.
configure({ asyncUtilTimeout: 4000 });
