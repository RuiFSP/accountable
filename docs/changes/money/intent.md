# Intent: money

## Problem

Invoices and bills each added their own block to the dashboard's Money section, on their own. What customers owe — two figures, the aging bars, the payments line — and what we owe suppliers — three figures, the due timeline, the spending chart — were designed apart and stacked one under the other: the customers' figures stop short of half the page while the suppliers' figures run its full width, the four panels align with neither, and the Money heading is smaller than the labels under it. The section reads as two half-sections pasted together rather than one look at the business's money.

## Proposed outcome

One Money section designed as a whole. Below the sales charts, one white rounded panel holds both sides under one Money heading with a serif italic line naming them. What customers owe sits on the left and what we owe suppliers on the right, side by side, each half with its own title, its figures and its two visuals. The halves' rows line up across the section — the figures, then the first visual, then the second — so the section reads as one composition. The figures are JetBrains Mono on the panel itself; the aging bars, the payments line, the due timeline and the spending chart sit in quiet cards in the page's own color inside the panel. Everything is drawn in the brand's style: rounded surfaces with no outline, no gradients and no one-edge borders, the charts in the brand's chart colors, and both themes following the same tokens.

Nothing about the figures or their rules changes: the same numbers, labels, buckets and copy, only the section around them.

## Constraints

- Both halves stay side by side at the 1024px laptop, with no sideways scrolling (`docs/specs/look-and-feel.md` decision 18). The figures shrink before the layout gives way.
- The figure names stay as the spec has them — "Owed by customers", "Overdue", "Bills to pay", "Due in the next 30 days" — because they match the Bills tab and the tests that check them.
- One surface language: the section is a white panel in light mode and a black one in dark mode, the cards inside it take the page's own color, and every color comes from the existing tokens. No new colors, no borders on one edge, no gradients.
- Dark mode keeps WCAG AA contrast (`docs/specs/look-and-feel.md` decision 7).
- The section keeps its place below the sales charts and above recent activity.
- Every unit test runs in under a second on this computer.
- No new dependencies.

## Not in this change

- Any change to the figures, the buckets, the timeline's window or the spending chart's counting.
- The Money section's tabs (Quotes, Invoices, Bills) or any money page.
- A phone layout.
- Reports beyond what the section already shows.

## Success criteria

1. `npm run check` passes.
2. The dashboard's Money section is one section under one heading, with what customers owe and what we owe suppliers side by side, and at 1024px wide both halves still sit side by side with every figure inside its card.
3. Every figure, bucket, label and copy line is unchanged from today and still matches the invoices, payments and bills behind it.
4. The section reads as one composition in both themes: one panel, the two halves' rows lined up across it, in the brand's fonts, colors and surfaces.
5. On the sample data the section is full on the first visit, as before.
