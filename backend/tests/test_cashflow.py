"""The cash flow chart's figures, on fixed dates throughout.

Every date here is pinned — TODAY is mid-June 2026, so the chart's window is
2025-07 through 2026-06 and the forecast runs through Jun 30, Jul 31 and
Aug 31 — and the rows are few: the intent caps each unit test at a second.
"""

from datetime import date, datetime, timedelta

import pytest
from app import cashflow, db
from sqlalchemy import create_engine

TODAY = date(2026, 6, 15)
TOMORROW = date(2026, 6, 16)


@pytest.fixture()
def engine(tmp_path):
    test_engine = create_engine(f"sqlite:///{tmp_path / 'cashflow.db'}")
    db.metadata.create_all(test_engine)
    with test_engine.begin() as connection:
        connection.execute(
            db.company_settings.insert().values(
                id=1,
                name="Fixture Co",
                tax_rate_thousandths=0,
                payment_terms_days=30,
                updated_by=None,
                updated_at=datetime(2026, 1, 1, 9, 0),
                invoice_design="classic",
                accent_color="#073B4C",
            )
        )
    yield test_engine
    test_engine.dispose()


@pytest.fixture()
def conn(engine):
    with engine.connect() as connection:
        yield connection


def set_opening(connection, cents: int, day: date) -> None:
    connection.execute(
        db.company_settings.update()
        .where(db.company_settings.c.id == 1)
        .values(opening_balance_cents=cents, opening_balance_date=day)
    )


def organization(connection, name: str) -> int:
    return db.inserted_id(
        connection.execute(db.organizations.insert().values(name=name))
    )


def invoice(
    connection,
    organization_id: int,
    number: str,
    total_cents: int,
    due_date: date,
    payments: tuple = (),
) -> int:
    """An invoice on its own won deal, with its payments as (cents, day)."""
    deal_id = db.inserted_id(
        connection.execute(
            db.deals.insert().values(
                name=f"Work behind {number}",
                organization_id=organization_id,
                contact_id=None,
                stage="Won",
                value_cents=total_cents,
                probability=100,
                close_date=date(2026, 1, 1),
                position=0,
            )
        )
    )
    invoice_id = db.inserted_id(
        connection.execute(
            db.invoices.insert().values(
                deal_id=deal_id,
                organization_id=organization_id,
                number=number,
                status="issued",
                issue_date=date(2026, 1, 1),
                due_date=due_date,
                subtotal_cents=total_cents,
                tax_rate_thousandths=0,
                tax_cents=0,
                total_cents=total_cents,
            )
        )
    )
    for amount_cents, paid_on in payments:
        connection.execute(
            db.payments.insert().values(
                invoice_id=invoice_id,
                paid_on=paid_on,
                amount_cents=amount_cents,
                method="bank_transfer",
            )
        )
    return invoice_id


def bill(
    connection,
    organization_id: int,
    number: str,
    total_cents: int,
    due_date: date,
    paid_date: date | None = None,
) -> int:
    return db.inserted_id(
        connection.execute(
            db.bills.insert().values(
                organization_id=organization_id,
                bill_number=number,
                bill_date=date(2026, 1, 1),
                due_date=due_date,
                category="Software",
                amount_cents=total_cents,
                tax_cents=0,
                total_cents=total_cents,
                paid_date=paid_date,
            )
        )
    )


def deal(
    connection,
    organization_id: int,
    name: str,
    value_cents: int,
    probability: int,
    close_date: date | None,
    stage: str = "Proposal",
) -> int:
    return db.inserted_id(
        connection.execute(
            db.deals.insert().values(
                name=name,
                organization_id=organization_id,
                contact_id=None,
                stage=stage,
                value_cents=value_cents,
                probability=probability,
                close_date=close_date,
                position=0,
            )
        )
    )


