# UI check: quote to invoice

Run on 2026-11-29 against the app on `npm run dev` — the local copy, signed in by choosing a made-up teammate — scoped to the pages this change adds or changes: the quote page's Create invoice and Open invoice states, the quote-made invoice's link back, its changed-rate notice and its edit dialog, a deal-made invoice, and the two lists, in light and dark mode.

Two states were set before the check so both could be seen: Settings' tax rate moved to 10% (the sample quotes were sent at 8.875%) and QT-0003 accepted through the API so one accepted quote had no invoice. The sample database was reseeded afterwards.

The report below is the checker's own, as reported.

---

Sweep complete. Method note first, then the report.

**How the screenshots were verified:** partway through the sweep the image-viewer behind `read` began returning the *wrong* picture for a given path (it served one unrelated screenshot for several different files — including `sign-in.png`, which cannot be that content). That is a tooling glitch, not an app issue. It verified every PNG independently by loading it through Vite's `/@fs/` endpoint and sampling its pixels in the browser (corner colour = theme, coarse luminance grids = layout), and cross-checked the quote screenshots against fresh captures (grid-identical, cross-match false). All screenshot files named below are confirmed correct on disk.

---

## Report: `quote-to-invoice` pages, signed in, light + dark

### Broken

**None.** All nine screens loaded; 0 console errors on each (`/money/quotes/3`, `/5`, `/11`, `/money/invoices/11`, `/2`, `/9`, `/money/quotes`, `/money/invoices` — checked after each navigation); no failed app requests; no horizontal overflow anywhere (scrollWidth − clientWidth = 0 on every page); no clipped or overlapping content in the pixel grids.

- The one `favicon.ico` 404 seen mid-session came from the checker's own detour of loading a raw PNG through the dev server; the app declares `<link rel="icon" href="/favicon.svg">` and `favicon.svg` returns 200 — not a finding.
- `Create invoice` on QT-0003 is **enabled, has an onClick handler, cursor pointer** — wired, not dead. The one new control exercised was `Open invoice`, which navigates to `/money/invoices/11` as it should. The others were not clicked, because clicking would create or change a record in the sample.

### Off-brand

**None.** Checked by computed style on both themes: body/headings Instrument Sans, quote document title Instrument Serif, every amount/identifier in the documents and the `.num` money cells JetBrains Mono; light page `#F0F4F5` with white panels and Midnight `#073B4C` ink, dark page `#04232E` with black panels and Sea Mist `#CDD8DB` ink; primary buttons Sea Green `#06D6A0` with dark text, destructive Raspberry with white text in light; quote preview stays white paper with Midnight ink (41/41 text nodes `rgb(7,59,76)`) in both themes; dark-mode text passes AA everywhere measured (rate notice 6.86:1, worst document text 5.54:1); no one-edge borders, no gradients; copy neutral, no exclamation marks. No theme toggle in the top bar — only the initials menu (Settings · Light/Dark/System · Sign out), choice applies at once, survives reload, and System follows the device's `prefers-color-scheme` (verified light→light, dark→dark).

### Spec mismatch

**1. (Low) Invoice page `/money/invoices/11` (also `/2`, `/9`) — the invoice preview's ink is not Midnight.**

- **Rule broken:** `docs/specs/look-and-feel.md`, Design — "The quote and invoice previews and their PDFs are the customer's paper rather than the app: a white page with **Midnight ink in both themes**" (and decision 20: the preview is what the PDF prints).
- **What's wrong:** `.invoice-sheet { color: #223036 }` and `.sheet-lines td { color: #223036 }` (`frontend/src/styles/brand.css:2098, 2241`), identifier values `#16262C`, labels `#5C6B70`. Measured on invoice 11: only **8 of 52** text nodes are Midnight `#073B4C`; the other 34 are those slates. The quote preview held to the same rule is 100% Midnight, and the PDF renderer's own document ink is Midnight (`INK = (7, 59, 76)  # Midnight, the default accent and the document's ink`, `backend/app/document_pdf.py:31`), so preview and PDF disagree in colour too. Looks like pre-existing invoice-sheet styling rather than something this change introduced; contrast passes either way (worst 13.6:1 body, 5.54:1 labels).
- **Screenshots:** `.playwright-mcp/invoice-11-light.png`, `.playwright-mcp/invoice-11-dark.png`

### Required checks — all met

