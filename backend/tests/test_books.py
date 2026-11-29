"""Every event's entries, the reversals that undo them, and the four checks
after each kind of change.

Each case runs on this test's own database and reads the books straight out of
it, so what is asserted is what the write posted: the legs, the dates, the
event, the record and the person, and every case ends with the four checks
from ``test_books_checks.py``.
"""

from datetime import UTC, date, datetime, timedelta
from threading import Barrier, Thread

import app.routes.bills as bills_route
import app.routes.company_settings as settings_route
import pytest
from app import auth, db
from app.main import app as local_app
from sqlalchemy import create_engine, select
from test_books_checks import (
    assert_every_entry_balances,
    assert_payable_equals_the_unpaid_bills,
    assert_receivable_equals_what_the_invoices_say_is_still_owed,
    assert_the_books_balance,
)

ALEX = auth.TEAMMATES[0]["email"]
ISSUED_ON = date(2026, 5, 4)
BILLED_ON = date(2026, 4, 2)
BILLED_AGAIN_ON = date(2026, 5, 6)
PAID_ON = date(2026, 4, 8)
PAID_AGAIN_ON = date(2026, 5, 9)
OPENED_ON = date(2026, 1, 1)
REOPENED_ON = date(2026, 2, 1)
TODAY = date.today()


@pytest.fixture()
def engine(tmp_path):
    test_engine = create_engine(f"sqlite:///{tmp_path / 'books.db'}")
    db.metadata.create_all(test_engine)
    with test_engine.begin() as connection:
        connection.execute(db.company_settings.insert().values(**_settings_row()))
    yield test_engine
    test_engine.dispose()


def _settings_row() -> dict:
    """A settings row of its own: 10% tax so an issue carries a tax leg, and
    no opening pair until a test asks for one."""
    return {
        "id": 1,
        "name": "Kestrel Industries",
        "tax_rate_thousandths": 10_000,
        "payment_terms_days": 30,
        "invoice_design": "classic",
        "accent_color": "#073B4C",
        "updated_by": ALEX,
        "updated_at": datetime.now(UTC).replace(tzinfo=None),
    }


def _organization(client, name: str = "Kestrel Industries") -> dict:
    response = client.post("/api/organizations", json={"name": name})
    assert response.status_code == 201, response.text
    return response.json()


