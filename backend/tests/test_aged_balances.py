"""The aged balances route: what each organization owes, in which of the five
buckets, on a chosen day.

Every date here is fixed — the chosen day is a date on the calendar, not the
clock's — so a bucket boundary is proved rather than remembered, and the
totals are read back against `books.balance` on the same day, because the
whole page stands on the rows adding up to Receivable and Payable
(accounting decision 23).
"""

from datetime import date, timedelta

import pytest
from app import auth, books, db, invoice_state
from sqlalchemy import create_engine, func, select

ALEX = auth.TEAMMATES[0]["email"]
PRIYA = auth.TEAMMATES[1]["email"]

ROUTE = "/api/accounting/aged-balances"
DAY = date(2026, 6, 15)

# The boundary walk: due on the chosen day, then 1, 30, 31, 60, 61, 90 and 91
# days past it — one organization per boundary so the bucket each lands in can
# be read off its own row.
BOUNDARY_INVOICES = [
    ("Haven Ltd", 91, "over 90", 8_000),
    ("Granite Works", 90, "61 to 90", 7_000),
    ("Fairhaven Ltd", 61, "61 to 90", 6_000),
    ("Everline Co", 60, "31 to 60", 5_000),
    ("Driftwood Ltd", 31, "31 to 60", 4_000),
    ("Cobalt Retail", 30, "1 to 30", 3_000),
    ("Beacon Foods", 1, "1 to 30", 2_000),
    ("Anchor Traders", 0, "not yet due", 1_000),
]

BOUNDARY_BILLS = [
    ("Alder Partners", 91, "over 90", 8_000),
    ("Bramble Ltd", 90, "61 to 90", 7_000),
    ("Cedarline Ltd", 61, "61 to 90", 6_000),
    ("Dovetail Ltd", 60, "31 to 60", 5_000),
    ("Elmfield Ltd", 31, "31 to 60", 4_000),
    ("Fernway Ltd", 30, "1 to 30", 3_000),
    ("Glacier Ltd", 1, "1 to 30", 2_000),
    ("Harbour Ltd", 0, "not yet due", 1_000),
]

# Every organization behind the fixture's records, so a row can be found by
# its name: nineteen customers and thirteen suppliers.
ORG_IDS = {
    name: 100 + index
    for index, name in enumerate(
        [
            *[name for name, *_ in BOUNDARY_INVOICES],
            "Ivy Systems",
            "Northwind Traders",
            "Oakfield Group",
            "Fenwick Ltd",
            "Marlow Ltd",
            "Juniper Labs",
            "Tamarisk Ltd",
            "Pinecrest Ltd",
            "Quarry Lane",
            "Glenhaven Ltd",
            "Rowan Ltd",
            "Sable Studio",
            *[name for name, *_ in BOUNDARY_BILLS],
            "Mistral Supplies",
            "Ivyline Ltd",
            "Kilnworks Ltd",
            "Lakeside Supply",
            "Moorland Ltd",
        ]
    )
}


def _days(days: int) -> date:
    return DAY + timedelta(days=days)


def _invoice(
    connection,
    invoice_id: int,
    name: str,
    issued: date,
    due: date | None,
    total_cents: int,
    paid: tuple = (),
    organization: int | None = None,
) -> None:
    """An issued invoice and the entry it posts, with any payments against it.
    `organization` stands in for the id behind `name` when two organizations
    share one name and only the id tells them apart."""
    organization_id = organization if organization is not None else ORG_IDS[name]
    connection.execute(
        db.invoices.insert().values(
            id=invoice_id,
            number=f"INV-{invoice_id}",
            deal_id=1000 + invoice_id,
            organization_id=organization_id,
            status="issued",
            issue_date=issued,
            due_date=due,
            subtotal_cents=total_cents,
            tax_cents=0,
            total_cents=total_cents,
            created_by=ALEX,
            updated_by=ALEX,
        )
    )
    books.post(
        connection,
        entry_date=issued,
        event="issue_invoice",
        record_kind="invoice",
        record_id=invoice_id,
        lines=books.issue_lines(total_cents, 0, total_cents),
        user=ALEX,
    )
    for payment_id, on, amount in paid:
        _payment(connection, payment_id, invoice_id, on, amount)


