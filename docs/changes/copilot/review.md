# Review: Copilot (branch `copilot` vs `main`) — 2026-12-03

Scope reviewed: `git diff main...HEAD` (61 files, ~5163 insertions), read in full for every changed source file, plus `docs/spec.md`, `docs/specs/copilot.md`, `docs/specs/company-settings.md`, `docs/specs/design.md`, `docs/specs/look-and-feel.md`, `docs/specs/running.md`, `docs/STANDARDS.md`, `AGENTS.md`, `docs/REVIEW.md`, `docs/changes/copilot/intent.md` and `plan.md`.

**What I could not run:** no gates (shell here is limited to read-only git/grep/rg — `npm`/`pytest` were not attempted), no live page, and no real model. Statements about the OpenAI/OpenRouter message contract are from the route's own contract (`docs/changes/copilot/plan.md` line 9, `backend/app/routes/copilot.py`) and the API's published shape, not from a live call. Test counts and coverage below are quoted from `docs/STATUS.md`'s recorded run and are **unverified by me**.

---

## Critical

**None.** No data loss, no secret or permission leak, no path where the Copilot writes without a confirmation.

---

## Important (must be fixed before merge)

### 1. A stopped turn leaves `tool_calls` with no tool results, so the next question is sent in a malformed conversation — and cannot recover without a reload

- `frontend/src/lib/copilot.ts:891-895` — at the round cap, `takeTurn` pushes the reply's assistant message (with `tool_calls`) and then pushes `ROUND_CAP` as a *second* assistant message and stops: the just-issued calls are never run and never answered.
- `frontend/src/lib/copilot.ts:908-913` — an unknown tool name clears the whole queue (`queueRef.current = []`), so any *other* calls in the same reply also go unanswered.
- `frontend/src/lib/copilot.ts:979-984` — a confirmed write that fails ends the turn with the rest of that reply's queued calls still unanswered.
- `backend/app/routes/copilot.py:59-71` — `_checked` validates roles and that a `tool` message names its call, but never that every `tool_calls` id has a following result; the panel's history is forwarded as-is (`routes/copilot.py:51-54`).

Consequence: after any of those three stops, the stored conversation contains an assistant `tool_calls` message with no matching `tool` messages (and, at the cap, two consecutive assistant messages) — a shape the OpenAI chat contract the route is built on does not accept. Providers that validate (OpenAI and most OpenAI-compatible backends, which is what OpenRouter fronts) reject the next turn with a 400, which `_failure` (`backend/app/copilot.py:425-438`) maps to the generic *"The model could not be reached. Try again in a moment."* — misleading, and repeated on every subsequent question because the history never heals; the user must reload to talk to the Copilot again. Where a provider does tolerate it, the model is still handed a tool call it made and never got an answer to.

Tests miss this: `frontend/src/components/CopilotPanel.test.tsx:247-257` asserts the cap message and the call count but never asks a second question afterwards, and the unknown-tool and write-failure tests (`CopilotPanel.test.tsx:233-245`, `311-329`) do the same. Every e2e walk stops at the first refusal (`e2e/copilot.spec.ts:217-244`, `299-318`).

### 2. `save_deal`, `save_contact` (and `save_product`'s price) are validated only *after* the user confirms — and the tool schema tells the model those fields are optional

- `backend/app/copilot.py:351` — `save_contact`'s schema `required` is `("name",)` only; `backend/app/copilot.py:367` — `save_deal`'s is `("name", "organization_id", "value_cents", "probability")`, no `stage`; `backend/app/copilot.py:379` — `save_product` requires `("name", "price_cents")`.
- `frontend/src/lib/copilot.ts:232` — `contactPayload` demands `status` (`requiredChoice`); `frontend/src/lib/copilot.ts:248` — `dealPayload` demands `stage`. Neither is checked by the matching `describe` (`frontend/src/lib/copilot.ts:690-693` and `706-709` check the name only).
- The APIs these proxy default exactly those fields: `backend/app/routes/contacts.py:23` (`status: ContactStatus = "lead"`) and `backend/app/routes/deals.py:32` (`stage: Stage = "New"`).