def test_money_in_and_out_are_their_own_days_to_the_cent(conn):
    supplier = organization(conn, "Supplier Co")
    customer = organization(conn, "Northwind")
    # Two payments in May, one in June, one before the window opened.
    invoice(
        conn,
        customer,
        "INV-010",
        20_000,
        date(2026, 6, 1),
        payments=((12_345, date(2026, 5, 4)), (5_000, date(2026, 5, 20))),
    )
    invoice(
        conn,
        customer,
        "INV-011",
        7_000,
        date(2026, 6, 20),
        payments=((7_000, date(2026, 6, 10)),),
    )
    invoice(
        conn,
        customer,
        "INV-012",
        99_999,
        date(2025, 7, 1),
        payments=((99_999, date(2025, 6, 30)),),
    )
    bill(
        conn,
        supplier,
        "BILL-010",
        8_000,
        date(2026, 5, 10),
        paid_date=date(2026, 4, 10),
    )
    bill(
        conn,
        supplier,
        "BILL-011",
        9_000,
        date(2026, 5, 20),
        paid_date=date(2026, 5, 31),
    )
    # Outside the window, and unpaid: both in no bar.
    bill(
        conn,
        supplier,
        "BILL-012",
        400_000,
        date(2025, 5, 31),
        paid_date=date(2025, 5, 20),
    )
    bill(conn, supplier, "BILL-013", 55_000, date(2026, 6, 28))

    months = cashflow.summary(conn, TODAY)["months"]

    assert [row["month"] for row in months] == [
        "2025-07",
        "2025-08",
        "2025-09",
        "2025-10",
        "2025-11",
        "2025-12",
        "2026-01",
        "2026-02",
        "2026-03",
        "2026-04",
        "2026-05",
        "2026-06",
    ]
    by_month = {row["month"]: row for row in months}
    assert by_month["2026-05"]["money_in_cents"] == 12_345 + 5_000
    assert by_month["2026-06"]["money_in_cents"] == 7_000
    assert by_month["2026-04"]["money_out_cents"] == 8_000
    assert by_month["2026-05"]["money_out_cents"] == 9_000
    # The rows outside the 12 months are in no bar at all.
    assert sum(row["money_in_cents"] for row in months) == 12_345 + 5_000 + 7_000
    assert sum(row["money_out_cents"] for row in months) == 8_000 + 9_000


def test_without_an_opening_pair_there_is_money_but_no_line_and_no_forecast(conn):
    customer = organization(conn, "Northwind")
    supplier = organization(conn, "Supplier Co")
    invoice(
        conn,
        customer,
        "INV-020",
        10_000,
        date(2026, 6, 20),
        payments=((10_000, date(2026, 6, 1)),),
    )
    bill(
        conn, supplier, "BILL-020", 4_000, date(2026, 6, 10), paid_date=date(2026, 6, 5)
    )

    payload = cashflow.summary(conn, TODAY)

    assert sum(row["money_in_cents"] for row in payload["months"]) == 10_000
    assert sum(row["money_out_cents"] for row in payload["months"]) == 4_000
    assert all(row["balance_cents"] is None for row in payload["months"])
    assert payload["today_cents"] is None
    assert payload["forecast"] == []
    assert payload["deals"] == []


@pytest.mark.parametrize("opening_day", [date(2026, 6, 20), date(2026, 7, 10)])
def test_an_opening_balance_dated_after_today_has_not_started(conn, opening_day):
    customer = organization(conn, "Northwind")
    supplier = organization(conn, "Supplier Co")
    set_opening(conn, 1_000_000, opening_day)
    invoice(
        conn,
        customer,
        "INV-021",
        10_000,
        date(2026, 6, 20),
        payments=((10_000, date(2026, 6, 1)),),
    )
    bill(
        conn, supplier, "BILL-021", 4_000, date(2026, 6, 10), paid_date=date(2026, 6, 5)
    )
    # These would be expected if the pair were in effect: an open invoice and
    # an unpaid bill due this month, and a deal landing in it.
    invoice(conn, customer, "INV-022", 50_000, date(2026, 6, 20))
    bill(conn, supplier, "BILL-022", 10_000, date(2026, 6, 20))
    deal(conn, customer, "June deal", 100_000, 50, date(2026, 5, 20))

    payload = cashflow.summary(conn, TODAY)

    # The bars still show what moved; no line and no forecast exist yet.
    assert sum(row["money_in_cents"] for row in payload["months"]) == 10_000
    assert sum(row["money_out_cents"] for row in payload["months"]) == 4_000
    assert all(row["balance_cents"] is None for row in payload["months"])
    assert payload["today_cents"] is None
    assert payload["forecast"] == []
    assert payload["deals"] == []


