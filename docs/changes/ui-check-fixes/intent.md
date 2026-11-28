# Intent: ui-check fixes

A UI check walked every page of the app in light and dark mode on a fresh copy
with the sample data and found seven things off, with nothing broken. This
change fixes them.

The findings, worst first:

1. **Invoice pages never show who added or last changed the invoice.** `sign-in.md`
   says both lines show on every record's detail page, "on a quote's and an
   invoice's page too". The quote page renders `RecordAttribution`; the invoice
   page does not, though the API already sends `created_by` and `updated_by`.
2. **The quote's preview is not the letter-sized sheet the spec fixes.**
   `look-and-feel.md` decision 20: the preview is a letter-sized paper sheet,
   scaled to fit its column, and a long document grows the sheet rather than
   clipping it. The invoice preview does this; the quote document hugs its
   content, so a short quote is a wide shallow card instead of a page.
3. **The nameless teammate's sign-in row shows an empty name slot**, with the
   email pushed to the far right of the row. The teammate has no name on purpose
   (the tests pin it); the row should still read as one row.
4. **The Invoices list wraps values mid-token**: "INV-0003" breaks at the hyphen,
   "Download PDF" and the "Part paid" badge wrap to two lines.
5. **The paid, overdue and void mark covers the lines table's headings** on the
   invoice sheet — the rotated stamp sits on the header row, the one place it
   hurts readability. The mark belongs on the sheet's quiet lower-left instead,
   in the preview and in the PDF both, so the PDF still looks like the preview.
6. **"Joel Andersson" wraps to two lines** on the sign-in screen, making his row
   taller than the others.
7. **The pipeline stage colours run in the wrong order.** The brand gives Sea
   Green, Marigold and Coral to things that sit side by side, Cerulean fourth
   and Raspberry fifth (`look-and-feel.md`). The board and the dashboard funnel
   give New Cerulean and Negotiation Sea Green instead. The cash flow chart in
   the same app already follows the order, so the two readings disagree.
