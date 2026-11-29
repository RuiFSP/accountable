# Plan: the factory

The port of `upstream/week2day4-books`'s factory to OpenCode, per `intent.md`. Ed's
structure is kept: three workflows, `factory.mjs`, nine stage prompts. Only the engine
changes.

## Files that change

| File | Change |
|---|---|
| `.github/workflows/factory.yml` | Copied from Ed, then ported: OpenCode install, `OPENCODE_API_KEY` + `FACTORY_MODEL` env, runner-side Playwright MCP config, dev server around the Test stage, Node 24 |
| `.github/workflows/merging-agent.yml` | Same swaps |
| `.github/workflows/review.yml` | Same swaps, plus `setup-node` (Ed's had none) |
| `.github/factory/*.md` (9 prompts) | Copied byte for byte, no edits |
| `.github/factory/factory.mjs` | `claude()` → `opencode()`; everything else (branch naming, checklist, draft PR, `PROTECTED` guard, push, merge logic) untouched |
| `plugins/hooks/index.ts` | Turn-end check returns early when `process.env.CI` is set |
| `course/instructions/week2day4.md` | Rewritten for this repo: OpenCode setup, `origin`/`upstream`, the port steps, secret from `.env`, pinned model |
| `docs/changes/factory/intent.md`, `plan.md` | This folder |

Not touched: product code, `docs/spec.md`, `opencode.jsonc`, `.opencode/agents/`.

## Order of work

1. **Copy Ed's files** onto the branch from `upstream/week2day4-books`; diff confirms
   byte-identical.
2. **Port `factory.mjs`** — the one function that mattered:
   `claude -p <prompt> --session-id/--resume <uuid> … --output-format stream-json`
   becomes `opencode run --standalone --auto --archived --session <id> --format json
   --model $FACTORY_MODEL <guide + prompt>`. The `--append-system-prompt` guidance
   (foreground subagents, `check:quick` only) is prepended to the prompt text. The
   summary parses JSONL events defensively and logs the tail on failure.
3. **Port the three workflows** — install `@opencode/cli@2.4.2` + `@playwright/mcp@0.0.83`
   instead of `claude.ai/install.sh`; `CLAUDE_CODE_OAUTH_TOKEN`/`CLAUDE_ARGS` become
   `OPENCODE_API_KEY`/`FACTORY_MODEL`; Node 26 → 24; a step writes Playwright MCP into
   `~/.config/opencode/opencode.json` on the runner; `factory.yml` starts `npm run dev`
   with a readiness wait before the Test stage and stops it after.
4. **Hooks off-switch** — `if (process.env.CI) return` at the top of `onExecution`,
   skipping only the turn-end check; `.env` protection untouched.
5. **Prove it before GitHub minutes** (all local, cheap):
   - session ids must start with `ses` — a bare UUID is rejected (found by probe);
   - `--session` creates and resumes across invocations (a prompt answered "OK" was
     remembered by the next run);
   - `--format json` is JSONL (`step_start`/`text`/`step_finish`), not Claude's summary;
   - the key from `.env` as an env var + clean auth store + pinned model → exit 0;
     the stale key from `opencode auth export` → 401 (why `week2day4.md` pipes from
     `.env` instead);
   - `--auto` launches subagents under our project permissions (explore found
     `backend/app/routes/bills.py`);
   - `CI=true` → hook logs `skip … CI environment`, no check; without it → `check start`.
6. **Gates** — Prettier, ESLint, `tsc`, `node --check`, actionlint v1.7.12 on all three
   workflows, then the full `npm run check`.
7. **GitHub setup** — secret, "Allow GitHub Actions to create and approve pull requests",
   Issues on, `factory` label (all through `gh`, key piped from `.env`).
8. **Trial issue** — quote-to-invoice, end to end, then the lead's full check on the
   branch before merge.

## Risks

- **The subscription must be active** — MiMo-v2.6-flash is free within OpenCode Go, so
  factory runs draw no paid allowance, but the key stops working when the subscription
  lapses (renew in the console). A run stopped by that resumes with
  `workflow_dispatch`, from the stage that stopped.
- **Session state lives on the runner** — a restart-from-stage starts fresh sessions;
  the prompts read everything from `docs/changes/<branch>/`, so nothing is lost but the
  conversation.
- **`npx`-free MCP** — `playwright-mcp` is installed globally in the install step, so
  the MCP startup timeout (60s) only covers process start, not a download.
- **ui-check's app** — if `npm run dev` doesn't come up in 120s the step fails with the
  dev log attached, before any agent time is spent.
- **Factory pushes don't trigger CI** (GitHub doesn't run workflows on a workflow's own
  token) — the factory posts its own `factory / npm run check:quick` status instead; the
  lead runs the full `npm run check` locally before merging, as the course does.

## Proof

- `npm run check` green (intent criterion 1).
- actionlint + Prettier on the workflows; ESLint + `tsc` on the two edited scripts
  (criterion 2).
- The seven local probes listed in step 5 (criterion 3).
- The trial run's checklist, PR, review comment and ready state, plus the full check on
  the branch (criteria 4–5).
