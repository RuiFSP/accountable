# UI check — the books (2026-11-29)

The `ui-check` subagent's report on the pages the `books` change adds or changes, checked in the running copy at http://localhost:5173, signed in as Alex Rivera, on a fresh sample. Nothing was edited by the checker; its screenshots are in `.playwright-mcp/`.

Scope given to it: `/accounting` and its four report pages, the unknown sub-path `/accounting/nowhere`, and the top bar — which this change changed for every page — at 1440x900 and 1024x768 in both themes, judged against `docs/specs/accounting.md`, `docs/specs/look-and-feel.md` (decision 11's copy, decision 18's fit, decision 7's contrast), `docs/spec.md` and the brand skill.

## Broken

**None found.**

- Console across the whole session: 0 errors, 0 warnings (only the React DevTools info line). No failed API requests (`/api/deals`, `/api/organizations`, `/api/contacts` all 200).
- `/accounting` → redirects to `/accounting/profit-and-loss`. `/accounting/nowhere` → redirects to `/accounting/profit-and-loss` (verified: final URL after navigation was `.../accounting/profit-and-loss`).
- Sign-in screen lists the four made-up teammates with initials and emails (AR / PN / JA / S), and clicking one signs in. Sign out returns to the screen; signing in again works.
- The initials menu has Settings, the theme group Light / Dark / System (with the current one `pressed`), and Sign out. Choosing Dark applies immediately (`data-theme="dark"`, page `rgb(4,35,46)`), survives a full reload, and System follows the device: with `prefers-color-scheme: dark` emulated the page went dark, with light it went light, live. No theme toggle exists in the top bar (look-and-feel decision 11) — correct.

## Off-brand

**None found.** Measured on `/accounting`:

- Light: body ink `#073B4C` (Midnight) on `#F0F4F5`, white panel, headings Instrument Sans, the section subtitle Instrument Serif (the brand's accent font), active tab pill a Sea Green tint `rgb(224,250,243)` — the shared `--tint-sea-green`, not a new colour.
- Dark: page `#04232E`, black panels, ink `#CDD8DB` (Sea Mist), subtitle `rgb(147,170,179)` ≈ 6.7:1 on the page (clears decision 7's 4.5:1), active tab Sea Green tint over black.
- The four placeholders introduce no colour of their own at all — they render through the shared `.panel`, `.tabs`, `.page-title` classes; no hex, no gradient, no one-edge border. Money on the dashboard stays JetBrains Mono.

## Spec mismatch

**None.** Decision 11's copy is reproduced verbatim on all four pages (verified against `docs/specs/accounting.md`), each as an `h2` plus one plain line:

- Profit and loss — "the revenue and the expenses over a period, and the profit between them"
- Balance sheet — "what the business owns and what it owes on a chosen day — cash and what customers owe against what is owed to suppliers and tax, with the owner's equity and the profit made so far"
- Journal — "every entry in date order, its debits and credits, and the record it came from"
- Aged balances — "what customers owe the business and what the business owes its suppliers, each by how late"

Each is prefixed "Coming soon: " — still "plain business English" per decision 11, so it isn't called a break; noted only so the wording is a deliberate choice.

Decision 18 measured at 1024x768 (light and dark, `/accounting/profit-and-loss` and `/`):

| Measure | Value |
| --- | --- |
| `document.scrollWidth` vs `clientWidth` | 1024 / 1024 — **no sideways scroll** (also checked `/organizations`, `/deals`, `/contacts`, `/money`, `/pipeline`: none) |
| Top bar nav (8 links) | ends at x=733.1 |
| **Search box width** | **108.7 px** (x 739.1 → 847.8) |
| Initials + New deal | x 853.8 → 986, no overlap |
| Link padding at ≤1180px | `7px 3px`, nav gap `0` → labels 6 px apart |

At 1440x900 the top bar (capped at 1280 px wide) gives the search box 146.4 px, nav gap 4 px, link padding `7px 12px`. Eight links, Accounting last after Money, all present on the accounting pages and on `/`; the Accounting link carries `aria-current="page"` there.

## Observations (no rule broken — judge for yourself)

1. **Search results are cramped at 1024.** The results dropdown inherits the input's 108.7 px width, so "Northwind e-commerce add-on" wraps onto four lines and the list runs tall (screenshot `books-accounting-search-1024-light.png`). Decision 18's wording — "the top bar keeps room for the search box and New deal" — is literally met: the box is visible, usable, returns grouped results and Enter opens the first match. No spec line fixes the dropdown's width, so it isn't called a mismatch, but the squeezing does reach past the box itself.
2. **Nav labels are tight at 1024** — 6 px between adjacent words (`Dashboard Organizations Contacts…`). Decision 18 explicitly sanctions "tighter below 1180px", so it is within spec; just at the edge of comfortable.
3. **The fourth teammate row shows only an email** (`sam@brightloop.example`) with no display name, where the other three show name + email. `sign-in.md` only requires the made-up teammates to be listed, so no rule breaks; unrelated to this change.

## Per-page status

| Page / check | Status | Screenshot |
| --- | --- | --- |
| Sign-in screen (light) | Clean | `.playwright-mcp/books-sign-in-light.png` |
| `/accounting` → profit-and-loss, light 1440 | Clean | `.playwright-mcp/books-accounting-profit-and-loss-light.png` |
| `/accounting/profit-and-loss`, dark 1440 | Clean | `.playwright-mcp/books-accounting-profit-and-loss-dark.png` |
| `/accounting/profit-and-loss`, light 1024 | Clean (search box 108.7 px, no h-scroll) | `.playwright-mcp/books-accounting-profit-and-loss-light-1024.png` |
| `/accounting/profit-and-loss`, dark 1024 | Clean | `.playwright-mcp/books-accounting-profit-and-loss-dark-1024.png` |
| `/accounting/balance-sheet`, light | Clean | `.playwright-mcp/books-accounting-balance-sheet-light.png` |
| `/accounting/balance-sheet`, dark | Clean | `.playwright-mcp/books-accounting-balance-sheet-dark.png` |
| `/accounting/journal`, light | Clean | `.playwright-mcp/books-accounting-journal-light.png` |
| `/accounting/aged-balances`, light | Clean | `.playwright-mcp/books-accounting-aged-balances-light.png` |
| `/accounting/nowhere` | Clean — redirects to profit-and-loss | (no shot; URL verified) |
| Top bar, `/`, light 1440 | Clean | `.playwright-mcp/books-dashboard-light-1440.png` |
| Top bar, `/`, dark 1440 | Clean | `.playwright-mcp/books-dashboard-dark-1440.png` |
| Top bar, `/`, light 1024 | Clean — no h-scroll, search 108.8 px | `.playwright-mcp/books-dashboard-light-1024.png` |
| User menu, light / dark | Clean — Settings, Light/Dark/System, Sign out | `.playwright-mcp/books-user-menu-light.png`, `.playwright-mcp/books-user-menu-dark.png` |
| Search dropdown at 1024 | Works; narrow (observation 1) | `.playwright-mcp/books-accounting-search-1024-light.png` |

Two files in that directory (`books-accounting-light.png`, `books-topbar-1024.png`) were not created by it — the Phase 5 walk's own.

## After the report

The report found nothing broken, off-brand or out of spec, so nothing in its three finding lists needed a fix. Of its three observations, only the first is this change's to answer: the search results panel takes its width from the input, and this change narrowed the input at 1024 from about 123 px to 109 px, so the panel went with it. Observation 2 is decision 18's sanctioned tightening and cannot be loosened without pushing the search back under the 100 px `products.spec` asks for; observation 3 is the sign-in screen, untouched here.

`.search-results` now takes a `min-width: 240px` of its own below 1180px — an overlay, so nothing in the bar's layout moves. Re-measured at 1024x768 on the running copy: panel 240 px (x 739 → 979, inside the viewport), `document.scrollWidth` still 1024, the input still 108.7 px, and "Northwind e-commerce add-on" down from four wrapped lines to two (`.playwright-mcp/books-search-results-1024.png`). At 1440 the media query does not apply, so the panel still matches the input at 147 px — no change where nothing was squeezed.

**Check after the fix:** `npm run check:quick` exits 0 — 1072 unit tests (473 backend, 565 frontend, 34 script), backend coverage 98.22%, frontend 92.8% statements / 88.04% branches / 92.83% functions / 92.8% lines, gitleaks clean, Prettier/ESLint (the one pre-existing `DataTable.tsx` warning)/ruff/`ty` clean.
