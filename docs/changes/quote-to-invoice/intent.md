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

## Decisions

- `docs/spec.md` still lists "creating an invoice from a quote" among what Accountable does not do, so this change removes it there and describes the flow in `docs/specs/quotes.md` and `docs/specs/invoices.md` (and the API and data model in `docs/specs/design.md`) in the same change — the spec is the authority and is updated with the code, not after it.
- The lines of a quote-made invoice are held to the quote's subtotal rather than the deal's value: accepting rounds the quote's subtotal to whole dollars for the deal, so on any quote with cents the ordinary "lines must add up to the deal's value" rule would refuse the quote's own lines — creation and every later save of that draft check the quote's stored subtotal, while invoices made from the deal keep the exact deal-value rule.
- One invoice per quote is refused with a 409 at the API and backed by a unique index on `invoices.quote_id`, holding even for a void invoice; deleting the draft (the only way one leaves) clears the link so the quote can make one again, mirroring how deleting a draft frees a deal for its replacement.
- The changed-rate note lives on the screen only: a draft reads the tax rate from Settings like every draft, and when it differs from the rate frozen on the sent quote the invoice page shows a short notice beside the totals naming both rates — it is not part of the document, so it never reaches the preview or the PDF.
- The sample data links by deal: every seed invoice whose deal has an accepted quote takes that quote's id (at most one of each per deal by construction), with the linked count pinned in `backend/tests/test_seed.py` so a seed change can't drift.
- The quote path reuses the one creation route — `POST /api/invoices` takes the quote's id in place of the deal and the lines, so no router imports another area's code — and the won-deal rule stands with it: only an accepted quote whose deal is still Won makes an invoice, from the page or the API.