def _payment(
    connection, payment_id: int, invoice_id: int, on: date, amount_cents: int
) -> None:
    connection.execute(
        db.payments.insert().values(
            id=payment_id,
            invoice_id=invoice_id,
            paid_on=on,
            amount_cents=amount_cents,
            method="bank_transfer",
            created_by=PRIYA,
        )
    )
    books.post(
        connection,
        entry_date=on,
        event="record_payment",
        record_kind="payment",
        record_id=payment_id,
        lines=books.payment_lines(amount_cents),
        user=PRIYA,
    )


def _bill(
    connection, bill_id: int, name: str, due: date, total_cents: int, paid=None
) -> None:
    """A supplier bill dated thirty days before it falls due, and the entry it
    posts, paid on a chosen day when it is."""
    billed = due - timedelta(days=30)
    connection.execute(
        db.bills.insert().values(
            id=bill_id,
            organization_id=ORG_IDS[name],
            bill_number=f"BILL-{bill_id}",
            bill_date=billed,
            due_date=due,
            category="Software",
            amount_cents=total_cents,
            tax_cents=0,
            total_cents=total_cents,
            created_by=ALEX,
            updated_by=ALEX,
        )
    )
    books.post(
        connection,
        entry_date=billed,
        event="add_bill",
        record_kind="bill",
        record_id=bill_id,
        lines=books.bill_lines("Software", total_cents),
        user=ALEX,
    )
    if paid is not None:
        books.post(
            connection,
            entry_date=paid,
            event="pay_bill",
            record_kind="bill",
            record_id=bill_id,
            lines=books.paid_lines(total_cents),
            user=ALEX,
        )


def _void_invoice(connection, invoice_id: int) -> None:
    """Voiding cancels the issue on the issue's own day, so the group nets out
    of every day at all."""
    entry = books.standing_entry(connection, "invoice", invoice_id, ("issue_invoice",))
    assert entry is not None
    books.reverse(connection, entry, event="void_invoice", user=ALEX)
    connection.execute(
        db.invoices.update().where(db.invoices.c.id == invoice_id).values(status="void")
    )


def _delete_payment(connection, payment_id: int) -> None:
    """Deleting a payment reverses its entry and takes the row away, so the
    original and the reversal fall back to the payment's own key and pair."""
    entry = books.standing_entry(connection, "payment", payment_id, ("record_payment",))
    assert entry is not None
    books.reverse(connection, entry, event="delete_payment", user=PRIYA)
    connection.execute(db.payments.delete().where(db.payments.c.id == payment_id))


def _delete_bill(connection, bill_id: int) -> None:
    entry = books.standing_entry(connection, "bill", bill_id, ("add_bill",))
    assert entry is not None
    books.reverse(connection, entry, event="delete_bill", user=ALEX)
    connection.execute(db.bills.delete().where(db.bills.c.id == bill_id))


def _redate_bill(connection, bill_id: int, total_cents: int) -> None:
    """Move the bill's dates past the chosen day the way an edit does: cancel
    the entry it posted on its own day and post the new one on the new one."""
    entry = books.standing_entry(connection, "bill", bill_id, ("add_bill",))
    assert entry is not None
    books.reverse(connection, entry, event="change_bill", user=ALEX)
    billed = _days(10)
    connection.execute(
        db.bills.update()
        .where(db.bills.c.id == bill_id)
        .values(bill_date=billed, due_date=billed + timedelta(days=30))
    )
    books.post(
        connection,
        entry_date=billed,
        event="change_bill",
        record_kind="bill",
        record_id=bill_id,
        lines=books.bill_lines("Software", total_cents),
        user=ALEX,
    )


