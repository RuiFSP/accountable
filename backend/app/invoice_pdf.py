"""The invoice's PDF, drawn when it is downloaded.

The drawing lives in document_pdf, the one renderer both documents use.
This module is the invoice's side of it: the rows it brings — the frozen
Bill to block, the number and dates, its lines and its marks — shaped the
way the renderer draws them. Every string typed onto an invoice is drawn
as text, so markup never reaches the document, and a paid, overdue or
void invoice carries its mark of the moment.
"""

from __future__ import annotations

from app import document_pdf

MARKS = {"paid": "PAID", "overdue": "OVERDUE", "void": "VOID"}

COLUMNS = (
    {"heading": "DESCRIPTION", "width": 98, "align": "LEFT", "font": "Sans"},
    {"heading": "QTY", "width": 18, "align": "RIGHT", "font": "Mono"},
    {"heading": "UNIT PRICE", "width": 32, "align": "RIGHT", "font": "Mono"},
    {"heading": "AMOUNT", "width": 32, "align": "RIGHT", "font": "Mono"},
)


def build(invoice: dict, settings: dict) -> bytes:
    """The invoice's document, as it reads at this moment."""
    return document_pdf.render(_sheet(invoice, settings))


def _sheet(invoice: dict, settings: dict) -> dict:
    """The invoice's rows as the renderer reads them, on the Settings' paper."""
    return {
        "design": settings["invoice_design"],
        "accent_color": settings["accent_color"],
        "logo": settings.get("logo_data"),
        "pdf_title": invoice["number"] or "Invoice",
        "title": "INVOICE",
        "company": {
            key: settings[key] for key in ("name", "address", "email", "phone")
        },
        "parties": {
            "label": "BILL TO",
            "rows": [
                invoice["bill_to_name"] or "",
                *(
                    line
                    for line in (invoice["bill_to_address"] or "").splitlines()
                    if line.strip()
                ),
                *(
                    part
                    for part in (
                        invoice["bill_to_contact_name"],
                        invoice["bill_to_contact_email"],
                    )
                    if part
                ),
            ],
        },
        "meta": [
            ("INVOICE NUMBER", invoice["number"] or "—"),
            ("ISSUE DATE", document_pdf.date_label(invoice["issue_date"])),
            ("DUE DATE", document_pdf.date_label(invoice["due_date"])),
        ],
        "columns": COLUMNS,
        "rows": [
            [
                line["description"],
                str(line["quantity"]),
                document_pdf.money(line["unit_price_cents"]),
                document_pdf.money(line["quantity"] * line["unit_price_cents"]),
            ]
            for line in invoice["lines"]
        ],
        "totals": [
            ("Subtotal", document_pdf.money(invoice["subtotal_cents"])),
            (
                f"{invoice['tax_label'] or 'Tax'} "
                f"({document_pdf.percent(invoice['tax_rate_thousandths'] or 0)})",
                document_pdf.money(invoice["tax_cents"]),
            ),
        ],
        "total": ("Total", document_pdf.money(invoice["total_cents"])),
        "mark": MARKS.get(invoice["status"]),
    }