def test_the_balance_line_starts_at_the_opening_month_and_adds_each_month(conn):
    customer = organization(conn, "Northwind")
    supplier = organization(conn, "Supplier Co")
    set_opening(conn, 1_000_000, date(2025, 9, 15))
    # Before the opening date: in the bars, never on the line.
    invoice(
        conn,
        customer,
        "INV-030",
        100_000,
        date(2025, 9, 30),
        payments=((50_000, date(2025, 9, 10)),),
    )
    # On the opening day itself: the balance is the cash at the end of that day.
    invoice(
        conn,
        customer,
        "INV-031",
        30_000,
        date(2025, 10, 1),
        payments=((30_000, date(2025, 9, 15)),),
    )
    invoice(
        conn,
        customer,
        "INV-032",
        20_000,
        date(2025, 10, 1),
        payments=((20_000, date(2025, 9, 25)),),
    )
    bill(
        conn,
        supplier,
        "BILL-030",
        40_000,
        date(2025, 9, 30),
        paid_date=date(2025, 9, 20),
    )
    # A month with no events at all: the line simply carries forward.
    invoice(
        conn,
        customer,
        "INV-033",
        10_000,
        date(2025, 10, 31),
        payments=((10_000, date(2025, 10, 5)),),
    )
    bill(
        conn,
        supplier,
        "BILL-031",
        60_000,
        date(2025, 11, 30),
        paid_date=date(2025, 10, 12),
    )
    # An August payment: in the August bar, never on the line.
    invoice(
        conn,
        customer,
        "INV-034",
        7_777,
        date(2025, 8, 31),
        payments=((7_777, date(2025, 8, 1)),),
    )
    # This month counts only what has happened so far.
    invoice(
        conn,
        customer,
        "INV-035",
        5_000,
        date(2026, 6, 25),
        payments=((5_000, date(2026, 6, 1)),),
    )

    payload = cashflow.summary(conn, TODAY)
    balances = [row["balance_cents"] for row in payload["months"]]

    # No point before the opening month; none at all without a pair.
    assert balances == [
        None,
        None,
        1_010_000,  # 1,000,000 + 30,000 on the day, + 20,000, − 40,000 paid
        960_000,  # that month added + 10,000 − 60,000
        960_000,
        960_000,
        960_000,
        960_000,
        960_000,
        960_000,
        960_000,
        965_000,  # today's balance: this month so far
    ]
    assert payload["today_cents"] == 965_000
    # The August payment is in the bars even though August has no point.
    assert payload["months"][1]["money_in_cents"] == 7_777


def test_a_negative_opening_counts_the_whole_past_back_before_the_window(conn):
    customer = organization(conn, "Northwind")
    supplier = organization(conn, "Supplier Co")
    set_opening(conn, -200_000, date(2025, 5, 1))
    invoice(
        conn,
        customer,
        "INV-040",
        30_000,
        date(2025, 5, 31),
        payments=((30_000, date(2025, 5, 10)),),
    )
    bill(
        conn,
        supplier,
        "BILL-040",
        50_000,
        date(2025, 6, 10),
        paid_date=date(2025, 6, 5),
    )
    invoice(
        conn,
        customer,
        "INV-041",
        25_000,
        date(2025, 7, 31),
        payments=((25_000, date(2025, 7, 15)),),
    )

    payload = cashflow.summary(conn, TODAY)
    balances = [row["balance_cents"] for row in payload["months"]]

    # The opening month sits before the chart, so every bucket carries a point
    # and the payments and paid bill from before the window are all in it.
    assert balances[0] == -200_000 + 30_000 - 50_000 + 25_000
    assert balances[0] < 0
    assert balances[1] == balances[0]
    assert balances[-1] == balances[0]
    assert payload["today_cents"] == -195_000


