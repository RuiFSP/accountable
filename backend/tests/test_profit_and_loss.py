"""The profit and loss figures: what each month counts, how the statement
adds up, and what a reversal does to the month it lands in.

The books are posted straight into this test's own database on known days —
two invoices standing, one voided, four bills posted, one deleted and one
edited into another month — so every figure here is worked out by hand rather
than from whatever the clock says.
"""

from datetime import date

import pytest
from app import auth, books, db
from sqlalchemy import create_engine

ALEX = auth.TEAMMATES[0]["email"]

# The days the entries land on.
SOFTWARE_BILL = date(2025, 12, 5)
FIRST_INVOICE = date(2025, 12, 15)
VOIDED_INVOICE = date(2025, 12, 18)
VOIDED_ON = date(2026, 1, 10)
CONTRACTORS_BILL = date(2026, 1, 20)
STANDING_INVOICE = date(2026, 1, 25)
MOVED_BILL = date(2026, 2, 3)
MOVED_TO = date(2026, 3, 7)
DELETED_BILL = date(2026, 3, 12)
OTHER_BILL = date(2026, 3, 20)

RANGE = "from=2025-12-01&to=2026-03-31"


@pytest.fixture()
def engine(tmp_path):
    """Four months of entries: revenue on two standing invoices and one
    voided, expenses in four categories with one bill deleted and one moved
    from February into March."""
    test_engine = create_engine(f"sqlite:///{tmp_path / 'profit-and-loss.db'}")
    db.metadata.create_all(test_engine)
    with test_engine.begin() as connection:
        books.post(
            connection,
            entry_date=SOFTWARE_BILL,
            event="add_bill",
            record_kind="bill",
            record_id=1,
            lines=books.bill_lines("Software", 52_920),
            user=ALEX,
        )
        books.post(
            connection,
            entry_date=FIRST_INVOICE,
            event="issue_invoice",
            record_kind="invoice",
            record_id=7,
            lines=books.issue_lines(100_000, 8_875, 108_875),
            user=ALEX,
        )
        voidable = books.post(
            connection,
            entry_date=VOIDED_INVOICE,
            event="issue_invoice",
            record_kind="invoice",
            record_id=8,
            lines=books.issue_lines(40_000, 3_550, 43_550),
            user=ALEX,
        )
        books.post(
            connection,
            entry_date=CONTRACTORS_BILL,
            event="add_bill",
            record_kind="bill",
            record_id=2,
            lines=books.bill_lines("Contractors", 60_000),
            user=ALEX,
        )
        books.post(
            connection,
            entry_date=STANDING_INVOICE,
            event="issue_invoice",
            record_kind="invoice",
            record_id=9,
            lines=books.issue_lines(250_000, 22_187, 272_187),
            user=ALEX,
        )
        moved = books.post(
            connection,
            entry_date=MOVED_BILL,
            event="add_bill",
            record_kind="bill",
            record_id=3,
            lines=books.bill_lines("Office", 85_000),
            user=ALEX,
        )
        deleted = books.post(
            connection,
            entry_date=DELETED_BILL,
            event="add_bill",
            record_kind="bill",
            record_id=4,
            lines=books.bill_lines("Marketing", 45_000),
            user=ALEX,
        )
        books.post(
            connection,
            entry_date=OTHER_BILL,
            event="add_bill",
            record_kind="bill",
            record_id=5,
            lines=books.bill_lines("Other", 15_000),
            user=ALEX,
        )
        # A void cancels the invoice on the invoice's own day...
        assert voidable is not None
        books.reverse(connection, voidable, event="void_invoice", user=ALEX)
        # ...a delete cancels the bill on the bill's own day...
        assert deleted is not None
        books.reverse(connection, deleted, event="delete_bill", user=ALEX)
        # ...and an edit cancels the old entry and posts the new one on the
        # new day, so February keeps nothing of the bill.
        assert moved is not None
        books.reverse(connection, moved, event="change_bill", user=ALEX)
        books.post(
            connection,
            entry_date=MOVED_TO,
            event="change_bill",
            record_kind="bill",
            record_id=3,
            lines=books.bill_lines("Office", 85_000),
            user=ALEX,
        )
    yield test_engine
    test_engine.dispose()


def months(client) -> dict[str, dict]:
    """The four months of the range, keyed by month."""
    reply = client.get(f"/api/accounting/profit-and-loss?{RANGE}").json()
    return {row["month"]: row for row in reply["months"]}


