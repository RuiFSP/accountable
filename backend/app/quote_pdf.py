"""The quote as the customer's document: its rows, and the PDF drawn from them.

quote_document builds the document as plain rows — the company, the
customer, the number and the dates, the lines and the totals — and
render_pdf hands those rows to document_pdf, the one renderer both
documents draw through, on the Settings' design, accent and logo. The
seam keeps the proof of what appears on the PDF in one place.
"""

from __future__ import annotations

from typing import NamedTuple

from sqlalchemy import select

from app import db, document_pdf, documents, tax
from app.document_pdf import date_label, money, percent
from app.records import read_or_404

BOTTOM_MARGIN = document_pdf.MARGIN
"""The foot of the page the renderer keeps clear of text, in millimetres."""

COLUMNS = (
    {"heading": "Product", "width": 44, "align": "LEFT", "font": "Sans"},
    {"heading": "Description", "width": 54, "align": "LEFT", "font": "Sans"},
    {"heading": "Qty", "width": 18, "align": "RIGHT", "font": "Mono"},
    {"heading": "Unit price", "width": 32, "align": "RIGHT", "font": "Mono"},
    {"heading": "Amount", "width": 32, "align": "RIGHT", "font": "Mono"},
)


class Priced(NamedTuple):
    """A line as the sums see it: only the quantity and the price."""

    quantity: int
    unit_price_cents: int


def effective_tax(quote: dict, settings: dict) -> tuple[str | None, int]:
    """The tax a document shows: a draft follows the settings as they are now,
    and a quote that was sent kept the tax it was sent with."""
    if quote["status"] == "draft":
        return settings["tax_label"], settings["tax_rate_thousandths"]
    return quote["tax_label"], quote["tax_rate_thousandths"]


def quote_document(connection, quote: dict, lines: list[dict]) -> dict:
    """The quote as plain rows, read live around its saved values.

    The company comes from Settings and the customer from the deal; only the
    lines and the tax are the quote's own. Every amount is worked out here
    from the lines, never taken from anywhere else. The paper — the design,
    accent and logo — is the Settings' as they are now.
    """
    settings = documents.current_settings(connection)
    deal = read_or_404(connection, db.deals, quote["deal_id"], "Deal")
    label, rate = effective_tax(quote, settings)
    sums = tax.totals(
        [Priced(line["quantity"], line["unit_price_cents"]) for line in lines], rate
    )
    return {
        "company": {
            "name": settings["name"],
            "address": settings["address"],
            "email": settings["email"],
            "phone": settings["phone"],
        },
        "customer": {
            "organization": _name_of(
                connection, db.organizations, deal["organization_id"]
            ),
            "contact": _name_of(connection, db.contacts, deal["contact_id"]),
        },
        "number": quote["number"],
        "created_at": quote["created_at"],
        "valid_until": quote["valid_until"],
        "tax_label": label,
        "tax_rate_thousandths": rate,
        "design": settings["invoice_design"],
        "accent_color": settings["accent_color"],
        "logo": settings["logo_data"],
        "lines": [
            {
                **dict(line),
                "amount_cents": tax.line_amount(
                    line["quantity"], line["unit_price_cents"]
                ),
            }
            for line in lines
        ],
        "subtotal_cents": sums.subtotal_cents,
        "tax_cents": sums.tax_cents,
        "total_cents": sums.total_cents,
    }


def _name_of(connection, table, row_id: int | None) -> str | None:
    """The record's name, or nothing when there is no record to name."""
    if row_id is None:
        return None
    row = connection.execute(select(table.c.name).where(table.c.id == row_id)).first()
    return row[0] if row is not None else None


def render_pdf(document: dict) -> bytes:
    """The quote's document, drawn on the Settings' paper."""
    return document_pdf.render(_sheet(document))


def _sheet(document: dict) -> dict:
    """The quote's rows as the renderer reads them: its own words and table."""
    customer = document["customer"]
    return {
        "design": document["design"],
        "accent_color": document["accent_color"],
        "logo": document["logo"],
        "pdf_title": document["number"],
        "title": "Quote",
        "company": document["company"],
        "parties": {
            "label": "To",
            "rows": [
                row for row in (customer["organization"], customer["contact"]) if row
            ]
            or [""],
        },
        "meta": [
            ("Quote number", document["number"]),
            ("Created", date_label(document["created_at"])),
            ("Valid until", date_label(document["valid_until"])),
        ],
        "columns": COLUMNS,
        "rows": [
            [
                line["product_name"],
                line["description"] or "",
                str(line["quantity"]),
                money(line["unit_price_cents"]),
                money(line["amount_cents"]),
            ]
            for line in document["lines"]
        ],
        "totals": [
            ("Subtotal", money(document["subtotal_cents"])),
            (
                f"{document['tax_label'] or 'Tax'} "
                f"({percent(document['tax_rate_thousandths'] or 0)})",
                money(document["tax_cents"]),
            ),
        ],
        "total": ("Total", money(document["total_cents"])),
        "mark": None,
    }
