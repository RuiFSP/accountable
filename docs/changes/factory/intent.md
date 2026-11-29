# Intent: the factory

## Problem

Building the accounting side of Accountable — the books, then the four reports and
quote-to-invoice — is six changes, each of which takes a person hours of prompting,
checking and fixing. The course's week 2 day 4 solves this with a software factory on
GitHub, but its engine is Claude Code: `claude -p` per stage, a `CLAUDE_CODE_OAUTH_TOKEN`
secret, `.mcp.json` for the browser. None of that is ours — we run OpenCode, with the
OpenCode Go subscription and `.opencode/agents/` for the reviewer and ui-check.

## Proposed outcome

The factory runs here, on OpenCode. An issue labeled `factory` starts a run on GitHub's
runners that takes it through Plan, Design, Build, Test, a draft pull request, a second
agent's review and its fixes — one branch named after the issue, a checklist comment on
the issue, transcripts kept as an artifact. A merging agent brings the other open factory
pull requests up to date after each merge; a review agent reviews any pull request a
person opens. The stage prompts are Ed's, unchanged; only the engine is ported.

## Constraints

- The stage prompts in `.github/factory/*.md` are copied from `upstream/week2day4-books`
  byte for byte; the port touches only `factory.mjs` and the three workflows.
- Every stage runs `opencode run --standalone --auto --session <id> --format json` on
  `FACTORY_MODEL` (`opencode-go/mimo-v2.6-flash`, free within Go), never the default
  model — the default resolves to a different free model (seaglass-alpha-free) whose own
  daily cap runs out mid-run.
- The model key reaches the runner as the repository secret `OPENCODE_API_KEY`; it is
  never written into the repo, and gitleaks still scans everything else.
- Playwright MCP is configured in the runner's own `~/.config/opencode/opencode.json`,
  written by the workflow — the repo's `opencode.jsonc` and the local setup don't move.
- The app runs only for the Test stage: the workflow starts `npm run dev` with a
  readiness wait before it and stops it after, because the ui-check subagent can't start
  anything itself and expects the sample data a fresh database seeds on first start.
- The turn-end check in `plugins/hooks/` does not run in CI (`process.env.CI`): the
  factory's stages run the checks themselves, and a failure there would inject a
  synthetic message into the factory agent's session. The `.env` protection stays on.
- Node 24 in all three workflows, to match `ci.yml`.
- Only the repo's owner can start the factory; a `factory` label from anyone else is
  ignored. The factory's scripts always come from `main`, so a branch can't rewrite its
  own rules.

## Not in this change

- The books, the four reports and quote-to-invoice themselves — they are the factory's
  first issues, opened after this merges.
- Running the factory on a schedule, or on repositories other than this one.

## Success criteria

1. `npm run check` passes.
2. actionlint and Prettier accept all three workflows; ESLint and `tsc` accept
   `factory.mjs` and the hooks edit.
3. Proven before any GitHub minutes are spent: headless `opencode run` authenticates
   with the key from `.env` as an env var on a clean machine, `--session` creates and
   resumes sessions (`ses_` ids), `--format json` parses, subagents launch under `--auto`,
   and `CI=true` skips the turn-end check while a local run still performs it.
4. GitHub is set up: the secret, "Allow GitHub Actions to create and approve pull
   requests", Issues on, and a `factory` label.
5. One trial issue (quote-to-invoice) runs the factory end to end: checklist ticks off,
   draft PR opens, review posts, fixes land, PR goes ready — and the lead's full
   `npm run check` passes on the branch before it merges.