def _seed_books(connection) -> None:
    """The fixture's books on fixed days: the boundary walk, a part payment, a
    payment after the day, a void, a deleted payment, a deleted bill, a bill
    re-dated past the day, a fully paid invoice and a draft — every shape the
    route has to read."""
    for name, identifier in ORG_IDS.items():
        connection.execute(db.organizations.insert().values(id=identifier, name=name))

    for index, (name, days, _bucket, cents) in enumerate(BOUNDARY_INVOICES):
        _invoice(
            connection,
            500 + index,
            name,
            _days(-(days + 30)),
            _days(-days),
            cents,
        )
    for index, (name, days, _bucket, cents) in enumerate(BOUNDARY_BILLS):
        _bill(connection, 700 + index, name, _days(-days), cents)

    # An item of no due date is not yet due.
    _invoice(connection, 508, "Ivy Systems", _days(-45), None, 9_000)
    # Issued 40 days back and due 10 days back: 1 to 30, at its full balance,
    # beside a second, older invoice on the same organization.
    _invoice(
        connection,
        510,
        "Northwind Traders",
        _days(-40),
        _days(-10),
        108_875,
    )
    _invoice(connection, 511, "Northwind Traders", _days(-90), _days(-60), 40_000)
    # Part paid before the day: the bucket holds what is still owed.
    _invoice(
        connection,
        512,
        "Oakfield Group",
        _days(-80),
        _days(-70),
        100_000,
        paid=((900, _days(-20), 40_000),),
    )
    # The overdue tie: both sixty days past, the larger total first.
    _invoice(connection, 513, "Fenwick Ltd", _days(-100), _days(-60), 9_000)
    # The total tie: both thirty days past and the same total, the name decides.
    _invoice(connection, 514, "Marlow Ltd", _days(-70), _days(-30), 3_000)
    # Not yet due only: the sooner of the two ranks first, so the last row holds
    # the money furthest away.
    _invoice(connection, 515, "Juniper Labs", _days(-25), _days(5), 10_000)
    _invoice(connection, 516, "Tamarisk Ltd", _days(-20), _days(40), 10_000)
    # Voided: the group nets out and the organization has no row.
    _invoice(connection, 517, "Pinecrest Ltd", _days(-60), _days(-30), 45_000)
    _void_invoice(connection, 517)
    # The payment was deleted, so its original and its reversal pair up and the
    # invoice stands at its full balance again.
    _invoice(
        connection,
        518,
        "Quarry Lane",
        _days(-50),
        _days(-20),
        100_000,
        paid=((901, _days(-25), 30_000),),
    )
    _delete_payment(connection, 901)
    # Paid after the day: the full balance stands as of it; paid before: the
    # balance is what is still owed; paid in full: no row at all.
    _invoice(
        connection,
        519,
        "Glenhaven Ltd",
        _days(-60),
        _days(-30),
        60_000,
        paid=((902, _days(2), 25_000),),
    )
    _invoice(
        connection,
        520,
        "Rowan Ltd",
        _days(-70),
        _days(-40),
        20_000,
        paid=((903, _days(-10), 20_000),),
    )
    connection.execute(
        db.invoices.insert().values(
            id=521,
            number=None,
            deal_id=1521,
            organization_id=ORG_IDS["Sable Studio"],
            status="draft",
            subtotal_cents=25_000,
            created_by=ALEX,
            updated_by=ALEX,
        )
    )

    # Paid after the day still owed as of it, paid before it in no row,
    # deleted out of the books, and re-dated past it.
    _bill(connection, 708, "Mistral Supplies", _days(5), 10_000)
    _bill(connection, 710, "Ivyline Ltd", _days(-40), 14_000, paid=_days(3))
    _bill(connection, 711, "Kilnworks Ltd", _days(-40), 12_000, paid=_days(-5))
    _bill(connection, 712, "Lakeside Supply", _days(-40), 15_000)
    _redate_bill(connection, 712, 15_000)
    _bill(connection, 713, "Moorland Ltd", _days(-40), 16_000)
    _delete_bill(connection, 713)


