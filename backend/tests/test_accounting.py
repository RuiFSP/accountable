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

# The records the fixture's entries point at, so a reply can name and link
# them: an issued invoice, a draft that made no entry, the payment against
# that invoice, and a bill from another supplier.
NORTHWIND = 10
VANTAGE = 11
INVOICE = 7
DRAFT_INVOICE = 8
PAYMENT = 3
BILL = 9


def _records(connection) -> None:
    """The rows behind the fixture's entries, inserted without posting
    anything: the entries were posted by the fixture itself."""
    connection.execute(
        db.organizations.insert().values(id=NORTHWIND, name="Northwind Traders")
    )
    connection.execute(
        db.organizations.insert().values(id=VANTAGE, name="Vantage Software")
    )
    connection.execute(
        db.invoices.insert().values(
            id=INVOICE,
            number="INV-0007",
            deal_id=100,
            organization_id=NORTHWIND,
            status="issued",
            issue_date=ISSUED_ON,
            due_date=ISSUED_ON + timedelta(days=30),
            subtotal_cents=100_000,
            tax_label="Sales tax",
            tax_rate_thousandths=8_875,
            tax_cents=8_875,
            total_cents=108_875,
            created_by=ALEX,
            updated_by=ALEX,
        )
    )
    connection.execute(
        db.invoices.insert().values(
            id=DRAFT_INVOICE,
            number=None,
            deal_id=101,
            organization_id=NORTHWIND,
            status="draft",
            subtotal_cents=50_000,
            created_by=ALEX,
            updated_by=ALEX,
        )
    )
    connection.execute(
        db.payments.insert().values(
            id=PAYMENT,
            invoice_id=INVOICE,
            paid_on=PAID_ON,
            amount_cents=40_000,
            method="bank_transfer",
            reference="TRF-9",
            created_by=PRIYA,
        )
    )
    connection.execute(
        db.bills.insert().values(
            id=BILL,
            organization_id=VANTAGE,
            bill_number="VS-2026-09",
            bill_date=BILLED_ON,
            due_date=BILLED_ON + timedelta(days=30),
            category="Software",
            amount_cents=49_000,
            tax_cents=3_920,
            total_cents=52_920,
            created_by=ALEX,
            updated_by=ALEX,
        )
    )


@pytest.fixture()
def engine(tmp_path):
    """Four entries and one reversal, on days of their own.

    An opening pair posted and cleared again, so there is a reversal to read;
    an invoice issued; a payment against it; a bill added and then paid."""
    test_engine = create_engine(f"sqlite:///{tmp_path / 'accounting.db'}")
    db.metadata.create_all(test_engine)
    with test_engine.begin() as connection:
        _records(connection)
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
            record_id=INVOICE,
            lines=books.issue_lines(100_000, 8_875, 108_875),
            user=ALEX,
        )
        books.post(
            connection,
            entry_date=PAID_ON,
            event="record_payment",
            record_kind="payment",
            record_id=PAYMENT,
            lines=books.payment_lines(40_000),
            user=PRIYA,
        )
        books.post(
            connection,
            entry_date=BILLED_ON,
            event="add_bill",
            record_kind="bill",
            record_id=BILL,
            lines=books.bill_lines("Software", 52_920),
            user=ALEX,
        )
        books.post(
            connection,
            entry_date=SETTLED_ON,
            event="pay_bill",
            record_kind="bill",
            record_id=BILL,
            lines=books.paid_lines(52_920),
            user=ALEX,
        )
    yield test_engine
    test_engine.dispose()


def _events(reply) -> list[str]:
    return [entry["event"] for entry in reply["entries"]]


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


def test_every_entry_newest_first_with_whole_lines_and_equal_totals(client, engine):
    reply = client.get("/api/accounting/entries").json()

    assert reply["has_more"] is False
    entries = reply["entries"]
    assert _events(reply) == [
        "pay_bill",
        "add_bill",
        "record_payment",
        "issue_invoice",
        "opening_balance",
        "opening_balance",
    ]
    days = [entry["entry_date"] for entry in entries]
    assert days == sorted(days, reverse=True)
    for entry in entries:
        # Every entry balances, in whole cents, under no filter at all.
        assert entry["debit_total_cents"] == entry["credit_total_cents"]
        assert entry["debit_total_cents"] == sum(
            line["debit_cents"] or 0 for line in entry["lines"]
        )
        assert entry["credit_total_cents"] == sum(
            line["credit_cents"] or 0 for line in entry["lines"]
        )
        # No account was asked for, so no line carries a running balance.
        assert all(line["running_balance_cents"] is None for line in entry["lines"])

    # The whole entry, not one leg of it: the issue keeps all three lines.
    issue = entries[3]
    assert [line["account"] for line in issue["lines"]] == [
        "receivable",
        "revenue",
        "tax_payable",
    ]
    assert issue["debit_total_cents"] == 108_875
    assert issue["created_by"] == ALEX


