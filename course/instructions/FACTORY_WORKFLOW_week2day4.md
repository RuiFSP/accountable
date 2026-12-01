# Software Factory Workflow

A reusable guide for delivering changes with a software factory: agents on
GitHub's runners take each issue through Plan → Build → Test → Review → Fixes on
its own branch and pull request, and a person gates every merge. This is what we
ran for week 2 day 4; the worktree workflow from day 3
(`WORKTREE_WORKFLOW_week2day3.md`) still applies for work you do yourself.

Adapt the issue intents, commands, and paths to your project. Not every
project needs every stage or artifact.

## Principles

- Treat product requirements and specifications as the authority for intended
  behavior; the factory updates them before it builds (spec before plan).
- The issue is the unit of work. Its intent must be self-contained: the agent
  cannot ask questions, so it decides as a careful developer would and records
  each decision under "Decisions" in the intent.
- A person writes the intents, reads the reviews, and merges. A passing factory
  run is not proof of correctness — the full check runs on your machine.
- Keep parallel changes isolated: one issue, one branch, one pull request.
- Make dependencies explicit: dependent issues wait for their prerequisite to
  merge; independent issues can run at the same time.
- The factory's rules come from `main`. A branch cannot rewrite the factory's
  own prompts or scripts.
- Separate Important findings from nits. The factory fixes Important; a person
  decides the nits.

## What changed from the worktree workflow

| | Week 2 day 3 (worktrees) | Week 2 day 4 (factory) |
|---|---|---|
| Where agents run | Your machine, one worktree per branch | GitHub runners, one job per issue |
| Unit of work | Branch + worktree you create | A labeled issue becomes a branch |
| Driving the stages | You paste each prompt yourself | Automatic; a checklist on the issue ticks off |
| Plan / design / plan.md | You prompt and review each | Committed by the stages; you read them on the PR |
| Review | You launch the reviewer subagent | A second agent in a fresh session, report posted on the PR |
| Fixing findings | You apply the fixes | The first agent fixes Important findings, reruns checks |
| Merge gate | You run the full checks | You run the full checks — unchanged |
| Parallelism | N worktrees on your machine | N issues on N runners; your machine is free |
| Best for | Exploratory, coupled, small work | Well-specified, independent changes |

## At a glance

Each stage commits its own checkpoint, so the branch tells the story:

| Stage | Commit it ends with | What it produces |
|---|---|---|
| Plan | `Plan: intent.md agreed` | `docs/changes/<branch>/intent.md` with the agent's decisions |
| Design | `Design: the spec` | `docs/spec.md` and area files updated for the product after the change |
| Build plan | `Build: plan.md` | `docs/changes/<branch>/plan.md` — files, order, risks, proof |
| Build | `Build: <issue title>` | The implementation and its tests |
| Test | `Test: checks and ui-check` | `npm run check:quick` green + `ui-check.md` report |
| Pull request | *(no commit)* | A draft PR on the branch, linked to the issue |
| Review | `Deploy: review` | `review.md` + the report as a PR comment |
| Review fixes | `Deploy: review fixes` | Important findings fixed, specs corrected, checks rerun |
| Finish | *(no commit)* | PR marked ready, `factory / npm run check:quick` status green |

Then the human gate: **you run `npm run check` locally and merge.**

## How the pieces fit

- `.github/workflows/factory.yml` — runs on an issue labeled `factory`; one job,
  one stage per step, checklist comment on the issue, transcripts kept as the
  `factory-logs-<issue>` artifact.
- `.github/factory/factory.mjs` — the orchestrator: branch naming, commits,
  the `opencode run` call per stage, the checklist, the PR. Each stage's JSONL
  events stream to the run's log as they arrive and the transcript file is
  written as it goes, so the log shows the agent working while it works and a
  run killed mid-stage still leaves its transcript behind. Every stage also
  carries a watchdog — no event for 90 minutes, or running past its own ceiling
  (test: 150 minutes) — so a hung stage fails on its own and says why, instead
  of spending the run's 340-minute budget in silence. The stall limit is twice
  the longest silence a healthy stage produces: a subagent's events are not
  relayed to the parent, so the ui-check pass looks dead for as long as 48
  minutes in the runs that succeeded.
- `.github/factory/*.md` — the stage prompts (same prompts as the course's
  instructions). They always load from `main`, so a factory branch can't edit
  them.
