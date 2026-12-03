# Copilot ui-check (2026-12-03)

A read-through of the pages this change adds or changes, in the browser, signed
in as a made-up teammate, judged against the `brand` skill and the spec area
files (`copilot.md`, `company-settings.md`, `look-and-feel.md`, `sign-in.md`,
`dashboard.md`, `running.md`). The app was already running with `npm run dev`
(5173, `/api` on 8000) and served the current code — `POST /api/copilot`
answered 401, not 404. Every number below was measured from the live DOM with
the browser's own `getBoundingClientRect`, not read off a picture.

## Findings

### Broken

1. **The top-bar search results wrap word by word at desktop widths** — every
   page, shown on the Dashboard. At a 1280px viewport the results panel was
   **72.52px wide** (the box's own width): "Northwind e-commerce add-on" broke
   across five lines, "Northwind Traders" across two. Screenshot:
   `.playwright-mcp/search-results-1280.png`. The rule it breaks is the one
   the stylesheet states for itself — `.search-results`'s own comment: *"give
   the panel a width of its own so a result line does not break word by word"*
   — and look-and-feel decision 18: *"the top bar keeps room for the search
   box…"*. The `min-width: 240px` that prevents it lived only inside the
   `≤1180px` block, and this change's control took a further 42px from the box
   (114.5 → 72.5px), so above 1180px the panel had no width of its own.
   **Fixed:** `min-width: 240px` moved to the base rule, so the panel is 240px
   at every width — re-measured 240px at 1280 and confirmed in the pixels of
   `.playwright-mcp/fixed-search-1280.png` (white panel from x≈890 to x≈1130,
   where the old panel ended at x≈1036).

### Off-brand

None. The panel follows the brand in both modes — Sea Green Send button with
Midnight ink, Raspberry on the error line (the "Raspberry error line"
`look-and-feel.md` names for Settings-style errors), JetBrains Mono on tool
names, Instrument Sans heading, the tint-sea-green user bubble, black panels
and Sea Mist ink in dark (pixel-probed: panels `(0,0,0)`, KPI ink
`(205,216,219)` against Midnight `(7,59,76)` in light) — and the Settings
field, its hint and the neutral, exclamation-free copy are all in tone.

### Spec mismatch

1. **The bar overflows above 1180px, and the page scrolls sideways** — every
   page, shown on the Dashboard. Measured: at **1181px** the search box was
   22px, the document scrolled **10px** sideways and the top bar's content
   spilled **26px** past its panel; at 1200px it still spilled 7px; at 1280px
   the search input was **72.52px** (≈114.5px before this change). Rule broken:
   `look-and-feel.md` decision 18 — *"the top bar keeps room for the search
   box, the Copilot button and New deal by **tightening its gaps and link
   padding — a little at every width**, and harder below 1180px … so the page
   never scrolls sideways"*; above 1180px the bar tightened nowhere while the
   new control cost it 42px. Screenshots: `.playwright-mcp/dashboard.png`
   (the 72px box at 1280) and the measured table below. **Fixed** with the
   decision's own mechanism — base (every width) top-bar gap 22 → 16px, link
   padding 7×12 → 7×8px, actions gap 10 → 8px; the `≤1180px` step untouched:

   | viewport | search before | search after | sideways after | top-bar overflow after |
   |---|---|---|---|---|
   | 1024 | 104.95 | 104.95 | 0 | 0 |
   | 1181 | 22 (+10px scroll) | 59.52 | **0** | **0** |
   | 1200 | 22 (+7px spill) | 78.52 | **0** | **0** |
   | 1280 | 72.52 | **158.52** | 0 | 0 |
   | 1440 | 104.52 | 190.52 | 0 | 0 |

   The search box now clears 100px at 1024 (the floor `products.spec` asserts)
   and at every common desktop width; the 1181–1230px band keeps the bar
   intact with no overflow, better than the 15–40px it had before this change.

Nothing else was off-spec: the sign-in screen's four teammates with initials
and emails, the menu under the initials (Settings, Light/Dark/System, Sign
out) applying at once with no dark-mode switch in the top bar, the model field
prefilling `openrouter/free` with its hint, the keyless sentence on the
`form-error` alert, and the panel's overlay leaving the URL alone all match
their spec sections.

## Gate, after the fixes

`npm run check:quick` **exit 0** — backend **563 passed, 98.02% coverage**,
frontend **759 passed across 75 files**, scripts **39 passed**, Prettier,
ESLint (0 errors), ruff, `ty`, `tsc` and gitleaks clean. An independent Chrome
walk of the fixed build (sign-in → search → panel → theme → panel) reported
**zero console errors**; the only console error in the whole walk was the
expected `400 (Bad Request)` from the keyless turn, the refusal the e2e's
`expectedRefusals` already treats as expected.

## Method note

After the first panel open, this session's image-**read** tool began serving
wrong pictures for some paths (a dark-theme file displayed as light, a panel
path displaying an unrelated page) while the DOM stayed live and correct.
Every claim above is therefore backed by something that cannot lie about
pixels: PNG dimensions read from the file bytes, PIL brightness/colour probes
on the saved files, and live `getBoundingClientRect` measurements — plus
screenshots taken through a second, independent Chrome
(`/tmp/opencode/post-fix-shots.mjs`) for the post-fix states. The pre-fix
findings were all measured before the read tool degraded.

## Pages

- **Sign-in** — clean: four teammates, initials and emails, no top bar, no
  Copilot control. `.playwright-mcp/sign-in.png`
- **Dashboard, light, 1280** — clean apart from findings 1 and 2 above (both
  fixed). `.playwright-mcp/dashboard.png`
- **Dashboard, 1024** — clean: search 104.95px, Copilot control present, no
  sideways scroll. `.playwright-mcp/fixed-bar-1024.png`
- **Dashboard, dark** — clean: black panels, Sea Mist ink, Sea Green accents
  (pixel-probed). `.playwright-mcp/fixed-dashboard-dark.png`
- **Top-bar search results** — Broken (fixed): 72.52px word-wrap before,
  240px after. `.playwright-mcp/search-results-1280.png`,
  `.playwright-mcp/fixed-search-1280.png`
- **Products** (top bar in context on a table page) — clean.
  `.playwright-mcp/paint-test.png`
- **Settings** — clean: the Copilot model field prefills `openrouter/free`,
  carries its hint, and saves with the company details; the last-change line
  and the Documents section unchanged. `.playwright-mcp/settings.png`,
  `.playwright-mcp/settings-copilot-model.png`
- **Copilot panel, light** — clean: dialog over the dimmed page, empty state,
  composer, Send disabled while empty. `.playwright-mcp/copilot-panel-light.png`
- **Copilot panel, keyless question** — clean: the user's bubble and the plain
  sentence on the Raspberry alert line, no stack trace.
  `.playwright-mcp/copilot-no-key.png`
- **Copilot panel, dark** — clean: black surface, Sea Mist heading, dark tint
  bubble, Sea Green Send. `.playwright-mcp/copilot-dark.png`,
  `.playwright-mcp/fixed-panel-dark.png`

Screenshots live in `.playwright-mcp/` (git-ignored).