def test_the_account_filter_returns_whole_entries_with_every_line(client, engine):
    reply = client.get(
        "/api/accounting/entries", params={"account": "receivable"}
    ).json()

    assert _events(reply) == ["record_payment", "issue_invoice"]
    # Every line of the entry that touches it, not just the line on it, so
    # the two totals stay equal under the filter (accounting decision 13).
    issue = reply["entries"][1]
    assert [line["account"] for line in issue["lines"]] == [
        "receivable",
        "revenue",
        "tax_payable",
    ]
    assert issue["debit_total_cents"] == issue["credit_total_cents"] == 108_875

    # The line on the account carries its running balance; the other lines
    # of the same entry have none to carry.
    balances = {
        line["account"]: line["running_balance_cents"] for line in issue["lines"]
    }
    assert balances["receivable"] == 108_875
    assert balances["revenue"] is None
    assert balances["tax_payable"] is None


def test_the_record_filter_returns_exactly_that_records_entries(client, engine):
    def entries(**params):
        reply = client.get("/api/accounting/entries", params=params).json()
        return reply["entries"], reply["has_more"]

    invoice, has_more = entries(record_kind="invoice", record_id=INVOICE)
    assert [entry["event"] for entry in invoice] == ["issue_invoice"]
    assert has_more is False

    payment, _ = entries(record_kind="payment", record_id=PAYMENT)
    assert [entry["event"] for entry in payment] == ["record_payment"]

    # The bill's two entries, newest first: paying it, and adding it.
    bill, _ = entries(record_kind="bill", record_id=BILL)
    assert [entry["event"] for entry in bill] == ["pay_bill", "add_bill"]

    settings, _ = entries(record_kind="settings", record_id=1)
    assert [entry["event"] for entry in settings] == [
        "opening_balance",
        "opening_balance",
    ]

    # A draft invoice exists and made no entry, so its answer is an empty
    # page — and an empty page still says there is nothing more to load.
    draft, has_more = entries(record_kind="invoice", record_id=DRAFT_INVOICE)
    assert draft == []
    assert has_more is False


def test_a_kind_without_an_id_and_an_unknown_kind_are_refused(client, engine):
    for query in ("record_kind=invoice", "record_id=7"):
        response = client.get(f"/api/accounting/entries?{query}")
        assert response.status_code == 400, query
        assert response.json() == {
            "detail": "Give a record's kind and id together, or not at all."
        }

    unknown = client.get(
        "/api/accounting/entries",
        params={"record_kind": "widget", "record_id": 1},
    )
    assert unknown.status_code == 400
    assert unknown.json() == {"detail": 'Unknown record kind "widget".'}


def test_the_date_range_narrows_the_page(client, engine):
    january = client.get(
        "/api/accounting/entries",
        params={"from": "2026-01-01", "to": "2026-01-31"},
    ).json()
    assert _events(january) == ["add_bill", "record_payment"]

    # Either side of the range narrows on its own.
    later = client.get("/api/accounting/entries", params={"from": "2026-02-01"}).json()
    assert _events(later) == ["pay_bill"]
    earlier = client.get("/api/accounting/entries", params={"to": "2025-12-31"}).json()
    assert _events(earlier) == ["issue_invoice", "opening_balance", "opening_balance"]


def test_q_matches_the_description_and_the_document_number_ignoring_case(
    client, engine
):
    def events(q: str) -> list[str]:
        reply = client.get("/api/accounting/entries", params={"q": q}).json()
        return _events(reply)

    # The invoice's number and its customer's name, part of either and in
    # any case — the payment's entry carries the invoice it paid as well.
    assert events("inv-0007") == ["record_payment", "issue_invoice"]
    assert events("NORTHWIND") == ["record_payment", "issue_invoice"]
    # The payment's reference is its own document number.
    assert events("trf-9") == ["record_payment"]
    # The bill's number against its supplier, both of its entries.
    assert events("vs-2026-09") == ["pay_bill", "add_bill"]
    assert events("vantage") == ["pay_bill", "add_bill"]
    # A search that matches nothing answers with an empty page.
    assert events("nothing-like-this") == []


