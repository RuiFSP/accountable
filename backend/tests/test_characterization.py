"""What quotes and invoices do today, pinned before the refactor.

Characterization tests over the API and the PDFs: each line's amount, the
subtotal, the tax and the total, the numbering of both documents, and what
their PDFs carry. They describe the behaviour as it stands, so a refactor
that moves one of these answers fails here first and becomes deliberate.
"""

from datetime import date, timedelta

import pdf_text
import pytest
from app import db, seed
from sqlalchemy import create_engine

TAX_RATE = 8875  # the sample settings' rate, 8.875% in thousandths


@pytest.fixture()
def engine(tmp_path):
    """An empty database of its own, holding only the settings row.

    Every test starts at QT-0001 and INV-0001 with no other documents in
    the way, so the numbers and the sums can be pinned exactly.
    """
    test_engine = create_engine(f"sqlite:///{tmp_path / 'characterization.db'}")
    seed.create_tables(test_engine)
    seed.ensure_settings(test_engine)
    yield test_engine
    test_engine.dispose()


def _settings(engine, **values) -> None:
    with engine.begin() as connection:
        connection.execute(db.company_settings.update().values(**values))


def _organization(client, name="Northwind Traders", billing_address=None) -> dict:
    response = client.post(
        "/api/organizations", json={"name": name, "billing_address": billing_address}
    )
    assert response.status_code == 201, response.text
    return response.json()