def figure_lines(client, account: str, from_: str, to: str) -> list[dict]:
    """The account's own lines behind a figure, oldest first the way a page
    lists them.

    The entries read answers with whole entries — the Journal needs every
    line of one to keep its two totals equal — so the line that moves the
    figure is the one on this account, merged into its entry.
    """
    reply = client.get(
        f"/api/accounting/entries?account={account}&from={from_}&to={to}&order=old"
    ).json()
    return [
        {**entry, **line}
        for entry in reply["entries"]
        for line in entry["lines"]
        if line["account"] == account
    ]


def test_each_month_counts_the_books_own_entries(client, engine):
    # Criterion 2: every month's figures are the account's own lines read in
    # the direction the figure moves — revenue as credits less debits, each
    # category as debits less credits — to the cent.
    found = months(client)

    assert list(found) == ["2025-12", "2026-01", "2026-02", "2026-03"]
    assert found["2025-12"] == {
        "month": "2025-12",
        "revenue_cents": 100_000,
        "expenses": {
            "Software": 52_920,
            "Contractors": 0,
            "Travel": 0,
            "Office": 0,
            "Marketing": 0,
            "Other": 0,
        },
        "expenses_cents": 52_920,
        "profit_cents": 47_080,
        "margin_thousandths": 47_080,
    }
    assert found["2026-01"]["revenue_cents"] == 250_000
    assert found["2026-01"]["expenses"]["Contractors"] == 60_000
    assert found["2026-01"]["profit_cents"] == 190_000
    # February's bill was edited into March, so the month it was posted in
    # keeps nothing of it.
    assert found["2026-02"] == {
        "month": "2026-02",
        "revenue_cents": 0,
        "expenses": {
            "Software": 0,
            "Contractors": 0,
            "Travel": 0,
            "Office": 0,
            "Marketing": 0,
            "Other": 0,
        },
        "expenses_cents": 0,
        "profit_cents": 0,
        "margin_thousandths": None,
    }
    # March holds the moved bill and the standing one; the deleted bill nets
    # its own month back to what still stands.
    assert found["2026-03"]["revenue_cents"] == 0
    assert found["2026-03"]["expenses"]["Office"] == 85_000
    assert found["2026-03"]["expenses"]["Marketing"] == 0
    assert found["2026-03"]["expenses"]["Other"] == 15_000
    assert found["2026-03"]["expenses_cents"] == 100_000
    assert found["2026-03"]["profit_cents"] == -100_000


def test_every_month_matches_the_account_totals_it_is_read_from(client, engine):
    # The same claim, asked of the books' own month totals: revenue is the
    # Revenue account's credits less its debits, a category its debits less
    # its credits.
    reply = client.get(f"/api/accounting/profit-and-loss?{RANGE}").json()

    for account in books.PROFIT_ACCOUNTS:
        totals = client.get(f"/api/accounting/months?account={account}&{RANGE}").json()[
            "months"
        ]
        for row, total in zip(reply["months"], totals):
            credits_less_debits = total["credit_cents"] - total["debit_cents"]
            if account == "revenue":
                assert row["revenue_cents"] == credits_less_debits, account
            else:
                category = books.ACCOUNT_CATEGORIES[account]
                assert row["expenses"][category] == -credits_less_debits, account


def test_the_statement_adds_up_and_the_totals_are_the_months_summed(client, engine):
    reply = client.get(f"/api/accounting/profit-and-loss?{RANGE}").json()
    months_rows = reply["months"]
    totals = reply["totals"]

    for row in [*months_rows, totals]:
        assert row["revenue_cents"] - row["expenses_cents"] == row["profit_cents"], row
        assert sum(row["expenses"].values()) == row["expenses_cents"], row
    assert totals["revenue_cents"] == sum(row["revenue_cents"] for row in months_rows)
    assert totals["expenses_cents"] == sum(row["expenses_cents"] for row in months_rows)
    assert totals["profit_cents"] == sum(row["profit_cents"] for row in months_rows)
    for category in books.EXPENSE_ACCOUNTS:
        assert totals["expenses"][category] == sum(
            row["expenses"][category] for row in months_rows
        )


