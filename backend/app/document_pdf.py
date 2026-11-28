"""One renderer for the documents the business sends: the invoice's and the quote's.

Both are drawn from the same rows on the same paper: the design chosen in
Settings, the business's accent color and logo, the brand's fonts, the
lines table and the three totals. Each document brings its own words — its
title, who it is for, its dates, its table's columns — and this draws them
the same way. Every string is drawn as text with fpdf2's markup turned
off, so nothing typed is ever interpreted.
"""

from __future__ import annotations

from datetime import date
from io import BytesIO
from pathlib import Path
from typing import cast

from fpdf import FPDF
from fpdf.fonts import FontFace
from PIL import Image, UnidentifiedImageError

from app import documents

FONTS_DIR = Path(__file__).resolve().parent / "fonts"

PAGE_WIDTH = 215.9  # US Letter, portrait, in millimetres
PAGE_HEIGHT = 279.4
MARGIN = 18
CONTENT_WIDTH = PAGE_WIDTH - 2 * MARGIN

INK = (7, 59, 76)  # Midnight, the default accent and the document's ink
MUTED = (90, 100, 105)
MARK_GRAY = (212, 216, 218)


def render(sheet: dict) -> bytes:
    """The sheet's rows drawn as a PDF, on its design, accent and logo."""
    pdf = FPDF(format="letter", unit="mm")
    pdf.set_margins(MARGIN, MARGIN, MARGIN)
    pdf.set_auto_page_break(True, margin=MARGIN)
    _fonts(pdf)
    accent = _accent_rgb(sheet["accent_color"])
    pdf.set_title(sheet["pdf_title"])
    pdf.add_page()
    if sheet["mark"] is not None:
        _mark(pdf, sheet["mark"])
    draw = {"classic": _classic, "modern": _modern, "compact": _compact}
    draw[_design(sheet)](pdf, sheet, accent)
    return bytes(pdf.output())


def _fonts(pdf: FPDF) -> None:
    pdf.add_font("Sans", "", FONTS_DIR / "InstrumentSans-Regular.ttf")
    pdf.add_font("Sans", "B", FONTS_DIR / "InstrumentSans-Bold.ttf")
    pdf.add_font("Mono", "", FONTS_DIR / "JetBrainsMono-Regular.ttf")
    pdf.add_font("Mono", "B", FONTS_DIR / "JetBrainsMono-Bold.ttf")


def _design(sheet: dict) -> str:
    design = sheet["design"]
    return (
        design
        if design in documents.INVOICE_DESIGNS
        else documents.DEFAULT_INVOICE_DESIGN
    )


def _accent_rgb(hex_color: str) -> tuple[int, int, int]:
    red, green, blue = (int(hex_color[i : i + 2], 16) for i in (1, 3, 5))
    return red, green, blue


def _mark(pdf: FPDF, text: str) -> None:
    """The PAID, OVERDUE or VOID stamp, drawn first so the words sit over it.

    It names its status in text, so no state is ever carried by color alone.
    It lands on the sheet's quiet lower-left, clear of the headings and the
    totals, where the preview draws it too.
    """
    pdf.set_font("Sans", "B", 46)
    pdf.set_text_color(*MARK_GRAY)
    center_x = PAGE_WIDTH * 0.28
    center_y = PAGE_HEIGHT * 0.827
    with pdf.rotation(angle=32, x=center_x, y=center_y):
        pdf.set_xy(0, center_y - 8)
        pdf.cell(w=2 * center_x, text=text, align="C")


def _classic(pdf: FPDF, sheet: dict, accent) -> None:
    """Centred letterhead under one accent rule: the traditional document."""
    y = _letterhead(pdf, sheet, accent)
    pdf.set_draw_color(*accent)
    pdf.set_line_width(0.9)
    pdf.line(MARGIN, y + 3, PAGE_WIDTH - MARGIN, y + 3)
    pdf.set_xy(MARGIN, y + 6)
    pdf.set_font("Sans", "B", 14)
    pdf.set_text_color(*accent)
    pdf.cell(
        w=CONTENT_WIDTH, text=sheet["title"], align="C", new_x="LMARGIN", new_y="NEXT"
    )
    y = _paired(pdf, pdf.get_y() + 5, sheet, meta_width=62)
    y = _lines_table(pdf, y + 8, sheet, head_color=accent, fill=None)
    _totals(pdf, sheet, accent, bold_labels=False)