def _won_deal(client, organization_id: int, value_cents: int = 100_000) -> dict:
    response = client.post(
        "/api/deals",
        json={
            "name": "Store rollout",
            "organization_id": organization_id,
            "stage": "Won",
            "value_cents": value_cents,
            "probability": 100,
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def _issue(client, value_cents: int = 100_000, issue_date: date = ISSUED_ON) -> dict:
    """A won deal, its invoice and the issue: one line for the whole value."""
    deal = _won_deal(client, _organization(client)["id"], value_cents)
    created = client.post("/api/invoices", json={"deal_id": deal["id"]})
    assert created.status_code == 201, created.text
    response = client.post(
        f"/api/invoices/{created.json()['id']}/issue",
        json={"issue_date": issue_date.isoformat()},
    )
    assert response.status_code == 200, response.text
    return response.json()


def _bill(client, organization_id: int, **overrides) -> dict:
    payload = {
        "organization_id": organization_id,
        "bill_number": "KS-001",
        "bill_date": BILLED_ON.isoformat(),
        "due_date": None,
        "category": "Software",
        "amount_cents": 49_000,
        "tax_cents": 3_920,
        "notes": None,
    }
    payload.update(overrides)
    response = client.post("/api/bills", json=payload)
    assert response.status_code == 201, response.text
    return response.json()


def _save_settings(client, **overrides) -> dict:
    payload = client.get("/api/settings").json()
    payload.update(overrides)
    response = client.put("/api/settings", json=payload)
    assert response.status_code == 200, response.text
    return response.json()


def _entries(connection, record_kind: str | None = None, record_id: int | None = None):
    """Every entry in the books, oldest first, optionally for one record."""
    stmt = db.journal_entries.select()
    if record_kind is not None:
        stmt = stmt.where(db.journal_entries.c.record_kind == record_kind)
    if record_id is not None:
        stmt = stmt.where(db.journal_entries.c.record_id == record_id)
    stmt = stmt.order_by(db.journal_entries.c.id)
    return [dict(row) for row in connection.execute(stmt).mappings()]


def _legs(connection, entry_id: int) -> set[tuple]:
    """One entry's lines as (account, debit, credit), the empty side None."""
    stmt = db.journal_lines.select().where(db.journal_lines.c.entry_id == entry_id)
    return {
        (row["account"], row["debit_cents"], row["credit_cents"])
        for row in connection.execute(stmt).mappings()
    }


def _net(connection) -> dict[str, int]:
    """Each account's balance across the whole books, without the zeros:
    debits less credits, so a credit-nature account reads negative."""
    totals: dict[str, int] = {}
    rows = connection.execute(
        select(
            db.journal_lines.c.account,
            db.journal_lines.c.debit_cents,
            db.journal_lines.c.credit_cents,
        )
    ).all()
    for account, debit, credit in rows:
        totals[account] = totals.get(account, 0) + (debit or 0) - (credit or 0)
    return {account: cents for account, cents in totals.items() if cents}


def _holds(engine) -> None:
    """The four checks, over this test's own database."""
    with engine.connect() as connection:
        assert_every_entry_balances(connection)
        assert_the_books_balance(connection)
        assert_receivable_equals_what_the_invoices_say_is_still_owed(connection)
        assert_payable_equals_the_unpaid_bills(connection)


def test_issuing_posts_receivable_against_revenue_and_tax_on_the_issue_date(
    client, engine
):
    invoice = _issue(client, value_cents=100_000, issue_date=ISSUED_ON)

    with engine.connect() as connection:
        [entry] = _entries(connection, "invoice", invoice["id"])
        assert entry["event"] == "issue_invoice"
        assert entry["entry_date"] == ISSUED_ON
        assert entry["created_by"] == ALEX
        assert entry["reverses_entry_id"] is None
        assert _legs(connection, entry["id"]) == {
            ("receivable", 110_000, None),
            ("revenue", None, 100_000),
            ("tax_payable", None, 10_000),
        }
        assert _net(connection) == {
            "receivable": 110_000,
            "revenue": -100_000,
            "tax_payable": -10_000,
        }
    _holds(engine)


def test_a_zero_tax_issue_writes_no_tax_leg(client, engine):
    _save_settings(client, tax_rate_thousandths=0)

    invoice = _issue(client, value_cents=100_000)

    with engine.connect() as connection:
        [entry] = _entries(connection, "invoice", invoice["id"])
        assert entry["event"] == "issue_invoice"
        assert _legs(connection, entry["id"]) == {
            ("receivable", 100_000, None),
            ("revenue", None, 100_000),
        }
    _holds(engine)


def test_voiding_mirrors_the_issue_entry_on_the_issue_date(client, engine):
    invoice = _issue(client, issue_date=ISSUED_ON)

    response = client.post(f"/api/invoices/{invoice['id']}/void")
    assert response.status_code == 200, response.text

    with engine.connect() as connection:
        issue, reversal = _entries(connection, "invoice", invoice["id"])
        assert (issue["event"], reversal["event"]) == (
            "issue_invoice",
            "void_invoice",
        )
        assert reversal["entry_date"] == issue["entry_date"] == ISSUED_ON
        assert reversal["reverses_entry_id"] == issue["id"]
        assert reversal["created_by"] == ALEX
        assert _legs(connection, reversal["id"]) == {
            ("receivable", None, 110_000),
            ("revenue", 100_000, None),
            ("tax_payable", 10_000, None),
        }
        # A voided invoice leaves nothing owed and nothing earned.
        assert _net(connection) == {}
    _holds(engine)


def test_a_payment_posts_cash_against_receivable_and_deleting_it_reverses(
    client, engine
):
    invoice = _issue(client)
    paid_on = TODAY - timedelta(days=5)
    recorded = client.post(
        f"/api/invoices/{invoice['id']}/payments",
        json={
            "paid_on": paid_on.isoformat(),
            "amount_cents": 50_000,
            "method": "card",
        },
    )
    assert recorded.status_code == 201, recorded.text

    with engine.connect() as connection:
        [payment] = [
            dict(row)
            for row in connection.execute(
                select(db.payments).where(db.payments.c.invoice_id == invoice["id"])
            ).mappings()
        ]
        [entry] = _entries(connection, "payment", payment["id"])
        assert entry["event"] == "record_payment"
        assert entry["entry_date"] == paid_on
        assert entry["created_by"] == ALEX
        assert _legs(connection, entry["id"]) == {
            ("cash", 50_000, None),
            ("receivable", None, 50_000),
        }

        deleted = client.delete(
            f"/api/invoices/{invoice['id']}/payments/{payment['id']}"
        )
        assert deleted.status_code == 200, deleted.text

        entries = _entries(connection, "payment", payment["id"])
        assert [row["event"] for row in entries] == [
            "record_payment",
            "delete_payment",
        ]
        posted, reversal = entries
        assert reversal["entry_date"] == posted["entry_date"] == paid_on
        assert reversal["reverses_entry_id"] == posted["id"]
        assert _legs(connection, reversal["id"]) == {
            ("cash", None, 50_000),
            ("receivable", 50_000, None),
        }
        # What came in and went back out leaves the invoice as it was.
        assert _net(connection) == {
            "receivable": 110_000,
            "revenue": -100_000,
            "tax_payable": -10_000,
        }
    _holds(engine)


def test_a_bill_posts_its_categorys_expense_and_payable_on_the_bill_date(
    client, engine
):
    organization = _organization(client)
    categories = {
        "Software": "expense_software",
        "Contractors": "expense_contractors",
        "Travel": "expense_travel",
        "Office": "expense_office",
        "Marketing": "expense_marketing",
        "Other": "expense_other",
    }

    for index, (category, account) in enumerate(categories.items()):
        bill = _bill(
            client,
            organization["id"],
            bill_number=f"KS-{index:03d}",
            category=category,
        )
        with engine.connect() as connection:
            [entry] = _entries(connection, "bill", bill["id"])
            assert entry["event"] == "add_bill"
            assert entry["entry_date"] == BILLED_ON
            assert entry["created_by"] == ALEX
            assert entry["reverses_entry_id"] is None
            assert _legs(connection, entry["id"]) == {
                # The total, tax included, against what we owe the supplier.
                (account, bill["total_cents"], None),
                ("payable", None, bill["total_cents"]),
            }
    with engine.connect() as connection:
        # Six bills, six entries, each expense account used exactly once.
        assert len(_entries(connection, "bill")) == 6
        assert set(_net(connection)) == {*categories.values(), "payable"}
    _holds(engine)


def test_editing_an_unpaid_bill_reverses_the_old_and_posts_the_new(client, engine):
    organization = _organization(client)
    bill = _bill(client, organization["id"])

    updated = client.put(
        f"/api/bills/{bill['id']}",
        json={
            "organization_id": organization["id"],
            "bill_number": bill["bill_number"],
            "bill_date": BILLED_AGAIN_ON.isoformat(),
            "due_date": bill["due_date"],
            "category": "Travel",
            "amount_cents": 64_000,
            "tax_cents": 5_120,
            "notes": bill["notes"],
        },
    )
    assert updated.status_code == 200, updated.text

    with engine.connect() as connection:
        entries = _entries(connection, "bill", bill["id"])
        assert [entry["event"] for entry in entries] == [
            "add_bill",
            "change_bill",
            "change_bill",
        ]
        old, reversal, replacement = entries
        assert reversal["entry_date"] == old["entry_date"] == BILLED_ON
        assert reversal["reverses_entry_id"] == old["id"]
        assert replacement["entry_date"] == BILLED_AGAIN_ON
        assert _legs(connection, old["id"]) == {
            ("expense_software", 52_920, None),
            ("payable", None, 52_920),
        }
        assert _legs(connection, reversal["id"]) == {
            ("expense_software", None, 52_920),
            ("payable", 52_920, None),
        }
        assert _legs(connection, replacement["id"]) == {
            ("expense_travel", 69_120, None),
            ("payable", None, 69_120),
        }
        # The old expense is cancelled and only the new one stands.
        assert _net(connection) == {"expense_travel": 69_120, "payable": -69_120}
    _holds(engine)


def test_editing_a_paid_bill_moves_both_of_its_entries(client, engine):
    organization = _organization(client)
    bill = _bill(client, organization["id"])
    paid = client.post(
        f"/api/bills/{bill['id']}/paid", json={"day": PAID_ON.isoformat()}
    )
    assert paid.status_code == 200, paid.text

    updated = client.put(
        f"/api/bills/{bill['id']}",
        json={
            "organization_id": organization["id"],
            "bill_number": bill["bill_number"],
            "bill_date": BILLED_AGAIN_ON.isoformat(),
            "due_date": bill["due_date"],
            "category": "Travel",
            "amount_cents": 64_000,
            "tax_cents": 5_120,
            "notes": bill["notes"],
        },
    )
    assert updated.status_code == 200, updated.text

    with engine.connect() as connection:
        entries = _entries(connection, "bill", bill["id"])
        assert [entry["event"] for entry in entries] == [
            "add_bill",
            "pay_bill",
            "change_bill",
            "change_bill",
            "change_bill",
            "pay_bill",
        ]
        billed, settled, old_reversal, new_bill, paid_reversal, new_paid = entries
        # The bill's entry moves to the new date...
        assert old_reversal["reverses_entry_id"] == billed["id"]
        assert old_reversal["entry_date"] == billed["entry_date"] == BILLED_ON
        assert new_bill["entry_date"] == BILLED_AGAIN_ON
        # ...and the cash entry keeps the day it was paid on, at the new total.
        assert paid_reversal["reverses_entry_id"] == settled["id"]
        assert paid_reversal["entry_date"] == settled["entry_date"] == PAID_ON
        assert new_paid["entry_date"] == PAID_ON
        assert _legs(connection, new_bill["id"]) == {
            ("expense_travel", 69_120, None),
            ("payable", None, 69_120),
        }
        assert _legs(connection, new_paid["id"]) == {
            ("payable", 69_120, None),
            ("cash", None, 69_120),
        }
        # A paid bill owes nothing, so Payable stands at nothing.
        assert _net(connection) == {"expense_travel": 69_120, "cash": -69_120}
    _holds(engine)


def test_deleting_reverses_what_stands_and_both_entries_while_paid(client, engine):
    organization = _organization(client)
    unpaid = _bill(client, organization["id"], bill_number="KS-UNPAID")
    paid = _bill(client, organization["id"], bill_number="KS-PAID")
    marked = client.post(
        f"/api/bills/{paid['id']}/paid", json={"day": PAID_ON.isoformat()}
    )
    assert marked.status_code == 200, marked.text

    for bill in (unpaid, paid):
        response = client.delete(f"/api/bills/{bill['id']}")
        assert response.status_code == 200, response.text

    with engine.connect() as connection:
        # The unpaid bill: its entry, then the reversal on the bill's own day.
        entries = _entries(connection, "bill", unpaid["id"])
        assert [entry["event"] for entry in entries] == ["add_bill", "delete_bill"]
        billed, cancelled = entries
        assert cancelled["entry_date"] == billed["entry_date"] == BILLED_ON
        assert cancelled["reverses_entry_id"] == billed["id"]

        # The paid bill: both entries reversed, each on its own day.
        entries = _entries(connection, "bill", paid["id"])
        assert [entry["event"] for entry in entries] == [
            "add_bill",
            "pay_bill",
            "delete_bill",
            "delete_bill",
        ]
        billed, settled, bill_reversal, paid_reversal = entries
        assert bill_reversal["reverses_entry_id"] == billed["id"]
        assert bill_reversal["entry_date"] == BILLED_ON
        assert paid_reversal["reverses_entry_id"] == settled["id"]
        assert paid_reversal["entry_date"] == PAID_ON
        # Nothing is owed and nothing spent: both bills are gone.
        assert _net(connection) == {}
    assert client.get("/api/bills").json() == []
    _holds(engine)


def test_marking_paid_posts_and_unpaid_reverses_the_cash_entry_on_the_paid_date(
    client, engine
):
    organization = _organization(client)
    bill = _bill(client, organization["id"])

    paid = client.post(
        f"/api/bills/{bill['id']}/paid", json={"day": PAID_ON.isoformat()}
    )
    assert paid.status_code == 200, paid.text
    with engine.connect() as connection:
        entries = _entries(connection, "bill", bill["id"])
        assert [entry["event"] for entry in entries] == ["add_bill", "pay_bill"]
        billed, entry = entries
        assert billed["event"] == "add_bill"
        assert entry["entry_date"] == PAID_ON
        assert entry["created_by"] == ALEX
        assert _legs(connection, entry["id"]) == {
            ("payable", 52_920, None),
            ("cash", None, 52_920),
        }
    _holds(engine)

    # Paying an unpaid bill again on the same day changes nothing.
    again = client.post(
        f"/api/bills/{bill['id']}/paid", json={"day": PAID_ON.isoformat()}
    )
    assert again.status_code == 200, again.text
    with engine.connect() as connection:
        assert len(_entries(connection, "bill", bill["id"])) == 2
    _holds(engine)

    unpaid = client.post(f"/api/bills/{bill['id']}/unpaid")
    assert unpaid.status_code == 200, unpaid.text
    with engine.connect() as connection:
        entries = _entries(connection, "bill", bill["id"])
        assert [entry["event"] for entry in entries] == [
            "add_bill",
            "pay_bill",
            "unpay_bill",
        ]
        billed, settled, reversal = entries
        assert reversal["entry_date"] == PAID_ON
        assert reversal["reverses_entry_id"] == settled["id"]
        assert billed["event"] == "add_bill"
        assert _legs(connection, reversal["id"]) == {
            ("payable", None, 52_920),
            ("cash", 52_920, None),
        }
    _holds(engine)

    # Unpaid again is a no-op.
    again = client.post(f"/api/bills/{bill['id']}/unpaid")
    assert again.status_code == 200, again.text
    with engine.connect() as connection:
        assert len(_entries(connection, "bill", bill["id"])) == 3
    _holds(engine)


def test_marking_an_already_paid_bill_paid_on_another_day_moves_its_cash_entry(
    client, engine
):
    organization = _organization(client)
    bill = _bill(client, organization["id"])
    for day in (PAID_ON, PAID_AGAIN_ON):
        response = client.post(
            f"/api/bills/{bill['id']}/paid", json={"day": day.isoformat()}
        )
        assert response.status_code == 200, response.text

    with engine.connect() as connection:
        entries = _entries(connection, "bill", bill["id"])
        assert [entry["event"] for entry in entries] == [
            "add_bill",
            "pay_bill",
            "change_bill",
            "pay_bill",
        ]
        billed, settled, reversal, moved = entries
        # Reversed on the old paid day, posted on the new one.
        assert reversal["reverses_entry_id"] == settled["id"]
        assert reversal["entry_date"] == PAID_ON
        assert moved["entry_date"] == PAID_AGAIN_ON
        assert _legs(connection, reversal["id"]) == {
            ("payable", None, 52_920),
            ("cash", 52_920, None),
        }
        assert _legs(connection, moved["id"]) == {
            ("payable", 52_920, None),
            ("cash", None, 52_920),
        }
        assert _net(connection)["cash"] == -52_920
        assert billed["event"] == "add_bill"
    _holds(engine)


def test_the_opening_balance_posts_cash_against_owners_equity_and_a_change_reposts(
    client, engine
):
    _save_settings(
        client,
        opening_balance_cents=1_000_000,
        opening_balance_date=OPENED_ON.isoformat(),
    )

    with engine.connect() as connection:
        [entry] = _entries(connection, "settings", 1)
        assert entry["event"] == "opening_balance"
        assert entry["entry_date"] == OPENED_ON
        assert entry["created_by"] == ALEX
        assert entry["reverses_entry_id"] is None
        assert _legs(connection, entry["id"]) == {
            ("cash", 1_000_000, None),
            ("owners_equity", None, 1_000_000),
        }
    _holds(engine)

    _save_settings(
        client,
        opening_balance_cents=2_000_000,
        opening_balance_date=REOPENED_ON.isoformat(),
    )

    with engine.connect() as connection:
        entries = _entries(connection, "settings", 1)
        assert [entry["event"] for entry in entries] == [
            "opening_balance",
            "opening_balance",
            "opening_balance",
        ]
        old, reversal, replacement = entries
        # Reversed on its own day, posted on the new one.
        assert reversal["reverses_entry_id"] == old["id"]
        assert reversal["entry_date"] == OPENED_ON
        assert replacement["entry_date"] == REOPENED_ON
        assert _legs(connection, replacement["id"]) == {
            ("cash", 2_000_000, None),
            ("owners_equity", None, 2_000_000),
        }
        assert _net(connection) == {"cash": 2_000_000, "owners_equity": -2_000_000}
    _holds(engine)


def test_clearing_the_opening_balance_only_reverses(client, engine):
    _save_settings(
        client,
        opening_balance_cents=1_000_000,
        opening_balance_date=OPENED_ON.isoformat(),
    )

    _save_settings(client, opening_balance_cents=None, opening_balance_date=None)

    with engine.connect() as connection:
        entries = _entries(connection, "settings", 1)
        assert [entry["event"] for entry in entries] == [
            "opening_balance",
            "opening_balance",
        ]
        posted, reversal = entries
        assert reversal["reverses_entry_id"] == posted["id"]
        assert reversal["entry_date"] == posted["entry_date"] == OPENED_ON
        assert _net(connection) == {}
        assert len(_entries(connection)) == 2
    _holds(engine)


def test_a_negative_opening_balance_swaps_the_legs_and_a_zero_one_posts_nothing(
    client, engine
):
    # A pair of nothing at all posts nothing, however the save is made.
    _save_settings(
        client, opening_balance_cents=0, opening_balance_date=OPENED_ON.isoformat()
    )
    with engine.connect() as connection:
        assert _entries(connection) == []
    _holds(engine)

    # An overdraft debits Owner's equity and credits Cash: no negative line.
    _save_settings(
        client,
        opening_balance_cents=-500_000,
        opening_balance_date=OPENED_ON.isoformat(),
    )
    with engine.connect() as connection:
        [entry] = _entries(connection, "settings", 1)
        assert _legs(connection, entry["id"]) == {
            ("owners_equity", 500_000, None),
            ("cash", None, 500_000),
        }
    _holds(engine)

    # Back to nothing: the overdraft is reversed and nothing replaces it.
    _save_settings(
        client, opening_balance_cents=0, opening_balance_date=REOPENED_ON.isoformat()
    )
    with engine.connect() as connection:
        entries = _entries(connection, "settings", 1)
        assert [entry["event"] for entry in entries] == [
            "opening_balance",
            "opening_balance",
        ]
        assert entries[1]["reverses_entry_id"] == entries[0]["id"]
        assert _net(connection) == {}
    _holds(engine)


def test_a_settings_save_that_changes_nothing_posts_nothing(client, engine):
    _save_settings(client)
    _save_settings(client, name="Kestrel and Co")

    with engine.connect() as connection:
        # Neither the unchanged pair nor a moved name wrote an entry.
        assert _entries(connection) == []
    _holds(engine)


def test_a_bill_saved_with_its_exact_values_posts_nothing(client, engine):
    organization = _organization(client)
    bill = _bill(client, organization["id"])

    response = client.put(
        f"/api/bills/{bill['id']}",
        json={
            "organization_id": bill["organization_id"],
            "bill_number": bill["bill_number"],
            "bill_date": bill["bill_date"],
            "due_date": bill["due_date"],
            "category": bill["category"],
            "amount_cents": bill["amount_cents"],
            "tax_cents": bill["tax_cents"],
            "notes": bill["notes"],
        },
    )
    assert response.status_code == 200, response.text

    with engine.connect() as connection:
        entries = _entries(connection, "bill", bill["id"])
        assert [entry["event"] for entry in entries] == ["add_bill"]
        assert response.json()["updated_by"] == ALEX
    _holds(engine)


def test_a_refused_payment_posts_nothing(client, engine):
    invoice = _issue(client, value_cents=100_000)

    refused = client.post(
        f"/api/invoices/{invoice['id']}/payments",
        json={
            "paid_on": TODAY.isoformat(),
            "amount_cents": 200_000,
            "method": "card",
        },
    )
    assert refused.status_code == 400

    with engine.connect() as connection:
        # The issue posted; the payment the API refused posted nothing.
        assert [entry["event"] for entry in _entries(connection)] == ["issue_invoice"]
        assert _entries(connection, "payment") == []
    _holds(engine)


def _meet_at_the_lock(monkeypatch, module, name: str) -> None:
    """Stop two requests just before they take the same row's lock.

    The barrier sits inside the route, before the lock, so neither request
    holds anything while it waits: they then race for the row and the one
    that loses reads the winner's committed state — which is exactly what the
    tests below are about. The timeout turns a request that never arrives
    into a failure rather than a hang.
    """
    barrier = Barrier(2)
    original = getattr(module, name)

    def wait_then_lock(*args):
        barrier.wait(timeout=30)
        return original(*args)

    monkeypatch.setattr(module, name, wait_then_lock)


def _together(**calls) -> dict[str, int]:
    """Run each callable on its own thread, all started at once, and give
    back each one's status code under the name it was given."""
    codes: dict[str, int] = {}

    def run(name, call):
        codes[name] = call().status_code

    threads = [Thread(target=run, args=args) for args in calls.items()]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    return codes


def _edited(bill: dict) -> dict:
    """The same bill saved with a new date, category and amount."""
    return {
        "organization_id": bill["organization_id"],
        "bill_number": bill["bill_number"],
        "bill_date": BILLED_AGAIN_ON.isoformat(),
        "due_date": bill["due_date"],
        "category": "Travel",
        "amount_cents": 64_000,
        "tax_cents": 5_120,
        "notes": bill["notes"],
    }


def test_marking_paid_twice_at_once_posts_one_entry(
    engine, client, client_for, sign_in_as, monkeypatch
):
    """The two requests take turns: the second reads the row the first wrote,
    finds the bill already paid and posts nothing, so one payment is one
    entry rather than two."""
    organization = _organization(client)
    bill = _bill(client, organization["id"])
    _meet_at_the_lock(monkeypatch, bills_route, "_locked_bill")

    def pay():
        local = client_for(local_app, sign_in_as())
        return local.post(
            f"/api/bills/{bill['id']}/paid", json={"day": PAID_ON.isoformat()}
        )

    codes = _together(first=pay, second=pay)

    assert codes == {"first": 200, "second": 200}
    with engine.connect() as connection:
        assert [
            entry["event"] for entry in _entries(connection, "bill", bill["id"])
        ] == ["add_bill", "pay_bill"]
    _holds(engine)


def test_marking_unpaid_twice_at_once_reverses_once(
    engine, client, client_for, sign_in_as, monkeypatch
):
    """One reversal, not two: reversing the same entry twice would leave the
    books with a credit that nothing balances."""
    organization = _organization(client)
    bill = _bill(client, organization["id"])
    paid = client.post(
        f"/api/bills/{bill['id']}/paid", json={"day": PAID_ON.isoformat()}
    )
    assert paid.status_code == 200, paid.text
    _meet_at_the_lock(monkeypatch, bills_route, "_locked_bill")

    def unpaid():
        local = client_for(local_app, sign_in_as())
        return local.post(f"/api/bills/{bill['id']}/unpaid")

    codes = _together(first=unpaid, second=unpaid)

    assert codes == {"first": 200, "second": 200}
    with engine.connect() as connection:
        assert [
            entry["event"] for entry in _entries(connection, "bill", bill["id"])
        ] == ["add_bill", "pay_bill", "unpay_bill"]
    _holds(engine)


def test_editing_a_bill_while_it_is_being_paid_moves_both_entries(
    engine, client, client_for, sign_in_as, monkeypatch
):
    """Whichever wins, the cash entry ends at the edited total: the edit sees
    the paid bill and moves its cash entry, or the payment sees the edited
    bill and takes its new amount. Deciding from a read taken before the lock
    would leave Payable at one figure and the records at another."""
    organization = _organization(client)
    bill = _bill(client, organization["id"])
    _meet_at_the_lock(monkeypatch, bills_route, "_locked_bill")

    def edit():
        local = client_for(local_app, sign_in_as())
        return local.put(f"/api/bills/{bill['id']}", json=_edited(bill))

    def pay():
        local = client_for(local_app, sign_in_as())
        return local.post(
            f"/api/bills/{bill['id']}/paid", json={"day": PAID_ON.isoformat()}
        )

    codes = _together(edit=edit, pay=pay)

    assert codes == {"edit": 200, "pay": 200}
    with engine.connect() as connection:
        # The old expense cancelled, the new one standing, and one cash line
        # at the same amount — never the new expense against the old cash.
        assert _net(connection) == {"expense_travel": 69_120, "cash": -69_120}
    _holds(engine)


def test_deleting_a_bill_while_it_is_being_paid_leaves_no_entry_behind(
    engine, client, client_for, sign_in_as, monkeypatch
):
    """Delete first and the payment finds no bill to post against; payment
    first and the delete takes both entries with it. A pay entry outliving
    its bill would leave Payable holding money nothing owes."""
    organization = _organization(client)
    bill = _bill(client, organization["id"])
    _meet_at_the_lock(monkeypatch, bills_route, "_locked_bill")

    def delete():
        local = client_for(local_app, sign_in_as())
        return local.delete(f"/api/bills/{bill['id']}")

    def pay():
        local = client_for(local_app, sign_in_as())
        return local.post(
            f"/api/bills/{bill['id']}/paid", json={"day": PAID_ON.isoformat()}
        )

    codes = _together(delete=delete, pay=pay)

    assert codes["delete"] == 200
    assert codes["pay"] in (200, 404)
    assert client.get("/api/bills").json() == []
    with engine.connect() as connection:
        events = [entry["event"] for entry in _entries(connection, "bill", bill["id"])]
    assert events in (
        ["add_bill", "delete_bill"],
        ["add_bill", "pay_bill", "delete_bill", "delete_bill"],
    )
    _holds(engine)


def test_saving_the_opening_pair_twice_at_once_posts_one_entry(
    engine, client, client_for, sign_in_as, monkeypatch
):
    """One pair, one entry. The four checks cannot see a double post here —
    cash and Owner's equity are not among them — so this asserts the entry
    itself: the second save reads the row the first wrote and finds the pair
    already standing."""
    _meet_at_the_lock(monkeypatch, settings_route, "_locked_settings")

    def save():
        local = client_for(local_app, sign_in_as())
        payload = local.get("/api/settings").json()
        payload.update(
            opening_balance_cents=1_000_000,
            opening_balance_date=OPENED_ON.isoformat(),
        )
        return local.put("/api/settings", json=payload)

    codes = _together(first=save, second=save)

    assert codes == {"first": 200, "second": 200}
    with engine.connect() as connection:
        entries = _entries(connection, "settings", 1)
        assert [entry["event"] for entry in entries] == ["opening_balance"]
        assert _legs(connection, entries[0]["id"]) == {
            ("cash", 1_000_000, None),
            ("owners_equity", None, 1_000_000),
        }
    _holds(engine)