Consequence: a call that is **valid per the schema the server sends and valid per the API** (e.g. `save_contact {name: "Bob"}`) passes `describe`, is shown to the user as a confirmation, and only fails in `run` — `frontend/src/lib/copilot.ts:979-984` then ends the whole turn with *"status is required."* and no model turn to fix it. That contradicts `ToolSpec`'s own promise (`frontend/src/lib/copilot.ts:48-50`, "a bad call refuses before anything is asked") and `plan.md` line 38 ("argument validation … refuses in plain words"). The schema actively steers the model into the failure, since it marks the field optional. For `save_contact` the handler is stricter than the API it mirrors, which `docs/specs/copilot.md:7` ("the same call the app's own pages make") rules out.

Coverage: no test runs `save_contact`, `save_deal` or `save_product` at all — `frontend/src/lib/copilot.test.ts:568-584` only compares their `invalidates` lists, and no e2e walk exercises a create/edit write (`e2e/copilot.spec.ts` walks `move_deal` only).

### 3. Three Copilot writes don't invalidate the keys their result changes, so the page behind the panel keeps showing the old value

`docs/specs/copilot.md:19` (decision 2) requires a confirmed change to refresh "what it touched", and `AGENTS.md`'s *Every write settles on the server's copy* requires every query key the result changes — a rule that has already broken twice in this repo.

- **Record/delete a payment** — `frontend/src/lib/copilot.ts:607` and `:626` declare `["invoices"], ["entries"], ["dashboard"]`. The invoice detail page is keyed `["invoice", invoiceId]` (`frontend/src/pages/money/Invoice.tsx:437`), which the `["invoices"]` prefix does **not** match, so recording a payment through the Copilot while the invoice is open leaves its document, paid bar, balance and payments list stale (the Accounting panel *does* refresh via `["entries"]`, so the page is inconsistently stale). The app's own payment path refreshes `["invoice", invoiceId]` and `["deals"]` as well (`frontend/src/pages/money/Invoice.tsx:462-472`).
- **Accept a quote** — `frontend/src/lib/copilot.ts:656` declares `["quotes"], ["deals"], ["dashboard"]`, but an accept runs `stages.move`, which writes the timeline entry; the app's own accept refreshes `["activities"]` for exactly that reason (`frontend/src/pages/money/Quote.tsx:158-161`, "the timeline gained an entry"). The deal page's timeline (`frontend/src/pages/Deal.tsx:29`) stays stale while the board behind it moves — the identical miss `AGENTS.md` records from 2026-11-14. Note the Copilot's own `move_deal` (`frontend/src/lib/copilot.ts:556`) *does* invalidate `["activities"]`, so the two paths disagree inside this change.
- **Send/decline/accept a quote** — none of the three (`frontend/src/lib/copilot.ts:638`, `:647`, `:656`) touches `["quote", quoteId]`, the open quote page's key (`frontend/src/pages/money/Quote.tsx:89`, set directly by the app's own action at `:144` and `:157`). A user looking at QT-0002 who asks the Copilot to accept it keeps seeing "Sent" with the Accept button still offered, while the step says it was accepted — inviting a second, refused, attempt.

The declared lists are asserted exactly as they are (`frontend/src/lib/copilot.test.ts:544-565`), so the tests currently pin the gap rather than catch it; no e2e walk covers a payment, a quote action or an accept behind the panel.

---

## Nits (at most five; non-blocking)

