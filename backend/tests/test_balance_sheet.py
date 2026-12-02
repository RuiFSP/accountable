"""The balance sheet route: what the business owns against what it owes on a
chosen day, with the profit made so far and whether the two sides agree.

Every date here is fixed — the chosen day is a date on the calendar, not the
clock's — and every figure is read back against `books.balance` on the same
day, because the whole page stands on the two sides adding up
(accounting decisions 25 and 26).
"""

from datetime import date, timedelta

import pytest
from app import auth, books, db
from sqlalchemy import create_engine, func, select

ALEX = auth.TEAMMATES[0]["email"]
PRIYA = auth.TEAMMATES[1]["email"]

ROUTE = "/api/accounting/balance-sheet"

OPENED_ON = date(2025, 11, 1)
ISSUED_ON = date(2025, 12, 15)
VOIDED_ON = date(2026, 1, 5)
PAID_ON = date(2026, 1, 10)
BILLED_ON = date(2026, 1, 20)
SETTLED_ON = date(2026, 2, 2)
LOSS_BILLED_ON = date(2026, 2, 10)
LATE_ON = date(2026, 3, 5)

# The day every figure is read for, and an earlier one the later entries are
# excluded from.
DAY = date(2026, 2, 15)
EARLIER = date(2025, 12, 31)

INVOICE = 7
VOIDED_INVOICE = 8
PAYMENT = 3
LATE_PAYMENT = 4
BILL = 9
LOSS_BILL = 11

# The five accounts the sheet carries, and profit: the six figures a page
# shows and the sample has to fill at every stop.
SHEET_ACCOUNTS = ("cash", "receivable", "payable", "tax_payable", "owners_equity")


def _post(connection, day: date, event: str, kind: str, record_id: int, lines, user):
    posted = books.post(
        connection,
        entry_date=day,
        event=event,
        record_kind=kind,
        record_id=record_id,
        lines=lines,
        user=user,
    )
    assert posted is not None
    return posted


@pytest.fixture()
def engine(tmp_path):
    """The fixture's books, posted on days of its own rather than the clock's:
    an opening pair posted negative — an overdraft — an issued invoice, a void
    with its reversal, a payment, a bill paid and one left standing, and a
    payment dated after the day the figures are read for."""
    test_engine = create_engine(f"sqlite:///{tmp_path / 'balance-sheet.db'}")
    db.metadata.create_all(test_engine)
    with test_engine.begin() as connection:
        _post(
            connection,
            OPENED_ON,
            "opening_balance",
            "settings",
            1,
            books.opening_lines(-50_000),
            PRIYA,
        )
        _post(
            connection,
            ISSUED_ON,
            "issue_invoice",
            "invoice",
            INVOICE,
            books.issue_lines(100_000, 8_875, 108_875),
            ALEX,
        )
        voided = _post(
            connection,
            VOIDED_ON,
            "issue_invoice",
            "invoice",
            VOIDED_INVOICE,
            books.issue_lines(60_000, 0, 60_000),
            ALEX,
        )
        books.reverse(connection, voided, event="void_invoice", user=ALEX)
        _post(
            connection,
            PAID_ON,
            "record_payment",
            "payment",
            PAYMENT,
            books.payment_lines(40_000),
            PRIYA,
        )
        _post(
            connection,
            BILLED_ON,
            "add_bill",
            "bill",
            BILL,
            books.bill_lines("Software", 52_920),
            ALEX,
        )
        _post(
            connection,
            SETTLED_ON,
            "pay_bill",
            "bill",
            BILL,
            books.paid_lines(52_920),
            ALEX,
        )
        _post(
            connection,
            LATE_ON,
            "record_payment",
            "payment",
            LATE_PAYMENT,
            books.payment_lines(20_000),
            PRIYA,
        )
    yield test_engine
    test_engine.dispose()


def _reply(client, day: date | None = DAY) -> dict:
    query = "" if day is None else f"?day={day}"
    response = client.get(f"{ROUTE}{query}")
    assert response.status_code == 200, response.text
    return response.json()


def _figures(reply: dict) -> dict[str, int]:
    """Every figure the sheet carries, keyed by account — profit included."""
    return {
        row["account"]: row["balance_cents"] for row in reply["left"] + reply["right"]
    }


@pytest.mark.parametrize("day", [EARLIER, DAY, LATE_ON])
def test_every_figure_is_its_balance_in_the_books_on_that_day(client, engine, day):
    reply = _reply(client, day)
    figures = _figures(reply)

    with engine.connect() as connection:
        for account in SHEET_ACCOUNTS:
            assert (
                figures[account]
                == books.balance(connection, account, day)["balance_cents"]
            ), account
        # Profit is Revenue less the six expenses — the books' own rule,
        # read account by account out of the same books.
        profit = books.balance(connection, "revenue", day)["balance_cents"] - sum(
            books.balance(connection, account, day)["balance_cents"]
            for account in books.EXPENSE_ACCOUNTS.values()
        )
    assert figures["profit"] == profit