def _modern(pdf: FPDF, sheet: dict, accent) -> None:
    """Left-aligned and open, under a heavy accent rule, with a filled table head."""
    y = _brand_row(pdf, sheet, accent)
    pdf.set_draw_color(*accent)
    pdf.set_line_width(1.4)
    pdf.line(MARGIN, y + 3, PAGE_WIDTH - MARGIN, y + 3)
    pdf.set_xy(MARGIN, y + 8)
    pdf.set_font("Sans", "B", 26)
    pdf.set_text_color(*accent)
    pdf.cell(text=sheet["title"], new_x="LMARGIN", new_y="NEXT")
    y = _paired(pdf, pdf.get_y() + 6, sheet, meta_width=70)
    y = _lines_table(pdf, y + 10, sheet, head_color=INK, fill=(232, 236, 238))
    _totals(pdf, sheet, accent, bold_labels=True)


def _compact(pdf: FPDF, sheet: dict, accent) -> None:
    """Everything on one dense sheet, for documents that run long."""
    y = _compact_header(pdf, sheet, accent)
    pdf.set_xy(MARGIN, y + 3)
    pdf.set_font("Sans", "B", 10)
    pdf.set_text_color(*accent)
    pdf.cell(text=sheet["title"], new_x="LMARGIN", new_y="NEXT")
    y = _paired(pdf, pdf.get_y() + 2.5, sheet, meta_width=55)
    _lines_table(pdf, y + 4, sheet, head_color=INK, fill=None, tight=True)
    _totals(pdf, sheet, accent, bold_labels=False, tight=True)


def _compact_header(pdf: FPDF, sheet: dict, accent) -> float:
    """The logo, the business's name and its details, under one thin rule."""
    y = MARGIN
    name_x = MARGIN
    logo_height = 0
    brand = _logo(sheet, 18, 9)
    if brand:
        logo, width, logo_height = brand
        pdf.image(logo, x=MARGIN, y=y, w=width, h=logo_height)
        name_x = MARGIN + width + 3
    pdf.set_xy(name_x, y)
    pdf.set_font("Sans", "B", 12)
    pdf.set_text_color(*accent)
    pdf.cell(text=sheet["company"]["name"], new_x="LMARGIN", new_y="NEXT")
    y = max(pdf.get_y(), MARGIN + logo_height) + 1.5
    pdf.set_xy(MARGIN, y)
    pdf.set_font("Sans", size=8)
    pdf.set_text_color(*MUTED)
    pdf.cell(
        w=CONTENT_WIDTH,
        text=" · ".join(_contact_lines(sheet["company"])),
        new_x="LMARGIN",
        new_y="NEXT",
    )
    pdf.set_draw_color(*accent)
    pdf.set_line_width(0.5)
    pdf.line(MARGIN, pdf.get_y() + 1.5, PAGE_WIDTH - MARGIN, pdf.get_y() + 1.5)
    return pdf.get_y() + 1.5


def _letterhead(pdf: FPDF, sheet: dict, accent) -> float:
    """The logo if there is one, then the business's name and its details."""
    y = _logo_above_name(pdf, sheet, accent)
    return _details(pdf, y, sheet["company"], align="C")


def _brand_row(pdf: FPDF, sheet: dict, accent) -> float:
    """The logo beside the business's name, left-aligned, details under."""
    y = MARGIN
    brand = _logo(sheet)
    name_x = MARGIN
    if brand:
        logo, width, height = brand
        pdf.image(logo, x=MARGIN, y=y, w=width, h=height)
        name_x = MARGIN + width + 5
    pdf.set_xy(name_x, y + 1)
    pdf.set_font("Sans", "B", 20)
    pdf.set_text_color(*accent)
    pdf.cell(text=sheet["company"]["name"], new_x="LMARGIN", new_y="NEXT")
    return _details(pdf, max(y + 12, pdf.get_y() + 1), sheet["company"], align="L")