- `.github/workflows/merging-agent.yml` — after every push to `main`, merges
  `main` into each other open factory PR, resolves conflicts, reruns
  `check:quick`.
- `.github/workflows/review.yml` — a shared review agent for pull requests
  **you** open by hand. It skips factory-labeled PRs (the factory reviews its
  own).

```mermaid
flowchart TD
    A[Write the intent] --> B[Open an issue]
    B --> C[Add the factory label]
    C --> D[Plan]
    D --> E[Design]
    E --> F[Build plan]
    F --> G[Build]
    G --> H[Test + ui-check]
    H --> I[Draft pull request]
    I --> J[Review by a second agent]
    J --> K[Review fixes: Important only]
    K --> L[PR ready + green factory status]
    L --> M{Human gate: full npm run check}
    M -->|green| N[Merge on GitHub]
    M -->|fail| O[Fix on the branch, push, rerun]
    O --> M
    N --> P[Merging agent syncs the other open PRs]
    P --> Q[Close the issue, pull main, seed]
```

## What we did (week 2 day 4, the record)

1. **Ported Ed's factory from Claude Code to OpenCode.** Copied the three
   workflows and `.github/factory/` from `upstream/week2day4-books`, replaced
   the engine: `claude -p` → `opencode run --standalone --auto --session
   <id> --format json`, the OAuth token → the `OPENCODE_API_KEY` secret, added
   `FACTORY_MODEL=opencode-go/mimo-v2.6-flash`, Playwright MCP written to the
   runner's own config, a dev server started around the Test stage for ui-check,
   and a CI off-switch in the turn-end hook. Full record in
   `docs/changes/factory/`; the adapted instructions in `week2day4.md`.
2. **Set up GitHub once:** the secret, "Allow GitHub Actions to create and
   approve pull requests", Issues on, a `factory` label.
3. **Ran the trial:** issue #1 "Quote to invoice" labeled at 13:50, PR #7
   merged at 18:42 — seven stages green in about four and a half hours. 37
   files built, one Important finding (a button the API would refuse) plus four
   nits; the fix stage repaired the Important finding and corrected three spec
   files to settle the conflict the review found.
4. **Gated and merged:** lead ran the full `npm run check` locally (green),
   merged, the merging agent synced, CI passed, branch auto-deleted, issue
   closed.

## How to proceed

### 1. One-time setup (already done on this repo)

- The factory files are on `main`; the port is recorded in
  `docs/changes/factory/`.
- Repository: secret `OPENCODE_API_KEY`, Actions allowed to create PRs, Issues
  on, label `factory`, "Automatically delete head branches" on.
- An active OpenCode subscription — runs authenticate against it (MiMo on Go is
  free, but the key must be live).

### 2. Write the issue — the intent is your prompt

The intent is the entire brief; the factory stage prompts only wrap it. Use the
structure the course's intents use:

```markdown
# Intent: <change>

## Problem
Who has the problem, and what is difficult or missing?

## Proposed outcome
What should users be able to do or observe?

## Constraints
Rules, compatibility, performance limits, design rules — the
non-negotiables. Name the exact files or specs when a rule must hold.

## Not in this change
What this explicitly will not include.

## Success criteria
1. npm run check passes.
2. …observable, testable statements…
```

Because nobody can answer questions mid-run:

- Resolve ambiguities and spec conflicts **before** labeling. The agent will
  decide them and log the decisions at the end of the intent under
  "Decisions" — you'll read them on the PR, but a decision you never wanted is
  still a decision.
- Keep the intent in `docs/changes/` convention: the stage prompts will write
  `docs/changes/<branch>/intent.md`, `plan.md`, `ui-check.md` and `review.md`
  from it.