def _contact(client, organization_id, name="Ana Silva", email=None) -> dict:
    response = client.post(
        "/api/contacts",
        json={
            "name": name,
            "email": email,
            "organization_id": organization_id,
            "status": "customer",
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def _deal(client, organization_id, contact_id, value_cents, stage, name) -> dict:
    response = client.post(
        "/api/deals",
        json={
            "name": name,
            "organization_id": organization_id,
            "contact_id": contact_id,
            "stage": stage,
            "value_cents": value_cents,
            "probability": 100 if stage == "Won" else 50,
            "close_date": None,
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def _open_deal(client, value_cents=100_000) -> dict:
    organization = _organization(client)
    contact = _contact(client, organization["id"])
    return _deal(
        client, organization["id"], contact["id"], value_cents, "Proposal", "Open deal"
    )


def _won_deal(client, value_cents=50_000) -> dict:
    organization = _organization(
        client, billing_address="1 Harbor Way\nNew York, NY 10001"
    )
    contact = _contact(
        client, organization["id"], name="Pat Lee", email="pat@acme.example"
    )
    return _deal(
        client, organization["id"], contact["id"], value_cents, "Won", "Website build"
    )


def _product(client, name, price_cents) -> dict:
    response = client.post(
        "/api/products",
        json={"name": name, "description": None, "price_cents": price_cents},
    )
    assert response.status_code == 201, response.text
    return response.json()


def _line(product, quantity, unit_price_cents=None, description=None) -> dict:
    return {
        "product_id": product["id"],
        "description": description,
        "quantity": quantity,
        "unit_price_cents": (
            product["price_cents"] if unit_price_cents is None else unit_price_cents
        ),
    }


def _three_lines(client) -> list[dict]:
    """3 x $180.01, 1 x $24.00 and 5 x $123.45: $1,181.28 before tax.

    The first description is typed text with markup in it, the last is left
    empty: both land on the PDF exactly as they are here.
    """
    return [
        _line(
            _product(client, "Data migration", 18_001),
            3,
            description="**bold** <b>x</b>",
        ),
        _line(_product(client, "Annual support plan", 2_400), 1),
        _line(_product(client, "Onsite training day", 12_345), 5),
    ]


def _created_quote(client, deal_id, lines, valid_until=None) -> dict:
    response = client.post(
        "/api/quotes",
        json={"deal_id": deal_id, "valid_until": valid_until, "lines": lines},
    )
    assert response.status_code == 201, response.text
    return response.json()


def _sent_quote(client, deal_id, lines, valid_until=None) -> dict:
    quote = _created_quote(client, deal_id, lines, valid_until)
    response = client.post(f"/api/quotes/{quote['id']}/send")
    assert response.status_code == 200, response.text
    return response.json()


def _invoice(client, deal_id, lines=None) -> dict:
    payload = (
        {"deal_id": deal_id} if lines is None else {"deal_id": deal_id, "lines": lines}
    )
    response = client.post("/api/invoices", json=payload)
    assert response.status_code == 201, response.text
    return response.json()


def _issue(client, invoice_id, issue_date=None) -> dict:
    chosen = date.today() if issue_date is None else issue_date
    response = client.post(
        f"/api/invoices/{invoice_id}/issue", json={"issue_date": str(chosen)}
    )
    assert response.status_code == 200, response.text
    return response.json()


def _words(client, path) -> str:
    """The words drawn on a downloaded PDF, in the order they are drawn."""
    response = client.get(path)
    assert response.status_code == 200, response.text
    assert response.content.startswith(b"%PDF")
    return pdf_text.text(response.content)


def _date_label(value: date) -> str:
    """A date as the documents print it: Nov 5, 2026, with no padded day."""
    return f"{value.strftime('%b')} {value.day}, {value.year}"


# The sums: each line's amount, the subtotal, the tax and the total.


def test_each_quote_line_amount_is_the_quantity_times_the_unit_price(client):
    deal = _open_deal(client)

    quote = _created_quote(client, deal["id"], _three_lines(client))

    assert [
        (line["quantity"], line["unit_price_cents"], line["amount_cents"])
        for line in quote["lines"]
    ] == [(3, 18_001, 54_003), (1, 2_400, 2_400), (5, 12_345, 61_725)]
    assert quote["subtotal_cents"] == 118_128
    assert quote["tax_label"] == "Sales tax"
    assert quote["tax_rate_thousandths"] == TAX_RATE
    assert quote["tax_cents"] == 10_484
    assert quote["total_cents"] == 128_612

    reread = client.get(f"/api/quotes/{quote['id']}").json()
    assert (reread["subtotal_cents"], reread["tax_cents"], reread["total_cents"]) == (
        118_128,
        10_484,
        128_612,
    )


def test_the_quote_tax_is_taken_once_on_the_subtotal_and_rounds_a_half_cent_up(
    client, engine
):
    """At 5%: two ten-cent lines owe one cent between them, and a half
    cent rounds up rather than to the even cent."""
    _settings(engine, tax_rate_thousandths=5_000)
    deal = _open_deal(client)
    ten_cents = _product(client, "Ten cents", 10)
    fifty_cents = _product(client, "Fifty cents", 50)

    together = _created_quote(
        client, deal["id"], [_line(ten_cents, 1), _line(ten_cents, 1)]
    )
    alone = _created_quote(client, deal["id"], [_line(fifty_cents, 1)])

    assert (
        together["subtotal_cents"],
        together["tax_cents"],
        together["total_cents"],
    ) == (
        20,
        1,
        21,
    )
    assert (alone["subtotal_cents"], alone["tax_cents"], alone["total_cents"]) == (
        50,
        3,
        53,
    )


def test_a_drafts_totals_follow_the_settings_and_sending_freezes_them(client, engine):
    deal = _open_deal(client)
    product = _product(client, "Tax product", 100_000)
    draft = _created_quote(client, deal["id"], [_line(product, 1)])
    assert (draft["tax_label"], draft["tax_rate_thousandths"]) == (
        "Sales tax",
        TAX_RATE,
    )
    assert (draft["tax_cents"], draft["total_cents"]) == (8_875, 108_875)

    _settings(engine, tax_label="VAT", tax_rate_thousandths=5_000)
    moved = client.get(f"/api/quotes/{draft['id']}").json()
    assert (moved["tax_label"], moved["tax_rate_thousandths"]) == ("VAT", 5_000)
    assert (moved["tax_cents"], moved["total_cents"]) == (5_000, 105_000)

    assert client.post(f"/api/quotes/{draft['id']}/send").status_code == 200
    _settings(engine, tax_label="GST", tax_rate_thousandths=0)
    frozen = client.get(f"/api/quotes/{draft['id']}").json()
    assert (frozen["tax_label"], frozen["tax_rate_thousandths"]) == ("VAT", 5_000)
    assert (frozen["tax_cents"], frozen["total_cents"]) == (5_000, 105_000)


def test_a_quote_never_takes_a_total_sent_from_the_browser(client):
    deal = _open_deal(client)
    product = _product(client, "Own sums product", 50_000)

    created = client.post(
        "/api/quotes",
        json={
            "deal_id": deal["id"],
            "valid_until": None,
            "lines": [{**_line(product, 2), "amount_cents": 999}],
            "subtotal_cents": 1,
            "tax_cents": 2,
            "total_cents": 3,
        },
    )
    assert created.status_code == 201, created.text
    quote = created.json()
    assert quote["lines"][0]["amount_cents"] == 100_000
    assert (quote["subtotal_cents"], quote["tax_cents"], quote["total_cents"]) == (
        100_000,
        8_875,
        108_875,
    )

    updated = client.put(
        f"/api/quotes/{quote['id']}",
        json={
            "valid_until": None,
            "lines": [_line(product, 3)],
            "total_cents": 777,
        },
    )
    assert updated.status_code == 200, updated.text
    sums = updated.json()
    assert sums["lines"][0]["amount_cents"] == 150_000
    assert (sums["subtotal_cents"], sums["tax_cents"], sums["total_cents"]) == (
        150_000,
        13_313,
        163_313,
    )


def test_an_invoice_drafts_totals_are_the_sums_of_its_lines(client):
    """$246.90 + $253.10 is $500.00, and 8.875% of it lands on a half cent
    and rounds up: $44.38, not $44.37."""
    deal = _won_deal(client, value_cents=50_000)
    lines = [
        {"description": "Design", "quantity": 2, "unit_price_cents": 12_345},
        {"description": "Build", "quantity": 1, "unit_price_cents": 25_310},
    ]

    invoice = _invoice(client, deal["id"], lines)

    assert (
        invoice["subtotal_cents"],
        invoice["tax_cents"],
        invoice["total_cents"],
    ) == (
        50_000,
        4_438,
        54_438,
    )
    assert (invoice["tax_label"], invoice["tax_rate_thousandths"]) == (
        "Sales tax",
        TAX_RATE,
    )
    reread = client.get(f"/api/invoices/{invoice['id']}").json()
    assert (reread["subtotal_cents"], reread["tax_cents"], reread["total_cents"]) == (
        50_000,
        4_438,
        54_438,
    )


def test_the_invoice_tax_is_taken_once_on_the_subtotal(client, engine):
    """At 5% two ten-cent lines owe one cent between them, not one each."""
    _settings(engine, tax_rate_thousandths=5_000)
    deal = _won_deal(client, value_cents=20)
    lines = [
        {"description": "First ten cents", "quantity": 1, "unit_price_cents": 10},
        {"description": "Second ten cents", "quantity": 1, "unit_price_cents": 10},
    ]

    invoice = _invoice(client, deal["id"], lines)

    assert (
        invoice["subtotal_cents"],
        invoice["tax_cents"],
        invoice["total_cents"],
    ) == (
        20,
        1,
        21,
    )


def test_an_invoice_draft_follows_the_settings_and_issuing_freezes_the_sums(
    client, engine
):
    deal = _won_deal(client, value_cents=120_000)
    draft = _invoice(client, deal["id"])
    assert (draft["tax_label"], draft["tax_rate_thousandths"]) == (
        "Sales tax",
        TAX_RATE,
    )
    assert (draft["tax_cents"], draft["total_cents"]) == (10_650, 130_650)

    _settings(engine, tax_label="VAT", tax_rate_thousandths=5_000)
    moved = client.get(f"/api/invoices/{draft['id']}").json()
    assert (moved["tax_label"], moved["tax_rate_thousandths"]) == ("VAT", 5_000)
    assert (moved["tax_cents"], moved["total_cents"]) == (6_000, 126_000)

    issued = _issue(client, draft["id"])
    _settings(engine, tax_label="GST", tax_rate_thousandths=0)
    frozen = client.get(f"/api/invoices/{draft['id']}").json()
    for row in (issued, frozen):
        assert (row["tax_label"], row["tax_rate_thousandths"]) == ("VAT", 5_000)
        assert (row["tax_cents"], row["total_cents"]) == (6_000, 126_000)


def test_an_invoice_never_takes_a_total_sent_from_the_browser(client):
    deal = _won_deal(client, value_cents=120_000)

    created = client.post(
        "/api/invoices",
        json={
            "deal_id": deal["id"],
            "lines": [
                {
                    "description": "Whole value",
                    "quantity": 1,
                    "unit_price_cents": 120_000,
                    "amount_cents": 999,
                }
            ],
            "subtotal_cents": 1,
            "tax_cents": 2,
            "total_cents": 3,
        },
    )
    assert created.status_code == 201, created.text
    assert (
        created.json()["subtotal_cents"],
        created.json()["tax_cents"],
        created.json()["total_cents"],
    ) == (120_000, 10_650, 130_650)

    issued = client.post(
        f"/api/invoices/{created.json()['id']}/issue",
        json={"issue_date": str(date.today()), "total_cents": 9},
    )
    assert issued.status_code == 200, issued.text
    assert (
        issued.json()["tax_cents"],
        issued.json()["total_cents"],
        issued.json()["balance_cents"],
    ) == (10_650, 130_650, 130_650)


# The numbering.


def test_quotes_are_numbered_when_they_are_created_and_copies_take_the_next_number(
    client,
):
    deal = _open_deal(client)
    product = _product(client, "Numbered product", 10_000)
    first = _created_quote(client, deal["id"], [_line(product, 1)])
    second = _created_quote(client, deal["id"], [_line(product, 1)])
    assert first["number"] == "QT-0001"
    assert second["number"] == "QT-0002"

    assert client.post(f"/api/quotes/{first['id']}/send").status_code == 200
    copied = client.post(f"/api/quotes/{first['id']}/copy")

    assert copied.status_code == 201, copied.text
    assert copied.json()["number"] == "QT-0003"
    assert copied.json()["status"] == "draft"
    assert client.get(f"/api/quotes/{first['id']}").json()["number"] == "QT-0001"


def test_an_invoice_is_numbered_when_it_is_issued_and_voiding_keeps_the_number(client):
    deal = _won_deal(client, value_cents=50_000)
    draft = _invoice(client, deal["id"])
    assert draft["number"] is None

    issued = _issue(client, draft["id"])
    assert issued["number"] == "INV-0001"

    voided = client.post(f"/api/invoices/{draft['id']}/void")
    assert voided.status_code == 200, voided.text
    assert voided.json()["number"] == "INV-0001"

    replacement = _issue(client, _invoice(client, deal["id"])["id"])
    assert replacement["number"] == "INV-0002"


def test_quotes_and_invoices_count_apart(client):
    deal = _open_deal(client)
    product = _product(client, "Counting product", 10_000)
    won = _won_deal(client, value_cents=50_000)

    assert (
        _created_quote(client, deal["id"], [_line(product, 1)])["number"] == "QT-0001"
    )
    assert _issue(client, _invoice(client, won["id"])["id"])["number"] == "INV-0001"
    assert (
        _created_quote(client, deal["id"], [_line(product, 1)])["number"] == "QT-0002"
    )
    second_won = _won_deal(client, value_cents=50_000)
    assert (
        _issue(client, _invoice(client, second_won["id"])["id"])["number"] == "INV-0002"
    )


def test_a_number_takes_the_prefix_from_the_settings_when_it_is_taken(client, engine):
    deal = _open_deal(client)
    product = _product(client, "Prefix product", 10_000)
    won = _won_deal(client, value_cents=50_000)
    assert (
        _created_quote(client, deal["id"], [_line(product, 1)])["number"] == "QT-0001"
    )
    assert _issue(client, _invoice(client, won["id"])["id"])["number"] == "INV-0001"

    _settings(engine, quote_prefix="OFFER-", invoice_prefix="BILL-")

    assert (
        _created_quote(client, deal["id"], [_line(product, 1)])["number"]
        == "OFFER-0002"
    )
    second_won = _won_deal(client, value_cents=50_000)
    assert (
        _issue(client, _invoice(client, second_won["id"])["id"])["number"]
        == "BILL-0002"
    )


def test_a_number_has_four_figures_and_grows_past_9999(client, engine):
    with engine.begin() as connection:
        for kind in ("quote", "invoice"):
            connection.execute(
                db.number_counters.insert().values(kind=kind, last_number=9999)
            )
    deal = _open_deal(client)
    product = _product(client, "Five figures product", 10_000)
    won = _won_deal(client, value_cents=50_000)

    assert (
        _created_quote(client, deal["id"], [_line(product, 1)])["number"] == "QT-10000"
    )
    assert _issue(client, _invoice(client, won["id"])["id"])["number"] == "INV-10000"


# What their PDFs contain.


def test_the_quote_pdf_shows_the_company_the_customer_the_number_and_the_dates(client):
    organization = _organization(client)
    contact = _contact(client, organization["id"])
    deal = _deal(
        client,
        organization["id"],
        contact["id"],
        100_000,
        "Proposal",
        "Store rollout",
    )
    product = _product(client, "Data migration", 18_001)
    quote = _sent_quote(
        client, deal["id"], [_line(product, 3)], valid_until="2027-03-04"
    )

    words = _words(client, f"/api/quotes/{quote['id']}/pdf")

    # The invoice designs open with the letterhead — the business's details,
    # then the Quote title, then the customer the To block names.
    assert words.startswith("Brightloop")
    assert "1 Brightloop Plaza, Floor 12, New York, NY 10004" in words
    assert "hello@brightloop.example" in words
    assert "+1 555 0100" in words
    assert "QuoteTo" in words
    assert "ToNorthwind Traders" in words
    assert "Ana Silva" in words
    assert "Quote numberQT-0001" in words
    assert f"Created{_date_label(date.today())}" in words
    assert "Valid untilMar 4, 2027" in words


def test_the_quote_pdf_shows_each_line_its_amount_and_the_three_totals(client):
    deal = _open_deal(client)
    quote = _sent_quote(client, deal["id"], _three_lines(client))

    words = _words(client, f"/api/quotes/{quote['id']}/pdf")

    assert "ProductDescriptionQtyUnit priceAmount" in words
    assert "Data migration**bold** <b>x</b>3$180.01$540.03" in words
    assert "Annual support plan1$24.00$24.00" in words
    assert "Onsite training day5$123.45$617.25" in words
    assert "Subtotal$1,181.28" in words
    assert "Sales tax (8.875%)$104.84" in words
    assert "Total$1,286.12" in words


def test_the_invoice_pdf_shows_the_letterhead_the_bill_to_block_and_the_dates(client):
    deal = _won_deal(client, value_cents=50_000)
    issued = _issue(
        client, _invoice(client, deal["id"])["id"], issue_date=date(2027, 1, 5)
    )

    words = _words(client, f"/api/invoices/{issued['id']}/pdf")

    assert "Brightloop" in words
    assert "1 Brightloop Plaza, Floor 12, New York, NY 10004" in words
    assert "hello@brightloop.example" in words
    assert "+1 555 0100" in words
    assert "INVOICE" in words
    assert "BILL TO" in words
    assert "Northwind Traders" in words
    assert "1 Harbor Way" in words
    assert "New York, NY 10001" in words
    assert "Pat Lee" in words
    assert "pat@acme.example" in words
    assert "INVOICE NUMBERINV-0001" in words
    assert "ISSUE DATEJan 5, 2027" in words
    assert "DUE DATEFeb 4, 2027" in words


def test_the_invoice_pdf_shows_each_line_its_amount_and_the_three_totals(client):
    deal = _won_deal(client, value_cents=50_000)
    lines = [
        {"description": "Design <b>x</b>", "quantity": 2, "unit_price_cents": 12_345},
        {"description": "Build", "quantity": 1, "unit_price_cents": 25_310},
    ]
    issued = _issue(client, _invoice(client, deal["id"], lines)["id"])

    assert (issued["subtotal_cents"], issued["tax_cents"], issued["total_cents"]) == (
        50_000,
        4_438,
        54_438,
    )
    words = _words(client, f"/api/invoices/{issued['id']}/pdf")

    assert "DESCRIPTIONQTYUNIT PRICEAMOUNT" in words
    assert "Design <b>x</b>2$123.45$246.90" in words
    assert "Build1$253.10$253.10" in words
    assert "Subtotal$500.00" in words
    assert "Sales tax (8.875%)$44.38" in words
    assert "Total$544.38" in words


def test_the_invoice_pdf_marks_paid_overdue_and_void(client):
    paid = _issue(client, _invoice(client, _won_deal(client)["id"])["id"])
    payment = client.post(
        f"/api/invoices/{paid['id']}/payments",
        json={
            "paid_on": str(date.today()),
            "amount_cents": paid["balance_cents"],
            "method": "bank_transfer",
            "reference": None,
        },
    )
    assert payment.status_code == 201, payment.text
    overdue = _issue(
        client,
        _invoice(client, _won_deal(client)["id"])["id"],
        issue_date=date.today() - timedelta(days=40),
    )
    voided = _issue(client, _invoice(client, _won_deal(client)["id"])["id"])
    assert client.post(f"/api/invoices/{voided['id']}/void").status_code == 200

    assert "PAID" in _words(client, f"/api/invoices/{paid['id']}/pdf")
    assert "OVERDUE" in _words(client, f"/api/invoices/{overdue['id']}/pdf")
    assert "VOID" in _words(client, f"/api/invoices/{voided['id']}/pdf")
