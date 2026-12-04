# Accountable

A sales CRM for a small team, on the web — the everyday CRM essentials done well, built to grow into a full Business OS. A private Salesforce for one team: organizations, contacts, deals, products, invoices and payments, a pipeline board, activities and follow-ups, the team's own company settings, and a dashboard that shows how sales are going at a glance.

**Live: [accountable-qie9.onrender.com](https://accountable-qie9.onrender.com/)** — sign in with your email and password (people are added in Supabase's dashboard; there is no sign-up page).

![The Accountable dashboard in light mode](assets/dashboard-light.png)

## Features

- **Dashboard** — revenue won in the last 12 months, open pipeline, expected revenue, overdue follow-ups, the sales funnel, recent activity and the follow-up list, all computed server-side from one endpoint, and below them one Money section: the cash flow chart with its balance line and three-month forecast, what customers owe with its aging bars and the payments received, and what is owed to suppliers with bills to pay, overdue, due soon and spending by category.
- **Accounting** — the double-entry books that every invoice, payment and bill posts to: the Profit and loss report with twelve months of revenue and expenses beside a bold profit line, a statement for a chosen month, quarter or year with each figure's change from the period before, and every figure opening the entries behind it; the Journal of every entry with account, date and search filters; each account's ledger with its balance over the last twelve months; Aged balances for customers and suppliers in five aging buckets as of any day, its totals equal to Receivable and Payable; and the Balance sheet — what the business owns against what it owes, the two sides balancing or the difference named plainly, two stacked bars in the accounts' own colors, a slider across the last twelve months stopping at each month's end and at today, and any figure opening the entries behind it up to that day.
- **Organizations, contacts, deals** — full list pages with search, sorting and filters, detail pages with a newest-first timeline, and add/edit dialogs.
- **Products** — the price list of what the business sells, with unit prices, archive and restore instead of delete, and who added and last changed each one.
- **Invoices and payments** — one invoice per won deal, issued with its number and due date from the payment terms, voided, and downloaded as a PDF in three designs; payments recorded against it with paid against still owed; the Invoices tab with search and status filters, the invoice panels on the deal and organization pages, and the Money section on the dashboard.
- **Bills** — the money owed to suppliers: each bill's supplier, number, dates, category and total, a status derived from its dates, one click to mark it paid or unpaid again, and each organization's own bills panel.
- **Pipeline** — the open deals as cards on a board, one column per stage, drag between or within columns, with column totals and late deals called out.
- **Quotes** — a customer's document on a deal: lines from the price list with the totals and the document's preview beside the form, sent as a PDF the server builds from the saved values, answered accepted or declined (accepting wins the deal), and counted in the Money tab's five totals.
- **Activities and follow-ups** — log calls, emails and tasks on a record, with overdue and upcoming follow-ups on the dashboard and a mark-done checkbox.
- **Team sign-in** — Supabase Auth with email and password; every record shows who added it and who last changed it.
- **Company settings** — the team's own details in one page: name, address, email and phone, tax label and rate, payment terms, and quote and invoice prefixes, with who last changed them.
- **Search** — one search box in the top bar across organizations, contacts, deals and active products, plus the search box on each table.
- **Copilot** — a button in the top bar opens a panel over whatever page is behind it: a question or request in plain English is worked out by calling the app's own API through tools, each tool shown as it goes, and answered in one piece. It reads the CRM and the books, and makes the everyday changes the app allows — each behind its own confirmation — as the signed-in user; the model comes from OpenRouter and is named in company settings.
- **Light, dark and system** — the theme follows the device or your choice, remembered across visits; dark mode meets WCAG AA.
- **Safe deletes** — a confirmation lists exactly what a delete will cascade to, with counts and names, before anything is removed.

## Screenshots

| Light mode                                                                    | Dark mode                                                                       |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| ![The dashboard in light mode](assets/dashboard-light.png)                   | ![The dashboard in dark mode](assets/dashboard-dark.png)                         |

| Light mode                                                                       | Dark mode                                                                          |
| -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| ![The pipeline board in light mode](assets/pipeline-light.png)                   | ![The pipeline board in dark mode](assets/pipeline-dark.png)                       |

![A quote's document, the customer's paper](assets/quote.png)

## Tech stack

| Layer       |                                                                                                   |
| ----------- | --------------------------------------------------------------------------------------------------- |
| Backend     | FastAPI, SQLAlchemy Core, SQLite locally / Postgres on Supabase, Alembic migrations, Pydantic settings |
| Frontend    | React 19, TypeScript, Vite, TanStack Table, Recharts, dnd-kit                                        |
| Sign-in     | Supabase Auth (RS256 JWT verified on every request) and a local sign-in for the sample data           |
| Tests       | pytest (backend), Vitest (frontend), Playwright (end-to-end on Chrome), node:test (scripts)           |
| Quality     | Prettier, ESLint, ruff, ty, complexity ≤ 15, gitleaks, unit coverage ≥ 80% — all in `npm run check`    |
| Deployment  | Render (`render.yaml`) in front of Supabase, one free web service                                     |

Details: [docs/TECH_STACK.md](docs/TECH_STACK.md).

## Quick start

Requires Node 24 or later, Python 3.12 with [uv](https://docs.astral.sh/uv/), and Chrome for the end-to-end tests.

```bash
npm install
npm run dev
```

That starts the backend (http://127.0.0.1:8000) and the frontend (http://localhost:5173) together against a local SQLite database filled with sample data. Pick a made-up teammate on the sign-in screen and use it — no Supabase project and no `.env` needed.

The Copilot is the one thing that wants a setting of its own: `OPENROUTER_API_KEY`, from [OpenRouter](https://openrouter.ai) (free models included). Without it the panel still opens and says so in plain words. With it, put it in `.env` and export it into the shell that runs `npm run dev` — only `npm start` and `npm run seed` read `.env` on their own:

```bash
set -a; source .env; set +a; npm run dev
```

| Command            | What it does                                                                                  |
| ------------------ | ----------------------------------------------------------------------------------------------- |
| `npm run dev`      | The local copy: backend + frontend, sample data, made-up teammates                                |
| `npm test`         | Everything: backend, frontend, scripts and end-to-end tests                                      |
| `npm run seed`     | Rebuild the sample data, naming the database it will wipe before asking                          |
| `npm run check`    | Every gate: formatting, lint, type checks, secrets and tests with coverage                        |
| `npm run check:quick` | The same without the end-to-end tests                                                        |
| `npm start`        | The shared copy, the way Render runs it: needs `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` in `.env`, and takes `OPENROUTER_API_KEY` there for the Copilot |

The end-to-end run starts its own servers and temporary database, so a running `npm run dev` is not in its way. Test runs in separate worktrees take turns: two go at once, and the rest wait and say so.

## Deploying

The app is set up for Render's free plan as one web service (`render.yaml`): the build compiles the frontend, the backend serves it and runs the migrations on start, and the API answers 401 until you sign in.

1. Create a Supabase project and add your team's users under Authentication → Users, then turn sign-ups off — there is no sign-up page.
2. Put `DATABASE_URL`, `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in Render's environment for the service (they are named `sync: false` in `render.yaml`, so their values never live in the file).
3. Add `OPENROUTER_API_KEY` there too, as an environment variable of the service (Render asks for secrets only when a service is first set up, so this one is added by hand). It stays server-side: never a `VITE_` value, and marked `sync: false` so the build never sees it. Without it the deployed Copilot answers with its missing-key sentence.
4. Deploy; `npm run seed` against the same settings fills an empty Supabase database with sample data.

See [docs/specs/running.md](docs/specs/running.md) for both ways to run it.

## Project layout

- `backend/` — the FastAPI app, migrations and pytest suite.
- `frontend/` — the React app, its styles and the Vitest suite.
- `e2e/` — the Playwright suite; `playwright.config.ts` starts the app itself.
- `scripts/` — `seed`, `start`, the `.env` splitting, and the test runner with its port slots and turns.
- `docs/` — the spec and its area files, standards, status, and one folder per change.
- `plugins/hooks/` — the OpenCode hooks: the turn-end check and `.env` protection.
- `course/` — material from the course this repo started from; see the credit below.

## Documentation

- [docs/spec.md](docs/spec.md) — what the product is, problem statement and the index of area specs (start here).
- [docs/STATUS.md](docs/STATUS.md) — what is built, reviewed and left to do.
- [docs/STANDARDS.md](docs/STANDARDS.md) — how the code is written here.
- [docs/TECH_STACK.md](docs/TECH_STACK.md) — the stack in more detail.

## Where it stands

Done and reviewed: the CRM MVP (accepted), multi-user sign-in on Supabase with attribution and search, products, company settings, light/dark/system themes, quotes, invoices and payments, bills, quote-to-invoice, the double-entry books with profit and loss, the journal, aged balances and the balance sheet, the cash flow chart, the Copilot, the quality harness (pre-commit hooks, turn-end checks, CI on every push) and the app deployed to Render.

Next: the pieces deliberately left out for now — roles and permissions, mobile layout, AI features beyond the Copilot, integrations, currencies other than USD, tags, custom fields, import/export. The full list is in [docs/spec.md](docs/spec.md); the running log is [docs/STATUS.md](docs/STATUS.md).

## Acknowledgements

Forked from [ed-donner/accountable](https://github.com/ed-donner/accountable), the project for Ed Donner's course *The AI-Native Software Engineer in the Agentic Era*. This repository is my own build of Accountable; the course material still lives here under `course/`, and the full course guide is at the upstream repo.