- State the checks rule explicitly if it matters ("every unit test under a
  second", "no new dependencies") — the reviewer enforces what's written.

Save it, then open the issue:

```bash
gh issue create --title "<Title>" --body-file intent.md
```

The title becomes the branch name (`Quote to invoice` → `quote-to-invoice`),
so keep it short and slug-friendly.

### 3. Label and watch

```bash
gh issue edit <n> --add-label factory
```

Only your own label starts a run (the workflow ignores anyone else's). Then:

- **The issue checklist** is the primary signal — each stage ticks it off.
- **The run page** shows the current step: Actions → Factory.
- **Transcripts** land in the `factory-logs-<issue>` artifact if you want to
  see exactly what the agent did.

Do not click "Ready for review" on the draft PR yourself — the factory's
finish step does it. (It's harmless if you do; the step no-ops.)

### 4. Read the review on the PR

When the Review stage posts, read it before the fixes land (they usually land
within the run):

- **Important findings** — the factory fixes these automatically in the next
  stage, including any spec corrections they imply. Skim the fix commit to
  confirm it did what the finding asked.
- **Nits** — nobody fixes these for you. Decide at merge time: fix by hand,
  fold into one later factory issue, or accept. The reviewer grades them; it
  won't block a merge.
- **"Could not run" notes** — the reviewer is read-only by design, so its
  verdict on "checks pass" is conditional on what's written in STATUS. Your
  local run is the real proof.

### 5. The human gate — full check on your machine

The factory only runs `check:quick` (no end-to-end tests; runners are too slow
for the full suite by design). Before merging:

```bash
git fetch origin
git checkout <branch>
npm run check
```

If e2e fails, it's usually a test bug the factory wrote (Ed's run: 8 such) —
fix on the branch, push, rerun. Never merge on the factory's green status
alone.

### 6. Merge

Merge on GitHub (or `gh pr merge <n> --merge` — note: if `gh` insists the PR
"was already merged" while the API says it's open, trust the API:
`gh api -X PUT repos/<owner>/<repo>/pulls/<n>/merge -f merge_method=merge`).

Then:

```bash
git checkout main
git pull origin main
npm run seed     # if you want the sample data refreshed
```

- The **merging agent** runs on the push and syncs your other open factory
  PRs — wait for its run to finish before merging the next one.
- **Direction of travel: `main` → the branch, never the branch → `main`.** A
  pull request never moves `main`; it is only brought *up to date* until it is
  mergeable. The `branch → main` merge is this step, done by hand. So a PR
  showing `CONFLICTING` means the branch is behind `main` — the normal state
  after anything merges, and the merging agent's cue, not a failure.
- To sync **one** branch without pushing to `main` first: Actions → Merging
  agent → Run workflow → the branch name (`workflow_dispatch` takes it as an
  input). It does the same merge, conflict resolution and `check:quick`.
- **Close the issue manually** — the PR body says "Built by the factory from
  #N", not "fixes #N", so GitHub won't close it on merge.
- The head branch deletes itself (auto-delete is on).

### 7. Sequencing several issues

```bash
# One at a time for prerequisites:
gh issue edit 2 --add-label factory          # Books first, alone
# …merge its PR…
# Then release the independent ones together:
gh issue edit 3 --add-label factory          # Profit and loss
gh issue edit 4 --add-label factory          # Balance sheet
gh issue edit 5 --add-label factory          # Journal
gh issue edit 6 --add-label factory          # Aged balances
```

- **Prerequisite first:** dependent issues build on the prerequisite's code and
  specs. Labeling them early means they plan against a `main` that doesn't have
  it yet. (Our sequence: Books alone, merge it, then the four reports at once.)
- **Independent issues can run in parallel** — each gets its own runner and
  branch. Your attention, not the machine, is the limit.
  - One limit is not attention: **every factory job is killed at 340 minutes**,
    whatever stage it has reached. Long runs sit close to it — on 2026-11-30
    four report issues were labeled together, two finished (4h38, 5h09) and two
    were cancelled at the cap while still in Test. If the issues are big, run
    fewer at a time so none is still going when its cap arrives.
- **Merge order:** one at a time. After each merge, wait for the merging agent
  to finish syncing the rest (its run appears in Actions), then merge the next.
  Conflicts are its job; it resolves them and reruns `check:quick`.

### 8. Restarting a run that stopped

A run stops partway on a crash, a lapsed subscription, or the 340-minute job
cap — the cap kills it at whatever stage it has reached, most often Test, and
that is the common one. The checklist shows the stage it stopped in. Restart
from the Actions tab: Factory → Run workflow → the issue's number and the
stage. Stages before the chosen one are skipped; the branch must already exist
for any stage after plan. Each attempt keeps its transcripts as an artifact.

**Every stage pushes the branch**, so a run stopped at Plan, Design, Build plan,
Build or Test leaves its work on GitHub: restart from the stage it stopped in and
the branch is already there. Starting again from `plan` rebuilds it — the push is
forced, so an earlier attempt's commits are replaced rather than the push
refused. Only a run that dies before its first stage commits anything leaves
nothing to restart from, and that is the stage you would restart from anyway; the
artifact keeps the transcript either way, not the code.

Until 2026-11-30 the branch was pushed for the first time at the pull-request
stage, so a run killed during Test left no branch at all and the only restart was
from `plan` — which is what cost issues #4 and #6 their first runs.

## Signals: where to look for what

| You want to know | Look at |
|---|---|
| Which stage is running | The issue checklist comment; the run page |
| What the agent is doing right now | The run's live log; the transcript artifact afterwards |
| Is the branch ready for me | PR: factory status green + "ready for review" |
| What the reviewer found | PR comment + `docs/changes/<branch>/review.md` |
| What the agent decided on its own | "Decisions" section at the end of the intent |
| Are my other PRs up to date | Merging agent's run in Actions (after each merge to `main`) |
| Did the full suite pass | Your own `npm run check` — the only real gate |

## Gotchas we hit on the first run

- **The "Review agent" check on a factory PR shows Skipped — leave it.** That's
  the shared reviewer for hand-opened PRs; it skips factory PRs by design. The
  factory's own review is a stage, not a check.
- **CI doesn't run on factory pushes** (GitHub doesn't start workflows from a
  workflow's own token). The factory posts its own
  `factory / npm run check:quick` status instead; CI runs when *you* push or
  merge.
- **The factory never runs e2e.** That's what your local gate is for.
- **Don't click "Ready for review" yourself**; the finish step does it.
- **`gh pr merge` once claimed a PR was already merged when it wasn't** — the
  REST API went through first try (see §6). Verify with
  `gh api .../pulls/<n> --jq '{state, merged}'` if in doubt.
- **Screenshot specs rewrite the showcase PNGs on every test run** — date
  drift in the sample data, not a visual change; restore them before committing
  unless the visuals really changed.
- **The Test stage does the ui-check itself, not through a subagent.** A child
  session's events never reach the run's log, so a hung subagent looks like
  plain silence until the watchdog kills the stage — which is what happened
  three times in a row on one issue, with `check:quick` green each time.
  `.github/factory/5-test.md` has the stage follow `.opencode/agents/ui-check.md`
  inline instead, so its steps appear in the log as it works.
- **A stage's tick is not its deliverable.** The first inline Test stage ran
  three minutes, wrote no `ui-check.md` and still ticked ✓ — the checklist only
  ever meant "opencode exited 0". `STAGES.test.verify` now checks the file
  after the commit and the push and fails the stage without it, and
  `pull-request` reuses an open PR so a restart from an earlier stage works
  once a PR exists.
- **The run needs a live subscription.** If it lapses mid-run the stage fails;
  renew, then restart from that stage.

## When not to use the factory

- **Exploratory or ambiguous work** — you can't answer the agent's questions
  mid-run. Nail the intent first, or do it yourself with the worktree workflow.
- **Tiny fixes** — opening an issue, labeling, waiting, gating a PR is more
  ceremony than the fix. Do it locally.
- **Work that needs your machine** — real data, local-only services, or
  anything with a secret the runner shouldn't see.
- **Coupled changes** — two issues that touch the same files will conflict
  constantly; sequence them or do them together yourself.

## Project-specific checklist

Confirmed on this repo (2026-11-29):

- Base branch: `main` (factory scripts always load from here)
- Issue → branch naming: title slugified (`Quote to invoice` → `quote-to-invoice`)
- Focused check (run by the factory): `npm run check:quick`
- Required full check (run by you before merge): `npm run check`
- UI verification: ui-check subagent during the Test stage, report to
  `docs/changes/<branch>/ui-check.md`
- Review: second agent, fresh session, report to `review.md` + PR comment
- Fixes: factory fixes Important only; nits are a person's decision
- Merge: one at a time; wait for the merging agent between merges
- Sync direction: the agent merges `main` into the PR branch (never the other
  way); `CONFLICTING` just means the branch is behind — dispatch the agent by
  hand for one branch if no push to `main` is coming
- Commit convention: the stage messages in the table above (set by `factory.mjs`)
- Issue closure: manual (the PR body doesn't auto-close)
- Branch cleanup: automatic on merge
- Restart: Actions → Factory → Run workflow → issue number + stage
- Limits: one run per issue (concurrency group); runner timeout 340 minutes;
  OpenCode subscription must be active for the run's duration