def test_an_invoice_lands_on_its_due_date_shifted_by_how_late_the_customer_pays(conn):
    alpha = organization(conn, "Alpha")
    beta = organization(conn, "Beta")
    gamma = organization(conn, "Gamma")
    set_opening(conn, 0, date(2026, 1, 1))
    # Alpha pays 10 days late once and on time once: an average of 5 days late.
    invoice(
        conn,
        alpha,
        "INV-050",
        100_000,
        date(2026, 3, 1),
        payments=((100_000, date(2026, 3, 11)),),
    )
    invoice(
        conn,
        alpha,
        "INV-051",
        50_000,
        date(2026, 4, 1),
        payments=((50_000, date(2026, 4, 1)),),
    )
    # Beta pays 4 days early once and on time once: 2 days early on average.
    invoice(
        conn,
        beta,
        "INV-052",
        60_000,
        date(2026, 3, 1),
        payments=((60_000, date(2026, 2, 25)),),
    )
    invoice(
        conn,
        beta,
        "INV-053",
        40_000,
        date(2026, 4, 1),
        payments=((40_000, date(2026, 4, 1)),),
    )
    # Gamma has paid nothing of its own, so it takes the average over all of
    # them: 10, 0, −4 and 0 days is 1 day late.
    invoice(
        conn,
        alpha,
        "INV-101",
        80_000,
        date(2026, 7, 10),
        payments=((30_000, date(2026, 6, 1)),),
    )
    invoice(conn, beta, "INV-102", 90_000, date(2026, 7, 20))
    invoice(conn, gamma, "INV-103", 45_000, date(2026, 7, 5))

    forecast = cashflow.summary(conn, TODAY)["forecast"]
    july = sorted(forecast[1]["invoices"], key=lambda row: row["number"])

    assert july == [
        # Part paid: the unpaid balance travels, not the total.
        {
            "number": "INV-101",
            "expected_date": date(2026, 7, 15),
            "balance_cents": 50_000,
        },
        {
            "number": "INV-102",
            "expected_date": date(2026, 7, 18),
            "balance_cents": 90_000,
        },
        {
            "number": "INV-103",
            "expected_date": date(2026, 7, 6),
            "balance_cents": 45_000,
        },
    ]
    assert forecast[0]["invoices"] == []
    assert forecast[2]["invoices"] == []


def test_nothing_lands_before_tomorrow_and_nothing_after_the_third_month(conn):
    customer = organization(conn, "Northwind")
    supplier = organization(conn, "Supplier Co")
    set_opening(conn, 0, date(2026, 1, 1))
    invoice(conn, customer, "INV-201", 50_000, TODAY - timedelta(days=1))
    invoice(conn, customer, "INV-202", 70_000, date(2026, 9, 5))
    bill(conn, supplier, "BILL-201", 30_000, TODAY)  # due today
    bill(conn, supplier, "BILL-202", 20_000, TODAY + timedelta(days=7))
    bill(conn, supplier, "BILL-203", 90_000, date(2026, 9, 10))
    bill(conn, supplier, "BILL-204", 15_000, TODAY + timedelta(days=3), paid_date=TODAY)

    forecast = cashflow.summary(conn, TODAY)["forecast"]

    assert forecast[0]["invoices"] == [
        {"number": "INV-201", "expected_date": TOMORROW, "balance_cents": 50_000}
    ]
    assert forecast[0]["bills"] == [
        {
            "supplier": "Supplier Co",
            "due_date": TODAY,
            "expected_date": TOMORROW,
            "total_cents": 30_000,
        },
        {
            "supplier": "Supplier Co",
            "due_date": TODAY + timedelta(days=7),
            "expected_date": TODAY + timedelta(days=7),
            "total_cents": 20_000,
        },
    ]
    # The invoice and the bill due after the third month end appear nowhere,
    # and the paid bill is in no forecast at all.
    assert all(row["invoices"] == [] for row in forecast[1:])
    assert [row["due_date"] for row in forecast[0]["bills"]] == [
        TODAY,
        TODAY + timedelta(days=7),
    ]
    assert all(
        row["expected_date"] >= TOMORROW
        for month in forecast
        for row in month["invoices"]
    )


def test_on_a_month_end_everything_overdue_is_expected_in_the_next_month(conn):
    customer = organization(conn, "Northwind")
    supplier = organization(conn, "Supplier Co")
    set_opening(conn, 100_000, date(2026, 1, 1))
    # Everything due today or earlier waits for tomorrow, which on June 30 is
    # the 1st of July: June's end can carry nothing.
    invoice(conn, customer, "INV-501", 40_000, date(2026, 6, 30))
    invoice(conn, customer, "INV-502", 20_000, date(2026, 7, 1))
    bill(conn, supplier, "BILL-501", 10_000, date(2026, 6, 30))
    bill(conn, supplier, "BILL-502", 5_000, date(2026, 7, 1))

    forecast = cashflow.summary(conn, date(2026, 6, 30))["forecast"]

    assert [row["end_date"] for row in forecast] == [
        date(2026, 6, 30),
        date(2026, 7, 31),
        date(2026, 8, 31),
    ]
    assert forecast[0]["invoices"] == []
    assert forecast[0]["bills"] == []
    assert {row["number"]: row["expected_date"] for row in forecast[1]["invoices"]} == {
        "INV-501": date(2026, 7, 1),
        "INV-502": date(2026, 7, 1),
    }
    assert [row["expected_date"] for row in forecast[1]["bills"]] == [
        date(2026, 7, 1),
        date(2026, 7, 1),
    ]
    assert [row["balance_cents"] for row in forecast] == [
        100_000,
        100_000 + 60_000 - 15_000,
        100_000 + 60_000 - 15_000,
    ]