- **QT-0003** (`/money/quotes/3`): actions row is exactly **Create invoice** (Sea Green primary, first) → **Copy** → **Download PDF**; accepted badge; totals `$8,600.00` + `Sales tax (8.875%) $763.25` = `$9,363.25` (math correct); detail panel Deal / Organization / Added by / Last changed by as emails (`sign-in.md`: "Both show on the record's detail page as the user's email").
- **QT-0005**: **Open invoice** primary, Copy, Download PDF, **no Create invoice** (text search confirms); clicking it lands on `/money/invoices/11`; totals `$24,500.00` + `$2,174.38` = `$26,674.38` (8.875% frozen at send, halves up).
- **QT-0011** (draft): **neither** invoice action — Edit + Send only; tax follows Settings at 10% (deliberate); totals `$4,949.50` + `$494.95` = `$5,444.45`.
- **Invoice 11**: `QT-0005` link sits beside the deal link (`Acme Manufacturing · Acme line upgrade · QT-0005`); notice **above and outside** the document (notice bottom 436.75px, sheet top 454.75px) reading *"Tax on this draft comes from Settings at 10%, but the quote it was made from was sent at 8.875%"* — both rates named, screen-only, absent from the sheet; Edit dialog's allocation row reads **Quote subtotal $24,500.00 · Subtotal $24,500.00 · Still to allocate $0.00** with the quote's four lines already in it (`Implementation package 4 × $2,500.00`, `Annual support plan 4 × $2,400.00`, `Data migration 2 × $1,800.00`, `Custom report 2 × $650.00` — identical to QT-0005's lines, satisfying `invoices.md` decision 2). Same in dark: dialog black panel, Sea Mist ink, Sea Green Save.
- **Invoice 2**: no quote link, no rate notice.
- **Invoice 9** (issued from quote): `QT-0001` link present, **no** notice (draft-only), frozen 8.875% totals intact.
- **Quotes list**: five totals across the top (Draft `$11,494.45` correctly follows today's 10% settings, Accepted `$72,293.01` sums the frozen rates); badge tones per `look-and-feel.md` decision 19 — Draft quiet on page colour, Sent Cerulean tint, Expired/Declined Raspberry tint, Accepted Sea Green tint, all named in text.
- **Invoices list**: 12 rows, no Add (decision 1), drafts show no number and no balance, Paid/Overdue/Part paid/Draft tones per decision 19, money cells JetBrains Mono.

### Per-page status

| Page | Status | Screenshots |
|---|---|---|
| Sign-in | Clean — four teammates with initials + emails, click-through works, no password | `.playwright-mcp/sign-in.png` |
| Quote QT-0003 (accepted, unbilled) | Clean — Create invoice primary, then Copy, then Download PDF | `.playwright-mcp/quote-3-light.png`, `.playwright-mcp/quote-3-dark.png` |
| Quote QT-0005 (accepted, billed) | Clean — Open invoice only, opens invoice 11 | `.playwright-mcp/quote-5-light.png`, `.playwright-mcp/quote-5-dark.png` |
| Quote QT-0011 (draft) | Clean — Edit + Send only | `.playwright-mcp/quote-11-light.png`, `.playwright-mcp/quote-11-dark.png` |
| Invoice 11 (+ Edit dialog) | Requirements met; one low Spec mismatch (sheet ink, above) | `.playwright-mcp/invoice-11-light.png`, `.playwright-mcp/invoice-11-dark.png`, `.playwright-mcp/invoice-11-edit-dialog-light.png`, `.playwright-mcp/invoice-11-edit-dialog-dark.png` |
| Invoice 2 (draft on deal) | Clean — no quote link, no notice | `.playwright-mcp/invoice-2-light.png`, `.playwright-mcp/invoice-2-dark.png` |
| Invoice 9 (issued from quote) | Clean — quote link, no notice | `.playwright-mcp/invoice-9-light.png`, `.playwright-mcp/invoice-9-dark.png` |
| Quotes list | Clean | `.playwright-mcp/quotes-list-light.png`, `.playwright-mcp/quotes-list-dark.png` |
| Invoices list | Clean | `.playwright-mcp/invoices-list-light.png`, `.playwright-mcp/invoices-list-dark.png` |

Left the app signed in as alex@brightloop.example on `/money/quotes` in light mode (spec default). Three extra verification artifacts remain in the git-ignored folder: `.playwright-mcp/verify-invoice11-dark.png`, `.playwright-mcp/cmp-q5.png`, `.playwright-mcp/cmp-q11.png`.

---

## Outcome

Nothing to fix from this change: no Broken and no Off-brand findings, and every behaviour the change adds was seen working in both themes.

The one spec mismatch is **pre-existing**, not caused here — `.invoice-sheet`'s `#223036` ink was already in `44aab0b` (the commit before the build), this change added no colour to the stylesheet beyond the notice's own tint, and the invoice sheet's colouring belongs to the invoices change. It is left for the person to take or decline at merge, with the rule it breaks quoted above.