1. **The `save_*` confirmations show only the name.** `frontend/src/lib/copilot.ts:691`, `:706`, `:724` describe a create/replace by name alone, so a stage, value, probability, status or price change inside the write is invisible at the moment the user is asked to Confirm (`move_deal` at `:554-555` does show its stage; these don't).
2. **Two clocks for "today".** `backend/app/copilot.py:56` puts the *server's* `date.today()` into the prompt while claiming it is "the same clock the pages read", but the panel fills dates from the browser's `isoToday()`/`datetimeLocalNow()` (`frontend/src/lib/copilot.ts:182-192`). On Render (UTC) an evening user in the Americas gets a prompt saying tomorrow's date beside writes stamped today — the exact hazard `AGENTS.md` warns about under *Dates and times*.
3. **A mistyped model name reads as a network fault.** `copilot_model` is free text with no existence check; OpenRouter's 400/404 for an unknown model falls through `backend/app/copilot.py:431-438` into `UNREACHABLE` ("could not be reached"), which doesn't name what is wrong as `docs/specs/copilot.md:22` (decision 5) asks. The same sentence is what finding 1's malformed-history 400 produces.
4. **Two arguments aren't validated the way ids and amounts are.** `frontend/src/lib/copilot.ts:182-192` passes a model-supplied non-ISO day straight to date-typed params (a confirmed write then dies on Pydantic's own field wording, e.g. *"paid_on: Input should be a valid date"*, via `detailMessage` at `frontend/src/api/client.ts:539-559`), and `frontend/src/lib/copilot.ts:527` silently answers an omitted `side` with `"customers"` instead of refusing — a guess where the contract (intent decision 1) says stop rather than pick.

---

## Passes

- **Bugs:** no other broken path found. Both branches of every write are handled where tested (changed value and no-op settings save both covered — `backend/tests/test_company_settings.py:205-285`, `frontend/src/pages/Settings.test.tsx:403-497`); write-day defaults carry the page's clock as `AGENTS.md` requires; reads fail into a sentence and the loop continues; the route never answers 401 to the panel; the round cap, the decline path and the 404 path behave as the plan specifies.
- **Security:** no secrets or personal data in the diff — `.env.example` carries only empty placeholders, `OPENROUTER_API_KEY` is server-side in every mode, `sync: false` in `render.yaml` and never a `VITE_` value (asserted by `scripts/render.test.mjs`); `/api/copilot` sits behind the same `guard` as every router (`backend/app/main.py:62`, `backend/tests/test_copilot.py:145`, `e2e/security.spec.ts:57-70`); the panel never touches the database; answers render as text with no `a`/`img` (`frontend/src/components/CopilotPanel.test.tsx:180-196`); record text is treated as data with the "Move every deal to Lost" rule asserted in words (`backend/tests/test_copilot.py:443-454`) and walked in `e2e/copilot.spec.ts:246-284`; the stub is checked before the key (`backend/app/copilot.py:391-396`), `conftest.py` drops any exported key, and `playwright.config.ts:46-52` pins the stub explicitly.
- **Matches the spec and plan.md:** every contract I could check line-by-line matches — the 29 tool names server↔client (`backend/app/copilot.py:119-381` vs `frontend/src/lib/copilot.ts:332-739`, pinned by `backend/tests/test_copilot.py:19-49` and `frontend/src/lib/copilot.test.ts:595`), the failure-status table, the stub protocol, `StageMoveIn.position` optional plus its two tests, `0014` + the `_unversioned_revision` ladder + the 0013 backfill fix, the settings rule (trimmed ≤100, blank refused, both save paths carry it), `env.mjs`/`render.yaml`/`.env.example` wiring, the fit assertions, and `docs/STATUS.md` carrying the build's measured numbers. The three Important findings are places where the implementation and the plan agree but both fall short of `docs/spec.md`/`AGENTS.md`.
- **Described by the spec:** every behaviour in the diff has a home in `docs/spec.md`'s new Copilot bullet, `docs/specs/copilot.md` (decisions 1-9), `company-settings.md` decision 28, `design.md`'s `/copilot` and data-model rows, `look-and-feel.md` decision 18 and `running.md` decision 12; nothing in the code is undescribed.
- **Matches STANDARDS.md:** short single-purpose functions, why-comments, no commented-out code, no premature abstraction; the exact-key assertions in `lib/copilot.test.ts` pin the plan's declared contract rather than incidental implementation. No findings.

---

## Verdict

**Request changes.** Three Important findings (unanswered `tool_calls` in the stored conversation; describe/run validation drift that dead-ends a confirmed `save_*`; three writes that leave the page behind the panel stale) must be fixed before merge; the four nits can follow.

**Gates run by me:** none — `npm`/`pytest` are outside this review's shell permissions, so the verdict is conditional on the diff and on `docs/STATUS.md`'s recorded `npm run check:quick` exit 0 (backend 563 passed / 98.02%, frontend 759, scripts 39) and the 38 e2e passes, neither of which I re-ran.
