# Plan: ui-check fixes

Frontend except one line of the PDF renderer. Each fix follows the spec that
already states the rule; the only spec edit is a design decision pinning the
stage colours, which the spec left to the brand's ordering.

1. **Invoice attribution** — render `RecordAttribution` on the invoice page in a
   `detail-grid` panel, the way the quote page does. It shows the two lines when
   the API sends them and nothing when it does not. Test both paths in
   `Invoice.test.tsx`.
2. **Quote sheet** — give `.quote-document` the sheet model `.invoice-sheet`
   already has: a `.sheet-frame` container, `min-height: 129.4cqw` (the letter
   ratio), type sized in `em` off a `1.55cqw` base so the document scales with
   its column, and no `overflow: hidden`, so a long quote grows the sheet. The
   quote page wraps it in the same 720px document column the invoice page uses.
   `QuoteDocument.test.tsx` gains the same shape assertions `InvoicePreview.test.tsx`
   makes for the invoice sheet.
3. **Nameless sign-in row** — the email is only pushed right when a name precedes
   it, so a nameless teammate's row reads avatar then email. The markup does not
   change, so `SignIn.test.tsx` stands as it is.
4. **Invoices list** — `white-space: nowrap` on the number cell, on `.badge` and
   on `.row-actions`, so nothing breaks mid-token and the columns take the width
   their content needs.
5. **The status mark** — move the stamp to the sheet's lower-left, clear of the
   headings, the lines and the totals: `.sheet-mark` in `brand.css` and `_mark`
   in `backend/app/document_pdf.py`, at the same place on the page so the PDF
   keeps looking like the preview. Verified in the browser against the sample
   invoice in light and dark.
6. **Sign-in name wrap** — a slightly wider sign-in panel and no-wrapping names
   and emails in the teammate rows.
7. **Stage colours** — `STAGE_META` and the stage badge tones give no two
   stages one color: New takes the quiet ink-muted tone of nothing yet, the
   way Draft and Void are quiet on the page color and Other is quiet among the
   bill categories, then the brand's order runs Marigold to Qualified, Coral
   to Proposal, Cerulean to Negotiation and Sea Green to Won — the tone Won's
   badge carries everywhere — with Raspberry on Lost. `look-and-feel.md` gets
   the decision that pins this, the way decision 21 pins the bill categories.
   A test pins the mapping.

Checks: `npm run check`, then the pages in the browser in both themes.

Layout wrapping (3, 4, 6) is measured by the browser, not jsdom — jsdom has no
layout engine to wrap in — so those three are verified on the running app and
left to the e2e suite to keep honest.