def _logo_above_name(pdf: FPDF, sheet: dict, accent) -> float:
    y = MARGIN
    brand = _logo(sheet)
    if brand:
        logo, width, height = brand
        pdf.image(logo, x=(PAGE_WIDTH - width) / 2, y=y, w=width, h=height)
        y += height + 3
    pdf.set_xy(MARGIN, y)
    pdf.set_font("Sans", "B", 17)
    pdf.set_text_color(*accent)
    pdf.cell(
        w=CONTENT_WIDTH,
        text=sheet["company"]["name"],
        align="C",
        new_x="LMARGIN",
        new_y="NEXT",
    )
    return pdf.get_y() + 1


def _details(pdf: FPDF, y: float, company: dict, align: str) -> float:
    pdf.set_font("Sans", size=8.5)
    pdf.set_text_color(*MUTED)
    for line in _contact_lines(company):
        pdf.set_xy(MARGIN, y)
        for piece in _pieces(pdf, line):
            pdf.cell(
                w=CONTENT_WIDTH, text=piece, align=align, new_x="LMARGIN", new_y="NEXT"
            )
            y = pdf.get_y()
    return y


def _pieces(pdf: FPDF, line: str) -> list[str]:
    """A free-text line split to the column's width; a line that fits is one."""
    pdf.set_font("Sans", size=8.5)
    return cast(
        list[str],
        pdf.multi_cell(
            CONTENT_WIDTH, text=line, markdown=False, dry_run=True, output="LINES"
        ),
    )


def _logo(
    sheet: dict, max_width: float = 26, max_height: float = 14
) -> tuple[bytes, float, float] | None:
    """The logo and its box, or nothing when it cannot be read.

    A row stored before uploads were fully checked may still hold a broken
    image; the letterhead drops it instead of failing the whole PDF.
    """
    logo = sheet.get("logo")
    if not logo:
        return None
    try:
        width, height = _logo_box(logo, max_width, max_height)
    except (OSError, UnidentifiedImageError, Image.DecompressionBombError):
        return None
    return logo, width, height


def _logo_box(
    logo: bytes, max_width: float = 26, max_height: float = 14
) -> tuple[float, float]:
    """The logo scaled to fit its corner of the letterhead, keeping its shape."""
    with Image.open(BytesIO(logo)) as picture:
        picture.load()
        width, height = picture.size
    if width <= 0 or height <= 0:
        raise OSError("The logo has no size.")
    scale = min(max_width / width, max_height / height)
    return width * scale, height * scale


def _contact_lines(company: dict) -> list[str]:
    lines = [part for part in (company["address"] or "").splitlines() if part.strip()]
    pair = " · ".join(part for part in (company["email"], company["phone"]) if part)
    if pair:
        lines.append(pair)
    return lines


def _paired(pdf: FPDF, y: float, sheet: dict, meta_width: float) -> float:
    """The parties block on the left and the identifiers and dates on the right."""
    left = _parties(pdf, MARGIN, y, sheet)
    right = _meta(pdf, PAGE_WIDTH - MARGIN - meta_width, y, sheet, meta_width)
    return max(left, right)