def test_pages_take_limit_and_offset_without_repeating_or_skipping(client, engine):
    every = [
        entry["entry_id"]
        for entry in client.get("/api/accounting/entries").json()["entries"]
    ]
    assert len(every) == 6

    for order, expected in (("new", every), ("old", list(reversed(every)))):
        paged: list[int] = []
        offset = 0
        while True:
            reply = client.get(
                "/api/accounting/entries",
                params={"limit": 2, "offset": offset, "order": order},
            ).json()
            paged += [entry["entry_id"] for entry in reply["entries"]]
            if not reply["has_more"]:
                break
            offset += 2
        assert paged == expected, order

    # A page asking for more than there is gets what there is, and the flag
    # still says another page was cut off.
    short = client.get("/api/accounting/entries", params={"limit": 5}).json()
    assert len(short["entries"]) == 5
    assert short["has_more"] is True
    # Past the end: nothing, and nothing more to load.
    empty = client.get(
        "/api/accounting/entries", params={"limit": 2, "offset": 6}
    ).json()
    assert empty == {"entries": [], "has_more": False}


def test_a_search_pages_over_its_matches_without_losing_or_repeating_one(
    client, engine
):
    """The search and the page come from the same rows in SQL, so a match on
    either side of a page boundary is found exactly once (plan risk 4)."""
    with engine.begin() as connection:
        for day in (1, 2, 3, 4):
            posted = books.post(
                connection,
                entry_date=date(2026, 4, day),
                event="issue_invoice",
                record_kind="invoice",
                record_id=INVOICE,
                lines=books.issue_lines(1_000, 88, 1_088),
                user=ALEX,
            )
            assert posted is not None

    every = client.get(
        "/api/accounting/entries", params={"q": "northwind", "limit": 200}
    ).json()
    matches = [entry["entry_id"] for entry in every["entries"]]
    # The fixture's issue and its payment, plus these four: six matches, which
    # is three pages of two.
    assert len(matches) == 6
    assert every["has_more"] is False

    paged: list[int] = []
    offset = 0
    while True:
        page = client.get(
            "/api/accounting/entries",
            params={"q": "northwind", "limit": 2, "offset": offset},
        ).json()
        paged += [entry["entry_id"] for entry in page["entries"]]
        if not page["has_more"]:
            break
        offset += 2

    # Every match once, in order: nothing skipped at a boundary and nothing
    # repeated across one.
    assert paged == matches


def test_a_reversal_names_its_entry_and_the_cancelled_entry_says_reversed(
    client, engine
):
    reply = client.get(
        "/api/accounting/entries", params={"account": "owners_equity"}
    ).json()

    assert _events(reply) == ["opening_balance", "opening_balance"]
    reversal, posted = reply["entries"]
    assert posted["reverses_entry_id"] is None
    assert posted["reversed_by"] == reversal["entry_id"]
    assert reversal["reverses_entry_id"] == posted["entry_id"]
    assert reversal["reversed_by"] is None
    # Same day, same record, same person — and the id order is the order they
    # were written in, so the reversal follows what it cancels.
    assert reversal["entry_date"] == posted["entry_date"] == "2025-12-01"
    assert reversal["record_kind"] == posted["record_kind"] == "settings"
    assert reversal["record_id"] == posted["record_id"] == 1
    assert reversal["created_by"] == posted["created_by"] == PRIYA
    assert reversal["entry_id"] > posted["entry_id"]
    # The mirror: Owner's equity credited where it was debited, inside the
    # whole entry with the Cash line beside it.
    posted_equity = [
        line for line in posted["lines"] if line["account"] == "owners_equity"
    ]
    reversal_equity = [
        line for line in reversal["lines"] if line["account"] == "owners_equity"
    ]
    assert posted_equity[0]["credit_cents"] == 2_500_000
    assert reversal_equity[0]["debit_cents"] == 2_500_000


def test_every_entry_carries_its_records_label_and_path(client, engine):
    expected = {
        ("invoice", INVOICE): ("INV-0007", "/money/invoices/7"),
        ("payment", PAYMENT): ("Payment on INV-0007", "/money/invoices/7"),
        ("bill", BILL): ("VS-2026-09", "/money/bills/9"),
        ("settings", 1): ("Settings", "/settings"),
    }
    entries = client.get("/api/accounting/entries").json()["entries"]

    assert len(entries) == 6
    for entry in entries:
        label, path = expected[(entry["record_kind"], entry["record_id"])]
        assert (entry["record_label"], entry["record_path"]) == (label, path), entry[
            "event"
        ]