def test_the_two_sides_carry_their_accounts_in_order_and_total_each_other(
    client, engine
):
    reply = _reply(client)

    assert [row["account"] for row in reply["left"]] == ["cash", "receivable"]
    assert [row["account"] for row in reply["right"]] == [
        "payable",
        "tax_payable",
        "owners_equity",
        "profit",
    ]
    assert reply["left_total_cents"] == sum(
        row["balance_cents"] for row in reply["left"]
    )
    assert reply["right_total_cents"] == sum(
        row["balance_cents"] for row in reply["right"]
    )
    # The whole fixture, on every day it holds: the sides agree, so the
    # difference the page would name is zero (criterion 2).
    for day in (OPENED_ON, EARLIER, DAY, LATE_ON):
        later = _reply(client, day)
        assert later["difference_cents"] == 0, day
        assert later["left_total_cents"] == later["right_total_cents"], day


def test_profit_is_revenue_less_the_expenses_and_agrees_with_profit_and_loss(
    client, engine
):
    reply = _reply(client)
    profit = _figures(reply)["profit"]

    # The fixture's own arithmetic, worked out by hand once: 100,000 of
    # revenue against the one 52,920 software bill.
    assert profit == 47_080
    with engine.connect() as connection:
        figures = books.profit_and_loss(connection, OPENED_ON, DAY)
    assert profit == figures["totals"]["profit_cents"]


def test_a_books_at_a_loss_still_balances_with_profit_below_zero(client, engine):
    """More expenses than revenue: profit goes under, and the right side still
    totals the left (plan risk 5)."""
    with engine.begin() as connection:
        _post(
            connection,
            LOSS_BILLED_ON,
            "add_bill",
            "bill",
            LOSS_BILL,
            books.bill_lines("Contractors", 60_000),
            ALEX,
        )

    reply = _reply(client)

    # 100,000 of revenue against 112,920 of expenses.
    assert _figures(reply)["profit"] == -12_920
    assert reply["left_total_cents"] == reply["right_total_cents"]
    assert reply["difference_cents"] == 0


def test_a_negative_opening_balance_reads_cash_negative(client, engine):
    figures = _figures(_reply(client))

    # The overdraft's pair credited Cash 50,000, a payment took 40,000 back
    # and settling the bill took 52,920 more: Cash stands below zero, and
    # Owner's equity carries the other side of the overdraft.
    assert figures["cash"] == -62_920
    assert figures["cash"] < 0
    assert figures["owners_equity"] == -50_000


def test_a_void_and_a_payment_after_the_day_are_counted_as_the_books_count_them(
    client, engine
):
    earlier = _figures(_reply(client, EARLIER))
    at_day = _figures(_reply(client, DAY))
    after = _figures(_reply(client, LATE_ON))

    # The voided invoice's issue and its reversal net to nothing on every day,
    # so Receivable never carries its 60,000...
    assert earlier["receivable"] == 108_875
    # ...the payment before the day is counted...
    assert at_day["receivable"] == 68_875
    # ...and the one after it is not, until that day is read.
    assert after["receivable"] == 48_875
    assert at_day["receivable"] - after["receivable"] == 20_000


def test_no_day_means_today_and_a_later_day_is_read_as_today(client, engine):
    # The clock at call time: a run that crosses midnight must not read its
    # own earlier answer as the later day (AGENTS, dates).
    today = date.today()
    default = client.get(ROUTE).json()
    explicit = _reply(client, today)
    assert default == explicit
    assert default["day"] == today.isoformat()

    # A reader whose local day runs ahead of this clock sends tomorrow, and is
    # read, not refused: the reply names the day the figures were read for, so
    # the page shows that day's books (accounting decision 26).
    later = _reply(client, today + timedelta(days=1))
    assert later["day"] == today.isoformat()
    assert later == default


def test_a_malformed_day_is_refused(client, engine):
    response = client.get(f"{ROUTE}?day=not-a-date")
    assert response.status_code == 422


def test_the_reply_writes_nothing(client, engine):
    def counts():
        with engine.connect() as connection:
            return (
                connection.execute(
                    select(func.count()).select_from(db.journal_entries)
                ).scalar_one(),
                connection.execute(
                    select(func.count()).select_from(db.journal_lines)
                ).scalar_one(),
            )

    before = counts()
    _reply(client, EARLIER)
    _reply(client, DAY)
    client.get(ROUTE)
    assert counts() == before