@pytest.fixture()
def engine(tmp_path):
    """The fixture's own books, on days of their own rather than the clock's."""
    test_engine = create_engine(f"sqlite:///{tmp_path / 'aged-balances.db'}")
    db.metadata.create_all(test_engine)
    with test_engine.begin() as connection:
        _seed_books(connection)
    yield test_engine
    test_engine.dispose()


def _reply(client, side: str = "customers", day: date | None = DAY) -> dict:
    query = f"?side={side}" if day is None else f"?side={side}&day={day}"
    response = client.get(f"{ROUTE}{query}")
    assert response.status_code == 200, response.text
    return response.json()


def _names(reply: dict) -> list[str]:
    return [row["organization"] for row in reply["rows"]]


def _row(reply: dict, organization: str) -> dict:
    matches = [row for row in reply["rows"] if row["organization"] == organization]
    assert matches, f"no row for {organization}"
    return matches[0]


def _cents(row: dict, bucket: str) -> int:
    return next(part["cents"] for part in row["buckets"] if part["bucket"] == bucket)


def _filled(row: dict) -> list[dict]:
    return [part for part in row["buckets"] if part["cents"]]


def test_an_invoice_is_bucketed_by_what_is_still_owed(client, engine):
    reply = _reply(client)

    # Issued 40 days back, due 10 days back: 1 to 30, at its full balance.
    northwind = _row(reply, "Northwind Traders")
    recent = [
        doc
        for doc in northwind["documents"]
        if doc["due_date"] == _days(-10).isoformat()
    ]
    assert len(recent) == 1
    assert recent[0]["balance_cents"] == 108_875
    assert _cents(northwind, "1 to 30") == 108_875

    # A part-paid invoice is bucketed by what is still owed, not its total.
    oakfield = _row(reply, "Oakfield Group")
    assert oakfield["total_cents"] == 60_000
    assert _filled(oakfield) == [{"bucket": "61 to 90", "cents": 60_000}]


def test_the_boundary_days_each_land_in_their_own_bucket(client, engine):
    customers = _reply(client)
    for name, _days_past, bucket, cents in BOUNDARY_INVOICES:
        assert _filled(_row(customers, name)) == [{"bucket": bucket, "cents": cents}], (
            name
        )
    # An item with no due date is not yet due.
    assert _filled(_row(customers, "Ivy Systems")) == [
        {"bucket": "not yet due", "cents": 9_000}
    ]

    suppliers = _reply(client, side="suppliers")
    for name, _days_past, bucket, cents in BOUNDARY_BILLS:
        assert _filled(_row(suppliers, name)) == [{"bucket": bucket, "cents": cents}], (
            name
        )


def test_a_payment_after_the_day_leaves_the_full_balance_and_one_before_reduces_it(
    client, engine
):
    at_day = _reply(client)
    # Paid two days after the chosen day: the invoice owes everything as of it.
    assert _row(at_day, "Glenhaven Ltd")["total_cents"] == 60_000
    # Paid twenty days before it: only what is still owed stands.
    assert _row(at_day, "Oakfield Group")["total_cents"] == 60_000

    later = _reply(client, day=_days(15))
    assert _row(later, "Glenhaven Ltd")["total_cents"] == 35_000
    assert _row(later, "Oakfield Group")["total_cents"] == 60_000


def test_a_bill_paid_after_the_day_is_still_owed_and_one_paid_before_it_is_not(
    client, engine
):
    at_day = _reply(client, side="suppliers")
    assert _row(at_day, "Ivyline Ltd")["total_cents"] == 14_000
    assert "Kilnworks Ltd" not in _names(at_day)

    later = _reply(client, side="suppliers", day=_days(15))
    assert "Ivyline Ltd" not in _names(later)
    assert "Kilnworks Ltd" not in _names(later)


