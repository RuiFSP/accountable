"""The three accounting routes: what they count, what they default to, and
what they refuse.

The books are posted straight into this test's own database on known days, so
every figure here is worked out from four entries and one reversal rather than
from whatever the clock says.
"""

from datetime import date, timedelta

import pytest
from app import auth, books, db
from app import months as month_buckets
from sqlalchemy import create_engine

ALEX = auth.TEAMMATES[0]["email"]
PRIYA = auth.TEAMMATES[1]["email"]

OPENED_ON = date(2025, 12, 1)
ISSUED_ON = date(2025, 12, 15)
PAID_ON = date(2026, 1, 10)
BILLED_ON = date(2026, 1, 20)
SETTLED_ON = date(2026, 2, 2)
TODAY = date.today()


@pytest.fixture()
def engine(tmp_path):
    """Four entries and one reversal, on days of their own.

    An opening pair posted and cleared again, so there is a reversal to read;
    an invoice issued; a payment against it; a bill added and then paid."""
    test_engine = create_engine(f"sqlite:///{tmp_path / 'accounting.db'}")
    db.metadata.create_all(test_engine)
    with test_engine.begin() as connection:
        opening = books.post(
            connection,
            entry_date=OPENED_ON,
            event="opening_balance",
            record_kind="settings",
            record_id=1,
            lines=books.opening_lines(2_500_000),
            user=PRIYA,
        )
        assert opening is not None
        books.reverse(connection, opening, event="opening_balance", user=PRIYA)
        books.post(
            connection,
            entry_date=ISSUED_ON,
            event="issue_invoice",
            record_kind="invoice",
            record_id=7,
            lines=books.issue_lines(100_000, 8_875, 108_875),
            user=ALEX,
        )
        books.post(
            connection,
            entry_date=PAID_ON,
            event="record_payment",
            record_kind="payment",
            record_id=3,
            lines=books.payment_lines(40_000),
            user=PRIYA,
        )
        books.post(
            connection,
            entry_date=BILLED_ON,
            event="add_bill",
            record_kind="bill",
            record_id=9,
            lines=books.bill_lines("Software", 52_920),
            user=ALEX,
        )
        books.post(
            connection,
            entry_date=SETTLED_ON,
            event="pay_bill",
            record_kind="bill",
            record_id=9,
            lines=books.paid_lines(52_920),
            user=ALEX,
        )
    yield test_engine
    test_engine.dispose()


def test_a_balance_counts_the_day_itself_and_reads_in_its_own_direction(client, engine):
    # The issue, then the day the payment lands on counted as well.
    assert client.get(
        "/api/accounting/balance?account=receivable&on=2026-01-09"
    ).json() == {
        "account": "receivable",
        "on": "2026-01-09",
        "debit_cents": 108_875,
        "credit_cents": 0,
        "balance_cents": 108_875,
    }
    assert client.get(
        "/api/accounting/balance?account=receivable&on=2026-01-10"
    ).json() == {
        "account": "receivable",
        "on": "2026-01-10",
        "debit_cents": 108_875,
        "credit_cents": 40_000,
        "balance_cents": 68_875,
    }

    # A credit-nature account reads credits less debits...
    before_paying = client.get(
        "/api/accounting/balance?account=payable&on=2026-01-31"
    ).json()
    assert before_paying["debit_cents"] == 0
    assert before_paying["credit_cents"] == 52_920
    assert before_paying["balance_cents"] == 52_920
    settled = client.get("/api/accounting/balance?account=payable&on=2026-02-28").json()
    assert settled["balance_cents"] == 0

    # ...and a debit-nature one reads debits less credits, negatives and all.
    # The opening pair cancelled itself out of the balance but not out of the
    # two sums, which count every line ever written.
    cash = client.get("/api/accounting/balance?account=cash&on=2026-02-28").json()
    assert (cash["debit_cents"], cash["credit_cents"]) == (2_540_000, 2_552_920)
    assert cash["balance_cents"] == -12_920


def test_a_balance_defaults_to_today(client, engine):
    future = TODAY + timedelta(days=3)
    with engine.begin() as connection:
        books.post(
            connection,
            entry_date=future,
            event="record_payment",
            record_kind="payment",
            record_id=99,
            lines=books.payment_lines(9_999),
            user=ALEX,
        )

    default = client.get("/api/accounting/balance?account=receivable").json()

    # Today's own balance, with nothing from the days still to come...
    assert default["on"] == TODAY.isoformat()
    assert default["debit_cents"] == 108_875
    assert default["credit_cents"] == 40_000
    assert default["balance_cents"] == 68_875

    # ...and the day asked for counts that day's own entry.
    later = client.get(
        f"/api/accounting/balance?account=receivable&on={future.isoformat()}"
    ).json()
    assert later["on"] == future.isoformat()
    assert later["balance_cents"] == 68_875 - 9_999


def test_an_unknown_account_is_refused_on_every_route(client, engine):
    for path in ("balance", "months", "entries"):
        response = client.get(f"/api/accounting/{path}?account=bank")
        assert response.status_code == 400, path
        assert response.json() == {"detail": 'Unknown account "bank".'}


