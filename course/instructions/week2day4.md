# Week 2 Day 4 instructions — this repo

Today a software factory builds the accounting side of Accountable. The books come first, because every report needs them: they go through the factory on their own, and you merge them. Then four issues go to the factory at once, one for each report: profit and loss, a balance sheet, the journal, and aged balances. A fifth small one turns an accepted quote into an invoice. Each issue starts an agent on GitHub's own computers, on your OpenCode Go subscription, that takes it through the six stages on its own branch and opens a pull request. A second agent reviews each one, the first fixes what the review found, and you review and merge.

This is Ed's day 4, adapted for this repo: the factory runs OpenCode instead of Claude Code, your remotes are `origin` (your repo) and `upstream` (Ed's), and the stage prompts are the same prompts as the earlier days, unchanged. The six issues' intents are below; one constraint in the books' intent is ours, marked where it appears.

The runs take many hours of agent time, on `opencode-go/mimo-v2.6-flash` — free within OpenCode Go, so they draw no paid allowance. The key must be active though: while the subscription runs you can start a factory issue at any hour, and one that stops (a crash, a limit on another model) is restarted from the stage that stopped, not worked around.

## Ed's checkpoints, if you want to compare

His versions came with your copy of the repo, on `upstream`:

```
git checkout upstream/week2day4-books   # the books merged, with the factory's files
git checkout upstream/week2day4-end     # the finished day: four reports and quote to invoice
npm run seed
npm run dev
```

`npm run seed` brings the local database up to date and puts the sample data back, with its journal entries. It asks first, because it replaces what's in your local copy: type `yes`. Open the menu under your initials, where Accounting lists the four reports, and open any invoice or bill to see the entries it made. This is Ed's build, not ours — `git checkout main` when you're done looking.

## Start from main

`main` holds our build — our Day 3 and everything since (the money pages, multi-user, cash flow). The six issues open on top of it. Nothing to move.

## Set up the factory

The factory is a few files: `.github/workflows/factory.yml` runs it when an issue gets the `factory` label, `.github/workflows/merging-agent.yml` brings its other pull requests up to date after each merge into `main`, `.github/workflows/review.yml` reviews each pull request you open, and `.github/factory/` holds the stage prompts and `factory.mjs`, which runs them.

### 1. Copy the files from Ed's checkpoint

```
git checkout upstream/week2day4-books -- .github/workflows/factory.yml .github/workflows/merging-agent.yml .github/workflows/review.yml .github/factory
```

The prompts in `.github/factory/*.md` need no change: they say "the reviewer subagent" and "the ui-check subagent", and ours are already in `.opencode/agents/`, and "Use the brand skill", which is in `.agents/skills/`.

### 2. Port the engine from Claude Code to OpenCode

Four edits, no product code.

**`.github/factory/factory.mjs`** — the `claude()` function becomes `opencode()`:

- `claude -p <prompt> --session-id/--resume <uuid> --permission-mode acceptEdits --allowedTools …` becomes `opencode run --standalone --auto --session <id> --format json`. OpenCode's sessions live in its data dir on the runner, so the stages that share a session (plan, design, build-plan; then build, test, review-fix) carry on from one another as before, and a `--session` id that doesn't exist yet is created — which is what starting again from a later stage needs on a fresh runner.
- `CLAUDE_ARGS` goes away: permissions come from `opencode.jsonc` plus `--auto`, which approves what isn't explicitly denied (`.env` stays denied).
- `--append-system-prompt` — run subagents in the foreground and wait for each; this machine is slower than a developer's; when a task asks for the checks, run `npm run check:quick`, never `npm run check` — is prepended to the prompt text inside the script instead.
- The stream-json summary parsing becomes a defensive parse of `--format json`; whatever it can't parse, it logs the tail. The transcript still lands in `factory-logs/` for the run's artifact.
- The model comes from one `FACTORY_MODEL` env var, passed as `--model`. Pin it: `opencode-go/mimo-v2.6-flash`, the model we use locally — never leave it unset, because the default resolves to a different free model (seaglass-alpha-free) whose own daily cap runs out mid-run.

**The three workflows**:

- Install OpenCode instead of `curl https://claude.ai/install.sh | bash`: `npm install -g @opencode/cli@2.4.2 @playwright/mcp@0.0.83` (pinned to what we validated; the CLI's postinstall fetches the native binary). Keep `npm ci`, `uv sync --frozen` and the pinned gitleaks step exactly as they are.
- `CLAUDE_CODE_OAUTH_TOKEN` becomes `OPENCODE_API_KEY` from the repo secret; `CLAUDE_ARGS` is dropped; `FACTORY_MODEL` is added.
- Node 24, to match our `ci.yml` (Ed uses 26).
- **Playwright MCP for ui-check**: Ed passes `--mcp-config .mcp.json`; ours writes the runner's own `~/.config/opencode/opencode.json` in a step before the stages, pointing at the globally installed `playwright-mcp` with `["playwright-mcp", "--browser", "chrome", "--headless", "--isolated"]` and a 60s startup timeout. Chrome comes from the runner image — no browser download. That way the ui-check stage has a browser and your local MCP config never moves.
- **The app for ui-check**: Ed's workflow never starts it, though his ui-check report shows it was running. Ours starts `npm run dev` with a readiness wait before the Test stage and stops it after.

**`plugins/hooks/index.ts`** — the turn-end check returns early when `process.env.CI` is set. Without that, every factory stage turn runs `npm run check:quick` again on the runner, and a failure would inject a synthetic message into the factory's own session. The `.env` protection stays on.

### 3. Check the port before spending a run

- actionlint and Prettier on the three workflows (download the pinned actionlint binary the way the workflow installs gitleaks).
- `npm run check` green — the hooks edit is the only JavaScript.
- A cheap local smoke test of the ported `opencode()` call: a throwaway prompt on a flash model, proving headless auth, session create and resume, and JSON parsing all work before any GitHub minutes are spent.

### 4. On GitHub, once for the repo

1. Push `main`:

   ```
   git push origin main
   ```

2. Open the Actions tab. If GitHub asks, enable workflows, as on Week 1 Day 4.
3. The model key, straight into a repository secret — never printed, never written into the repo, because gitleaks scans it. The key lives in `.env` as `OPENCODE_API_KEY` (opencode itself doesn't read `.env`; it authenticates from your auth store locally — `.env` is only where the key is kept for this step):

   ```
   node -e 'const {parseEnv}=require("node:util");const fs=require("fs");process.stdout.write(parseEnv(fs.readFileSync(".env","utf8")).OPENCODE_API_KEY||"")' | gh secret set OPENCODE_API_KEY
   ```

   Check it took: `gh secret list` should show `OPENCODE_API_KEY`.
4. In Settings, open Actions, then General, and under Workflow permissions tick "Allow GitHub Actions to create and approve pull requests", then Save. The factory opens its pull requests as GitHub Actions.
5. Open the Issues tab, turn Issues on in Settings if it's off, and add a label called `factory` (`gh label create factory`).

The factory needs nothing else: no GitHub app.

*Set up on 2026-11-29: all four steps above done (secret, PR permission, issues, label), the port merged to `main`, and the trial issue — quote-to-invoice — labeled and running as issue #1. The five other issues (Books, Profit and loss, Balance sheet, Journal, Aged balances) exist unlabeled; label Books first and merge it before labeling the four reports.*

## Prepare main: the books, through the factory

Every report needs the books, so they go to the factory first, on their own. The books' intent also covers what the four reports share, so they don't each build it their own way: the Accounting menu with a place for each report, and the backend's questions about balances and entries.

Open an issue titled `Books` with the intent below as its text, and add the `factory` label. The checklist on the issue ticks off the stages as the factory works. When its pull request is ready, review and merge it as under "Review and merge" below, before you open the other issues.

The workflow already carries `PROTECTED=backend/tests/test_books_checks.py`: once main has that file, no later factory branch may change it.

````
# Intent: the books

## Problem

Accountable records invoices, payments and bills, but it keeps no books. Nobody can see whether the business is making a profit, what it owns and owes on a given day, or check that the figures add up the way an accountant would.

## Proposed outcome

Accountable keeps double-entry books in the background. Every event that moves money posts a journal entry: issuing or voiding an invoice, recording or deleting a payment, adding, changing or deleting a bill, marking a bill paid or unpaid, and the opening cash balance in Settings. The records that already exist get their entries too, so the books are complete from the first day.

A new Accounting section in the menu has four pages for the reports to come: Profit and loss, Balance sheet, Journal and Aged balances. For now each says the report is coming soon. The backend gives those reports what they'll need: any account's balance on a given date, each account's totals month by month, and the entries behind any figure, each linking to the invoice, payment or bill it came from.

## Constraints

- A fixed chart of accounts: Cash, Receivable, Payable, Tax payable, Owner's equity, Revenue, and one expense account for each bill category (Software, Contractors, Travel, Office, Marketing and Other).
- Issuing an invoice debits Receivable with its total, and credits Revenue with its subtotal and Tax payable with its tax, on the issue date. A payment debits Cash and credits Receivable, on the payment date.
- A bill debits the expense account for its category with its total, tax included, and credits Payable, on the bill date. Tax on a bill counts as part of the expense, since Accountable doesn't claim tax back. Marking a bill paid debits Payable and credits Cash, on the date it was paid.
- The opening balance in Settings debits Cash and credits Owner's equity, on its date. The fields already exist (`opening_balance_cents` and `opening_balance_date`, from the cash-flow change) and the sample data carries one: post its entry; the fields are not this change's to add.
- Every entry balances: its debits equal its credits, to the cent. Amounts are whole cents.
- Entries are never changed or deleted. When something is voided, deleted, changed or undone, a reversing entry cancels the old one, dated the same as the entry it reverses, and a changed bill or opening balance then posts a new entry. That way every month's figures still match the records.
- An entry is posted in the same database transaction as the change that causes it, so a record never exists without its entry, or an entry without its record.
- Each entry records which record it came from, what kind of event it was, and who made the change.
- The four checks below run in their own test file, backend/tests/test_books_checks.py, which no later change may edit: every entry balances; the books as a whole balance; Receivable equals what the issued invoices say is still owed; Payable equals the total of the unpaid bills.
- The Accounting pages follow the app's design, in light and dark mode, and each placeholder says plainly what the page will show.
- Every unit test, old and new, runs in under a second on this computer, because CI runs on a much slower machine.
- No new dependencies unless the plan makes the case for one.

## Not in this change

- The reports themselves.
- Entering journal entries by hand, or changing the chart of accounts.
- Closing a year, tax returns, or claiming tax back on bills.
- Bank accounts or reconciling with a bank statement.

## Success criteria

1. npm run check passes.
2. Every invoice issued, payment, void, bill, bill paid and opening balance has exactly the entries above, and a reversal cancels its entry exactly.
3. Receivable matches the invoices, Payable matches the bills, and the books balance, on the sample data and after every kind of change.
4. On a fresh copy with the sample data, the ledger's Cash today equals the cash balance the dashboard's cash flow chart shows for today.
5. The Accounting section appears in the menu with its four pages, each saying what's coming.
````

## The issues

Open one issue for each change below, with the title shown and the intent as its text. Then select all of them in the issue list and add the `factory` label to every one at once. Each label starts its own run of the factory: watch them in the Actions tab, and the checklist on each issue ticks off the stages.

They all build on the books, so none of them gets the label until the books' pull request is merged.

#### Profit and loss

````
# Intent: profit and loss

## Problem

The dashboard shows sales and cash, but nobody can see whether the business is making a profit, or where its money goes.

## Proposed outcome

The Profit and loss page under Accounting opens with a chart of the last 12 months: revenue as one bar each month, expenses beside it stacked by category in each category's color, and a bold line for the profit. Below the chart, the statement for a chosen period: revenue, each expense category, total expenses, profit, and the profit margin as a percentage. A switch picks a month, a quarter or a year, with arrows to step back through earlier periods, and each figure shows its change from the period before. Clicking any figure, in the chart or the statement, opens the entries behind it, each linking to its invoice or bill.

## Constraints

- Every figure comes from the books, never worked out again from the invoices and bills.
- Revenue counts when an invoice is issued, and expenses on the bill date, so the page explains in one line that profit isn't the same as cash.
- The expense categories use the same colors as the spending chart in the dashboard's Money section.
- The chart matches the dashboard's other charts: the same chart library, the brand's colors in light and dark mode, and the same tooltips.
- A change from a period with nothing in it shows as new, never as a percentage, and nothing divides by zero.
- Every unit test, old and new, runs in under a second on this computer, because CI runs on a much slower machine.
- No new dependencies unless the plan makes the case for one.

## Not in this change

- Budgets, or comparing against a budget.
- A cash basis view.
- Exporting or printing the statement.

## Success criteria

1. npm run check passes.
2. Each month's revenue and expenses match the books' entries for that month exactly, and the statement adds up.
3. Clicking a figure lists exactly the entries behind it.
4. The month, quarter and year switches and the arrows show the right periods, with the right changes from the period before.
5. On a fresh copy with the sample data, the chart shows a full year and the page looks like it belongs in the app.
````

#### Balance sheet

````
# Intent: balance sheet

## Problem

Nobody can see what the business owns and what it owes on a given day, or see for themselves that the books balance.

## Proposed outcome

The Balance sheet page under Accounting shows two columns side by side. On the left, what the business owns: Cash and Receivable. On the right, what it owes and what belongs to the owner: Payable, Tax payable, Owner's equity and the profit to date. Each column's total sits at the bottom, with a clear mark when the two are equal. Above the columns, two stacked bars of the same height, one for each side, are made of the accounts in their own colors. A slider runs across the last 12 months, stopping at each month's end and at today. Moving it redraws the bars and the figures for that date, so you can watch the business change month by month and stay balanced. Clicking any figure opens the entries behind it, up to that date.

## Constraints

- Every figure comes from the books, as they stood at the end of the chosen date.
- The profit to date is all revenue less all expenses up to that date, since the books are never closed.
- If the two sides ever differ, the page says so plainly, with the difference, rather than hiding it.
- The slider works with the keyboard as well as the mouse.
- The bars match the dashboard's charts: the same chart library, the brand's colors in light and dark mode, and the same tooltips.
- Every unit test, old and new, runs in under a second on this computer, because CI runs on a much slower machine.
- No new dependencies unless the plan makes the case for one.

## Not in this change

- Comparing two dates side by side.
- Financial ratios.
- Exporting or printing the statement.

## Success criteria

1. npm run check passes.
2. For every date on the slider, each account's figure matches its balance in the books on that date, and the two sides are equal.
3. Clicking a figure lists exactly the entries behind it up to that date.
4. On a fresh copy with the sample data, the bars and columns are full for every month and the page looks like it belongs in the app.
````

#### Journal

````
# Intent: the journal

## Problem

The books are hidden. Nobody can see the entries an invoice or a bill made, or follow an account's balance over time.

## Proposed outcome

Every invoice, payment and bill shows an Accounting panel with the entries it made: each line's account, debit and credit, with reversals marked. The Journal page under Accounting lists every entry, newest first, with filters for the account and the dates, and a search by description or document number, each entry linking to the record it came from. Clicking an account anywhere opens its ledger: a chart of its balance over the last 12 months, and every line that touched it with a running balance.

## Constraints

- Everything here is read only. Entries can't be changed from these pages.
- Debits and credits are shown the way an accountant expects: in two columns, with each entry's totals equal.
- The Journal and each ledger stay quick with every entry in the sample data, and load more as you scroll or page.
- The chart matches the dashboard's other charts: the same chart library, the brand's colors in light and dark mode, and the same tooltips.
- Every unit test, old and new, runs in under a second on this computer, because CI runs on a much slower machine.
- No new dependencies unless the plan makes the case for one.

## Not in this change

- Entering or editing journal entries.
- Exporting the journal.

## Success criteria

1. npm run check passes.
2. The Accounting panel on an invoice, a payment or a bill shows exactly the entries it made, reversals included.
3. Each ledger's running balance ends at the account's balance in the books.
4. The filters and search find the right entries.
5. On a fresh copy with the sample data, the Journal, the ledgers and the panels are full and look like they belong in the app.
````

#### Aged balances

````
# Intent: aged balances

## Problem

The dashboard shows how much is overdue in total, but not who owes it or for how long. The same goes for what we owe our suppliers.

## Proposed outcome

The Aged balances page under Accounting has two views: what customers owe us, and what we owe suppliers. Each lists the organizations with money outstanding, splitting what each owes into not yet due, 1 to 30, 31 to 60, 61 to 90 and over 90 days past due. Each organization has a horizontal bar made of those parts, in colors that go from calm to alarming, and the list starts with whoever has the oldest money outstanding. A totals row sits at the bottom. Clicking an organization shows its open invoices or bills, and a date picker shows the balances as they stood on an earlier day.

## Constraints

- Money is aged by its due date.
- The totals agree with the books: what customers owe equals Receivable, and what we owe equals Payable, on the chosen date.
- The parts use the same colors as the overdue chart in the dashboard's Money section.
- The bars match the dashboard's charts: the same chart library, the brand's colors in light and dark mode, and the same tooltips.
- Every unit test, old and new, runs in under a second on this computer, because CI runs on a much slower machine.
- No new dependencies unless the plan makes the case for one.

## Not in this change

- Sending statements or reminders.
- Exporting or printing the report.

## Success criteria

1. npm run check passes.
2. Each organization's parts add up to what it owes, and the totals equal Receivable and Payable in the books on the chosen date.
3. Tests with fixed dates prove which part each invoice and bill falls in, including on the boundary days.
4. On a fresh copy with the sample data, both views have customers and suppliers in every part and the page looks like it belongs in the app.
````

#### Quote to invoice

````
# Intent: quote to invoice

## Problem

When a customer accepts a quote, someone has to type its lines again into a new invoice, which is slow and invites mistakes.

## Proposed outcome

An accepted quote has a Create invoice button. It makes a draft invoice on the quote's deal with the quote's lines, quantities, prices and Bill to, and opens it. The quote then links to its invoice, and the invoice links back to the quote.

## Constraints

- Only an accepted quote can make an invoice, and only one. After that the button opens the invoice.
- The invoice is an ordinary draft that can be changed until it's issued.
- The lines keep the quote's prices, even if a product's price has changed since.
- The tax comes from Settings, as on every invoice. If the rate has changed since the quote, the draft says so.
- The sample invoices that match an accepted quote are linked to it.
- Every unit test, old and new, runs in under a second on this computer, because CI runs on a much slower machine.
- No new dependencies unless the plan makes the case for one.

## Not in this change

- Invoicing part of a quote, or a deposit.
- One invoice for several quotes.

## Success criteria

1. npm run check passes.
2. The invoice's lines, quantities and prices match the quote's exactly.
3. A second invoice from the same quote is refused, through the page or the API.
4. The quote and the invoice link to each other.
````

## Review and merge

Each pull request opens as a draft while the factory works, and becomes ready when the review's fixes are in. Then, as the lead, read the change and the review, and run the full checks on your computer before you merge it:

```
git fetch origin
git checkout <the pull request's branch>
npm run check
```

The factory runs `npm run check:quick`, which skips the end-to-end tests. Ed's run had eight end-to-end tests fail on his computer, all mistakes in the tests; ours runs the full suite, so expect the same class of fix. Fix them on the branch, run `npm run check` again and push with `git push origin <the pull request's branch>` before merging. Then merge it on GitHub. After each merge the merging agent brings the others up to date with `main`, resolving any conflicts and running the checks again, so merge the next one when it has finished.

Then bring your local `main` up to date:

```
git checkout main
git pull origin main
npm run seed
npm run dev
```

## Notes that only matter here

- **The factory's scripts always come from `main`** (`git archive origin/main .github/factory`), so a factory branch can't rewrite its own rules. To change a prompt, change it on `main`.
- **CI doesn't run on the factory's pushes**: GitHub doesn't start workflows from pushes made with a workflow's own token. The factory posts its own check on the pull request instead, "factory / npm run check:quick". A push from your computer runs CI as usual.
- **A run that stops partway** — a crash, or the OpenCode subscription lapsing mid-run: the checklist on the issue shows where. Start it again from that stage in the Actions tab: Factory, then Run workflow, with the issue's number and the stage. Each run keeps the agents' transcripts as an artifact called `factory-logs-<issue number>`.
- **Only you can start the factory**: the workflow ignores a `factory` label added by anyone else, so nobody else's issue text can run it.