def test_a_deleted_record_leaves_its_entries_standing_without_it(client, engine):
    """The record is gone and nothing about it is stored on the entry, so its
    description, document number and link come back empty and the search
    finds neither — the reversal marks and who posted it are what the entry
    still says about itself (accounting decision 15)."""
    organization = client.post(
        "/api/organizations",
        json={
            "name": "Gone Supplies",
            "website": None,
            "industry": None,
            "notes": None,
        },
    )
    assert organization.status_code == 201, organization.text
    created = client.post(
        "/api/bills",
        json={
            "organization_id": organization.json()["id"],
            "bill_number": "GONE-1",
            "bill_date": "2026-03-01",
            "due_date": None,
            "category": "Other",
            "amount_cents": 10_000,
            "tax_cents": 0,
            "notes": None,
        },
    )
    assert created.status_code == 201, created.text
    bill_id = created.json()["id"]

    deleted = client.delete(f"/api/bills/{bill_id}")
    assert deleted.status_code == 200, deleted.text

    entries = client.get(
        "/api/accounting/entries",
        params={"record_kind": "bill", "record_id": bill_id},
    ).json()["entries"]
    assert [entry["event"] for entry in entries] == ["delete_bill", "add_bill"]
    reversal, posted = entries
    for entry in entries:
        assert entry["description"] is None
        assert entry["document_number"] is None
        assert entry["record_label"] is None
        assert entry["record_path"] is None
        assert entry["debit_total_cents"] == entry["credit_total_cents"]
    assert reversal["reverses_entry_id"] == posted["entry_id"]
    assert posted["reversed_by"] == reversal["entry_id"]
    assert posted["created_by"] is not None

    # The search reads those same two empty columns, so neither the number
    # the bill had nor the supplier it had can be found any more.
    for needle in ("GONE-1", "Gone Supplies"):
        found = client.get("/api/accounting/entries", params={"q": needle})
        assert found.json()["entries"] == []


def test_a_ledgers_running_balance_ends_at_the_balance_route(client, engine):
    # The payment reversed in the middle of Cash's own lines, so the balance
    # has something to cancel on the way down the page.
    payment = client.get(
        "/api/accounting/entries",
        params={"record_kind": "payment", "record_id": PAYMENT},
    ).json()["entries"][0]
    with engine.begin() as connection:
        books.reverse(
            connection, payment["entry_id"], event="delete_payment", user=PRIYA
        )

    def cash_rows(**params) -> list[tuple[str, dict]]:
        reply = client.get(
            "/api/accounting/entries",
            params={"account": "cash", "order": "old", **params},
        ).json()
        return [
            (entry["entry_date"], line)
            for entry in reply["entries"]
            for line in entry["lines"]
            if line["account"] == "cash"
        ]

    rows = cash_rows()
    # The opening pair, the pair that cancelled it, the payment, its reversal
    # and the bill being paid: the balance adds straight down the page.
    assert [line["running_balance_cents"] for _, line in rows] == [
        2_500_000,
        0,
        40_000,
        0,
        -52_920,
    ]
    last_day = rows[-1][0]
    assert last_day == "2026-02-02"
    assert (
        rows[-1][1]["running_balance_cents"]
        == client.get(f"/api/accounting/balance?account=cash&on={last_day}").json()[
            "balance_cents"
        ]
    )

    # The window narrows to the year and the balance still counts the entries
    # before it: the same figure, from a page that never saw December.
    narrowed = cash_rows(**{"from": "2026-01-01"})
    assert [line["running_balance_cents"] for _, line in narrowed] == [
        40_000,
        0,
        -52_920,
    ]
    assert (
        narrowed[-1][1]["running_balance_cents"]
        == client.get("/api/accounting/balance?account=cash&on=2026-02-02").json()[
            "balance_cents"
        ]
    )

    # Paged the way a ledger pages it, the last line of the last page is the
    # account's balance in the books.
    first = client.get(
        "/api/accounting/entries",
        params={"account": "cash", "order": "old", "limit": 4},
    ).json()
    assert first["has_more"] is True
    last = client.get(
        "/api/accounting/entries",
        params={"account": "cash", "order": "old", "limit": 4, "offset": 4},
    ).json()
    assert last["has_more"] is False
    tail = [
        line
        for entry in last["entries"]
        for line in entry["lines"]
        if line["account"] == "cash"
    ]
    assert tail[-1]["running_balance_cents"] == -52_920
