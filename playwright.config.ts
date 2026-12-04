import fs from "node:fs";
import path from "node:path";

import { defineConfig } from "@playwright/test";

// scripts/e2e.mjs gives each run its own database and ports. The fallbacks
// keep a direct `playwright test` on the app's usual addresses.
const testDatabase = path.resolve(
  process.env.ACCOUNTABLE_DB ?? "accountable-e2e.db",
);
const webPort = Number(process.env.ACCOUNTABLE_WEB_PORT ?? 5173);
const apiPort = Number(process.env.ACCOUNTABLE_API_PORT ?? 8000);
const webAddress = `http://127.0.0.1:${webPort}`;
const apiAddress = `http://127.0.0.1:${apiPort}`;

// Specs need the same database the webServer uses: they call the seed command
// and the API directly, and must never touch the real data.
process.env.ACCOUNTABLE_DB = testDatabase;

// docs/spec.md: the suite runs on installed Google Chrome. Playwright finds it
// at /opt/google/chrome/chrome on Linux; where it is missing (a container
// without it, no sudo to install it), fall back to Playwright's bundled
// Chromium so `npm test` still runs instead of failing to launch.
const chrome =
  process.platform !== "linux" || fs.existsSync("/opt/google/chrome/chrome");

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  fullyParallel: false,
  // The default reporter is `dot` on CI and `list` locally — neither writes a
  // report. The html report is what CI uploads when a run fails.
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: webAddress,
    ...(chrome ? { channel: "chrome" as const } : {}),
  },
  webServer: [
    {
      command: `uv run --directory backend uvicorn app.main:app --host 127.0.0.1 --port ${apiPort}`,
      // The API refuses without a token now; the local sign-in route is what
      // says the backend is up (docs/changes/multi-user/plan.md, Part I).
      url: `${apiAddress}/api/local/teammates`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        ACCOUNTABLE_DB: testDatabase,
        // The Copilot's model is pinned for every run, set here rather than
        // inherited, so no test can reach a real one whether or not a key is
        // exported (docs/specs/copilot.md).
        ACCOUNTABLE_COPILOT_STUB: path.resolve("e2e/copilot-stub.json"),
      },
    },
    {
      command: `npm run dev --workspace frontend -- --host 127.0.0.1 --port ${webPort} --strictPort`,
      url: `${webAddress}/`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        ACCOUNTABLE_DB: testDatabase,
        ACCOUNTABLE_API_PORT: String(apiPort),
      },
    },
  ],
});