def test_each_forecast_month_end_adds_expected_invoices_and_subtracts_unpaid_bills(
    conn,
):
    customer = organization(conn, "Northwind")
    supplier = organization(conn, "Supplier Co")
    set_opening(conn, 1_000_000, date(2026, 1, 1))
    invoice(conn, customer, "INV-301", 50_000, date(2026, 6, 20))
    invoice(conn, customer, "INV-302", 70_000, date(2026, 7, 15))
    invoice(conn, customer, "INV-303", 90_000, date(2026, 8, 31))
    bill(conn, supplier, "BILL-301", 10_000, date(2026, 6, 16))
    invoice(
        conn,
        customer,
        "INV-304",
        40_000,
        date(2026, 6, 10),
        payments=((40_000, date(2026, 6, 10)),),
    )

    payload = cashflow.summary(conn, TODAY)

    assert payload["today_cents"] == 1_040_000
    assert [row["end_date"] for row in payload["forecast"]] == [
        date(2026, 6, 30),
        date(2026, 7, 31),
        date(2026, 8, 31),
    ]
    # BILL-301's 10,000 leaves the account: the forecast subtracts it, the
    # way the money-out bars and the solid balance line do.
    assert [row["balance_cents"] for row in payload["forecast"]] == [
        1_040_000 + 50_000 - 10_000,
        1_040_000 + 50_000 - 10_000 + 70_000,
        1_040_000 + 50_000 - 10_000 + 70_000 + 90_000,
    ]
    # INV-304 settled before today, so it adds nothing.
    assert [row["number"] for row in payload["forecast"][0]["invoices"]] == ["INV-301"]


def test_the_likely_deals_carry_value_times_probability_on_close_plus_terms(conn):
    customer = organization(conn, "Northwind")
    set_opening(conn, 0, date(2026, 1, 1))
    deal(conn, customer, "Early deal", 200_000, 10, date(2026, 6, 1))
    deal(conn, customer, "Likely deal", 100_000, 50, date(2026, 7, 10))
    # Won deals, undated deals and deals expected after the third month end
    # are all outside the band.
    deal(conn, customer, "Won deal", 900_000, 100, date(2026, 7, 1), stage="Won")
    deal(conn, customer, "Undated deal", 50_000, 50, None)
    deal(conn, customer, "Too late deal", 50_000, 50, date(2026, 11, 1))

    payload = cashflow.summary(conn, TODAY)

    # Payment terms are 30 days in this fixture's settings.
    assert payload["deals"] == [
        {
            "name": "Early deal",
            "expected_date": date(2026, 7, 1),
            "expected_cents": 20_000,
        },
        {
            "name": "Likely deal",
            "expected_date": date(2026, 8, 9),
            "expected_cents": 50_000,
        },
    ]


def test_the_forecast_is_identical_with_and_without_the_deals(conn):
    customer = organization(conn, "Northwind")
    supplier = organization(conn, "Supplier Co")
    set_opening(conn, 1_000_000, date(2026, 1, 1))
    invoice(conn, customer, "INV-401", 50_000, date(2026, 6, 20))
    bill(conn, supplier, "BILL-401", 10_000, date(2026, 7, 5))
    deal(conn, customer, "Likely deal", 100_000, 50, date(2026, 7, 10))

    with_deals = cashflow.summary(conn, TODAY)
    assert with_deals["deals"] != []
    conn.execute(db.deals.update().values(stage="Won"))

    without_deals = cashflow.summary(conn, TODAY)

    assert without_deals["deals"] == []
    assert without_deals["forecast"] == with_deals["forecast"]
    assert (
        without_deals["today_cents"] == with_deals["today_cents"]
    )  # the band never enters the line


def test_an_average_rounds_toward_zero_in_whole_days():
    assert cashflow._average([]) == 0
    assert cashflow._average([10, 0]) == 5
    assert cashflow._average([-4, 0]) == -2
    assert cashflow._average([1]) == 1
    assert cashflow._average([-1, 0]) == 0