def test_the_margin_is_in_thousandths_and_null_without_revenue(client, engine):
    # 137,080 of profit on 350,000 of revenue over the four months.
    totals = client.get(f"/api/accounting/profit-and-loss?{RANGE}").json()["totals"]
    assert totals["margin_thousandths"] == 39_166

    # December on its own: 47,080 on 100,000, exactly 47.08%.
    december = client.get(
        "/api/accounting/profit-and-loss?from=2025-12-01&to=2025-12-31"
    ).json()["totals"]
    assert december["margin_thousandths"] == 47_080

    # March has expenses and no revenue: nothing to divide by, so no margin.
    march = client.get(
        "/api/accounting/profit-and-loss?from=2026-03-01&to=2026-03-31"
    ).json()["totals"]
    assert march["revenue_cents"] == 0
    assert march["margin_thousandths"] is None


def test_a_voided_invoice_nets_its_month_back_to_what_stands(client, engine):
    # Invoice 8 was issued on Dec 18 and voided on Jan 10: the void reverses
    # on the issue day, so December holds invoice 7's revenue and nothing of
    # invoice 8's — asserted on the month, not on the range's total.
    found = months(client)

    assert found["2025-12"]["revenue_cents"] == 100_000
    entries = figure_lines(client, "revenue", "2025-12-01", "2025-12-31")
    assert [entry["event"] for entry in entries] == [
        "issue_invoice",
        "issue_invoice",
        "void_invoice",
    ]
    assert entries[2]["reverses_entry_id"] == entries[1]["entry_id"]


def test_a_deleted_bill_leaves_nothing_in_its_month(client, engine):
    # Bill 4 was posted and deleted on Mar 12; the standing Other bill keeps
    # March's expense at what still stands rather than at 145,000.
    found = months(client)

    assert found["2026-03"]["expenses"]["Marketing"] == 0
    assert found["2026-03"]["expenses"]["Other"] == 15_000
    assert found["2026-03"]["expenses_cents"] == 100_000


def test_a_bill_edited_to_another_month_leaves_nothing_in_the_old_one(client, engine):
    # Bill 3 was posted on Feb 3 and edited to Mar 7: February nets to zero
    # and March carries the new entry.
    found = months(client)

    assert found["2026-02"]["expenses"]["Office"] == 0
    assert found["2026-02"]["expenses_cents"] == 0
    assert found["2026-03"]["expenses"]["Office"] == 85_000


def test_the_entries_behind_a_figure_are_that_accounts_lines(client, engine):
    # Criterion 3: December's revenue figure is exactly the Revenue account's
    # lines in December, each carrying the invoice behind it so a page can
    # link out — and they add up to the figure they came from.
    figure = months(client)["2025-12"]["revenue_cents"]
    entries = figure_lines(client, "revenue", "2025-12-01", "2025-12-31")

    assert [
        (entry["record_kind"], entry["record_id"], entry["entry_date"])
        for entry in entries
    ] == [
        ("invoice", 7, "2025-12-15"),
        ("invoice", 8, "2025-12-18"),
        ("invoice", 8, "2025-12-18"),
    ]
    signed = [
        (entry["credit_cents"] or 0) - (entry["debit_cents"] or 0) for entry in entries
    ]
    assert signed == [100_000, 40_000, -40_000]
    assert sum(signed) == figure

    # An expense figure reads the other way round: a debit adds to it.
    expenses = figure_lines(client, "expense_software", "2025-12-01", "2025-12-31")
    assert [(entry["record_kind"], entry["record_id"]) for entry in expenses] == [
        ("bill", 1)
    ]
    assert (expenses[0]["debit_cents"] or 0) - (
        expenses[0]["credit_cents"] or 0
    ) == 52_920


def test_the_default_range_is_the_last_twelve_months(client, engine):
    from app import months as month_buckets

    reply = client.get("/api/accounting/profit-and-loss").json()

    today = date.today()
    starts = month_buckets.last_month_starts(today)
    assert reply["from"] == starts[0].isoformat()
    assert reply["to"] == month_buckets.month_end(today).isoformat()
    assert [row["month"] for row in reply["months"]] == [
        month_buckets.month_key(start) for start in starts
    ]
    # The statement adds up wherever the range lands.
    assert (
        reply["totals"]["revenue_cents"] - reply["totals"]["expenses_cents"]
        == reply["totals"]["profit_cents"]
    )


def test_a_from_date_after_the_to_date_is_refused(client, engine):
    response = client.get(
        "/api/accounting/profit-and-loss?from=2026-02-01&to=2026-01-01"
    )

    assert response.status_code == 400
    assert response.json() == {
        "detail": "The from date must be on or before the to date."
    }