def test_month_totals_run_calendar_month_by_calendar_month_with_the_running_balance(
    client, engine
):
    months = client.get(
        "/api/accounting/months?account=receivable&from=2025-12-01&to=2026-02-28"
    ).json()

    assert months["account"] == "receivable"
    assert months["from"] == "2025-12-01"
    assert months["to"] == "2026-02-28"
    assert [month["month"] for month in months["months"]] == [
        "2025-12",
        "2026-01",
        "2026-02",
    ]
    # Each month's own lines, and the balance at its end counting every entry
    # up to then — the opening pair netted away, the issue standing behind it.
    assert months["months"][0] == {
        "month": "2025-12",
        "debit_cents": 108_875,
        "credit_cents": 0,
        "balance_cents": 108_875,
    }
    assert months["months"][1] == {
        "month": "2026-01",
        "debit_cents": 0,
        "credit_cents": 40_000,
        "balance_cents": 68_875,
    }
    assert months["months"][2] == {
        "month": "2026-02",
        "debit_cents": 0,
        "credit_cents": 0,
        "balance_cents": 68_875,
    }


def test_the_running_balance_counts_entries_before_the_range(client, engine):
    months = client.get(
        "/api/accounting/months?account=receivable&from=2026-01-01&to=2026-02-28"
    ).json()

    assert [month["month"] for month in months["months"]] == [
        "2026-01",
        "2026-02",
    ]
    # January holds no debit of its own, but what December posted counts
    # towards the balance at its end.
    assert months["months"][0]["debit_cents"] == 0
    assert months["months"][0]["credit_cents"] == 40_000
    assert months["months"][0]["balance_cents"] == 68_875


def test_the_defaults_cover_the_last_twelve_months(client, engine):
    reply = client.get("/api/accounting/months?account=cash").json()

    today = date.today()
    starts = month_buckets.last_month_starts(today)
    assert reply["from"] == starts[0].isoformat()
    assert reply["to"] == month_buckets.month_end(today).isoformat()
    assert len(reply["months"]) == 12
    assert [month["month"] for month in reply["months"]] == [
        month_buckets.month_key(start) for start in starts
    ]


def test_a_from_date_after_the_to_date_is_refused(client, engine):
    for path in ("months", "entries"):
        response = client.get(
            f"/api/accounting/{path}?account=cash&from=2026-02-01&to=2026-01-01"
        )
        assert response.status_code == 400, path
        assert response.json() == {
            "detail": "The from date must be on or before the to date."
        }


def test_entries_carry_the_record_behind_them_and_are_ordered_and_filtered(
    client, engine
):
    reply = client.get(
        "/api/accounting/entries?account=receivable&from=2025-12-01&to=2026-01-31"
    ).json()

    assert reply["account"] == "receivable"
    assert reply["from"] == "2025-12-01"
    assert reply["to"] == "2026-01-31"
    assert reply["entries"] == [
        {
            "entry_id": reply["entries"][0]["entry_id"],
            "entry_date": "2025-12-15",
            "event": "issue_invoice",
            "record_kind": "invoice",
            "record_id": 7,
            "reverses_entry_id": None,
            "debit_cents": 108_875,
            "credit_cents": None,
            "created_by": ALEX,
        },
        {
            "entry_id": reply["entries"][1]["entry_id"],
            "entry_date": "2026-01-10",
            "event": "record_payment",
            "record_kind": "payment",
            "record_id": 3,
            "reverses_entry_id": None,
            "debit_cents": None,
            "credit_cents": 40_000,
            "created_by": PRIYA,
        },
    ]
    # Ordered by date, and the range keeps the later line out.
    assert reply["entries"][0]["entry_date"] < reply["entries"][1]["entry_date"]
    narrowed = client.get(
        "/api/accounting/entries?account=receivable&from=2025-12-01&to=2025-12-31"
    ).json()
    assert [entry["event"] for entry in narrowed["entries"]] == ["issue_invoice"]


def test_a_reversal_entry_names_the_entry_it_cancels(client, engine):
    reply = client.get(
        "/api/accounting/entries?account=owners_equity&from=2025-12-01&to=2025-12-31"
    ).json()

    assert [entry["event"] for entry in reply["entries"]] == [
        "opening_balance",
        "opening_balance",
    ]
    posted, reversal = reply["entries"]
    assert posted["reverses_entry_id"] is None
    assert reversal["reverses_entry_id"] == posted["entry_id"]
    # Same day, same record, same person — and the id order is the order they
    # were written in.
    assert reversal["entry_date"] == posted["entry_date"] == "2025-12-01"
    assert reversal["record_kind"] == posted["record_kind"] == "settings"
    assert reversal["record_id"] == posted["record_id"] == 1
    assert reversal["created_by"] == posted["created_by"] == PRIYA
    assert reversal["entry_id"] > posted["entry_id"]
    # The mirror: Owner's equity credited where it was debited.
    assert (posted["debit_cents"], posted["credit_cents"]) == (None, 2_500_000)
    assert (reversal["debit_cents"], reversal["credit_cents"]) == (2_500_000, None)