def test_records_that_net_out_leave_no_row(client, engine):
    customers = _reply(client)
    # The voided invoice, the fully paid invoice and the draft posted nothing.
    for absent in ("Pinecrest Ltd", "Rowan Ltd", "Sable Studio"):
        assert absent not in _names(customers), absent

    suppliers = _reply(client, side="suppliers")
    # The deleted payment's group pairs off, so the invoice it paid stands at
    # its full balance again, and the deleted bill is gone entirely.
    assert _row(customers, "Quarry Lane")["total_cents"] == 100_000
    assert "Moorland Ltd" not in _names(suppliers)


def test_a_bill_re_dated_past_the_day_is_counted_as_the_books_count_it(client, engine):
    at_day = _reply(client, side="suppliers")
    assert "Lakeside Supply" not in _names(at_day)

    later = _reply(client, side="suppliers", day=_days(15))
    moved = _row(later, "Lakeside Supply")
    assert moved["total_cents"] == 15_000
    assert _filled(moved) == [{"bucket": "not yet due", "cents": 15_000}]

    # And on both days the books say the same thing the rows say.
    for day in (DAY, _days(15)):
        reply = _reply(client, side="suppliers", day=day)
        with engine.connect() as connection:
            assert (
                reply["totals"]["total_cents"]
                == books.balance(connection, "payable", day)["balance_cents"]
            )


@pytest.mark.parametrize(
    "side,account", [("customers", "receivable"), ("suppliers", "payable")]
)
def test_the_parts_rows_and_totals_equal_the_books(client, engine, side, account):
    for day in (DAY, _days(15)):
        reply = _reply(client, side=side, day=day)
        for row in reply["rows"]:
            # Each organization's five parts add up to what it owes...
            assert (
                sum(part["cents"] for part in row["buckets"]) == row["total_cents"]
            ), row["organization"]
            # ...and the documents behind the row add up to the same figure.
            assert (
                sum(doc["balance_cents"] for doc in row["documents"])
                == row["total_cents"]
            ), row["organization"]
        # The rows add up to the totals...
        assert (
            sum(row["total_cents"] for row in reply["rows"])
            == reply["totals"]["total_cents"]
        )
        # ...and the totals are the account's balance on that day (criterion 2).
        with engine.connect() as connection:
            assert (
                reply["totals"]["total_cents"]
                == books.balance(connection, account, day)["balance_cents"]
            )


def test_the_list_runs_the_oldest_money_first(client, engine):
    reply = _reply(client)
    names = _names(reply)

    # The most days past due first...
    assert names[0] == "Haven Ltd"
    # ...then the total descending on an overdue tie...
    assert names.index("Fenwick Ltd") < names.index("Everline Co")
    # ...then the name on a total tie...
    assert names.index("Cobalt Retail") < names.index("Marlow Ltd")
    # ...with a future-dated item's own negative days, so money due soonest
    # ranks first among not-yet-due money and the last row is the furthest out.
    assert names.index("Ivy Systems") < names.index("Juniper Labs")
    assert names.index("Juniper Labs") < names.index("Tamarisk Ltd")
    assert names[-1] == "Tamarisk Ltd"


def test_two_organizations_sharing_one_name_keep_two_rows(client, engine):
    """Nothing stops two organizations having the same name, so each row
    carries its own id: without it the two rows would be one list entry with
    a duplicate key, and clicking either name would open both."""
    with engine.begin() as connection:
        for index, identifier in enumerate((991, 992)):
            connection.execute(
                db.organizations.insert().values(id=identifier, name="Twin Trading")
            )
            _invoice(
                connection,
                951 + index,
                "Twin Trading",
                _days(-50),
                _days(-20),
                7_000,
                organization=identifier,
            )

    reply = _reply(client)
    twins = [row for row in reply["rows"] if row["organization"] == "Twin Trading"]

    # Same name, same lateness, same total: only the id tells them apart,
    # the reply carries it, and the order's last tie-break falls on it.
    assert len(twins) == 2
    assert [row["organization_id"] for row in twins] == [991, 992]
    assert [row["total_cents"] for row in twins] == [7_000, 7_000]
    # Each row keeps its own documents behind it, and no row arrives without
    # the id the page keys it by.
    assert [row["documents"][0]["id"] for row in twins] == [951, 952]
    assert all("organization_id" in row for row in reply["rows"])