def _parties(pdf: FPDF, x: float, y: float, sheet: dict) -> float:
    """Who the document is for: the label, the name, then the lines under it."""
    parties = sheet["parties"]
    pdf.set_xy(x, y)
    pdf.set_font("Sans", "B", 8)
    pdf.set_text_color(*MUTED)
    pdf.cell(text=parties["label"], new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("Sans", "B", 10.5)
    pdf.set_text_color(*INK)
    pdf.set_xy(x, pdf.get_y() + 1)
    pdf.cell(text=parties["rows"][0], new_x="LMARGIN", new_y="NEXT")
    y = pdf.get_y()
    pdf.set_font("Sans", size=9)
    for row in parties["rows"][1:]:
        pdf.set_xy(x, y)
        pdf.cell(text=row, new_x="LMARGIN", new_y="NEXT")
        y = pdf.get_y()
    return y


def _meta(pdf: FPDF, x: float, y: float, sheet: dict, width: float) -> float:
    """The identifiers and dates, the values in the brand's mono."""
    for label, value in sheet["meta"]:
        pdf.set_xy(x, y)
        pdf.set_font("Sans", size=7.5)
        pdf.set_text_color(*MUTED)
        pdf.cell(w=width, text=label, new_x="LMARGIN", new_y="NEXT")
        pdf.set_xy(x, pdf.get_y())
        pdf.set_font("Mono", "B", 11)
        pdf.set_text_color(*INK)
        pdf.cell(w=width, text=value, new_x="LMARGIN", new_y="NEXT")
        y = pdf.get_y() + 2
    return y


def _lines_table(
    pdf: FPDF, y: float, sheet: dict, head_color, fill, tight: bool = False
) -> float:
    """The lines: what was sold, in what quantity, at what price."""
    pdf.set_xy(MARGIN, y)
    body = FontFace(size_pt=7.5 if tight else 9.5)
    money_face = FontFace(family="Mono", size_pt=7.5 if tight else 9.5)
    with pdf.table(
        col_widths=tuple(column["width"] for column in sheet["columns"]),
        text_align=tuple(column["align"] for column in sheet["columns"]),
        line_height=4.6 if tight else 6,
        padding=(1, 1.5, 1, 1.5),
        borders_layout="HORIZONTAL_LINES",
        headings_style=FontFace(
            emphasis="BOLD", color=head_color, size_pt=7 if tight else 8.5
        ),
        cell_fill_mode="ROWS" if fill else "NONE",
        cell_fill_color=fill,
    ) as table:
        heading = table.row()
        for column in sheet["columns"]:
            heading.cell(column["heading"])
        for row in sheet["rows"]:
            cells = table.row()
            for column, text in zip(sheet["columns"], row, strict=True):
                cells.cell(text, style=money_face if column["font"] == "Mono" else body)
    return pdf.get_y()


def _totals(
    pdf: FPDF, sheet: dict, accent, bold_labels: bool, tight: bool = False
) -> None:
    """The subtotal, the tax once on it, and the total, to the cent."""
    width = 62
    x = PAGE_WIDTH - MARGIN - width
    y = pdf.get_y() + (3 if tight else 6)
    if y + 28 > PAGE_HEIGHT - MARGIN:
        pdf.add_page()
        y = MARGIN
    for label, amount in sheet["totals"]:
        pdf.set_xy(x, y)
        pdf.set_font("Sans", "B" if bold_labels else "", 8.5 if tight else 9.5)
        pdf.set_text_color(*MUTED)
        pdf.cell(w=width / 2, text=label, new_x="END")
        pdf.set_font("Mono", size=8.5 if tight else 9.5)
        pdf.set_text_color(*INK)
        pdf.cell(w=width / 2, text=amount, align="R", new_x="LMARGIN", new_y="NEXT")
        y = pdf.get_y() + (1 if tight else 2)
    pdf.set_draw_color(*accent)
    pdf.set_line_width(0.5)
    pdf.line(x, y, x + width, y)
    pdf.set_xy(x, y + 1.5)
    label, amount = sheet["total"]
    pdf.set_font("Sans", "B", 10 if tight else 11)
    pdf.set_text_color(*accent)
    pdf.cell(w=width / 2, text=label, new_x="END")
    pdf.set_font("Mono", "B", 10 if tight else 11)
    pdf.cell(w=width / 2, text=amount, align="R", new_x="LMARGIN", new_y="NEXT")


def money(cents: int) -> str:
    """A document amount with its currency and two decimals: $1,234.56."""
    dollars, remainder = divmod(abs(cents), 100)
    sign = "-" if cents < 0 else ""
    return f"{sign}${dollars:,}.{remainder:02d}"


def percent(thousandths: int) -> str:
    """A rate as the document shows it: 8875 as 8.875%, 100 as 0.1%."""
    whole, fraction = divmod(thousandths, 1000)
    if fraction == 0:
        return f"{whole}%"
    return f"{whole}.{f'{fraction:03d}'.rstrip('0')}%"


def date_label(value: date | str | None) -> str:
    """A date as the document shows it: Nov 5, 2026, with no padded day."""
    if not value:
        return "—"
    if isinstance(value, str):
        value = date.fromisoformat(value)
    return f"{value.strftime('%b')} {value.day}, {value.year}"