def test_each_document_carries_itself_and_links_to_its_page(client, engine):
    customers = _reply(client)
    northwind = _row(customers, "Northwind Traders")
    documents = northwind["documents"]
    assert len(documents) == 2
    # Oldest first, each with its number, due date, days past due and link.
    assert [doc["due_date"] for doc in documents] == [
        _days(-60).isoformat(),
        _days(-10).isoformat(),
    ]
    assert [doc["number"] for doc in documents] == [
        f"INV-{doc['id']}" for doc in documents
    ]
    assert documents[0]["kind"] == "invoice"
    assert documents[0]["days_past_due"] == 60
    assert documents[0]["path"] == f"/money/invoices/{documents[0]['id']}"

    suppliers = _reply(client, side="suppliers")
    harbour = _row(suppliers, "Harbour Ltd")["documents"][0]
    # Due on the chosen day: not yet due, and a bill links to its own page.
    assert harbour["days_past_due"] is None
    assert harbour["path"] == f"/money/bills/{harbour['id']}"


def test_the_suppliers_side_reads_payable(client, engine):
    reply = _reply(client, side="suppliers")

    assert reply["side"] == "suppliers"
    expected = {name for name, *_ in BOUNDARY_BILLS} | {
        "Mistral Supplies",
        "Ivyline Ltd",
    }
    assert set(_names(reply)) == expected

    with engine.connect() as connection:
        assert (
            reply["totals"]["total_cents"]
            == books.balance(connection, "payable", DAY)["balance_cents"]
        )


def test_a_day_with_nothing_outstanding_answers_the_empty_reply(client, engine):
    # A day before the fixture's first entry: no line dated on or before it,
    # so the route's own zero path answers — empty rows, the five buckets
    # each zero and a zero total — which the page's empty line stands on.
    before_everything = DAY - timedelta(days=200)
    for side in ("customers", "suppliers"):
        reply = _reply(client, side=side, day=before_everything)
        assert reply["rows"] == []
        assert reply["totals"] == {
            "buckets": [
                {"bucket": bucket, "cents": 0} for bucket in invoice_state.AGING_BUCKETS
            ],
            "total_cents": 0,
        }


def test_no_day_means_today_and_a_later_day_is_read_as_today(client, engine):
    # The clock at call time: a run that crosses midnight must not read its
    # own earlier answer as the later day (AGENTS, dates).
    today = date.today()
    default = client.get(f"{ROUTE}?side=customers").json()
    explicit = _reply(client, side="customers", day=today)
    assert default == explicit
    assert default["day"] == today.isoformat()

    # A reader whose local day runs ahead of this clock sends tomorrow, and is
    # read, not refused: the reply names the day the figures were read for
    # (accounting decision 22), so the page shows that day's books.
    later = _reply(client, side="customers", day=today + timedelta(days=1))
    assert later["day"] == today.isoformat()
    assert later == default


def test_an_unknown_side_is_refused(client, engine):
    response = client.get(f"{ROUTE}?side=both")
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
                connection.execute(
                    select(func.count()).select_from(db.invoices)
                ).scalar_one(),
                connection.execute(
                    select(func.count()).select_from(db.bills)
                ).scalar_one(),
            )

    before = counts()
    _reply(client, side="customers")
    _reply(client, side="suppliers")
    assert counts() == before
