from collections import Counter, defaultdict
from datetime import UTC, date, datetime, timedelta

import pytest
from app import auth, books, cashflow, db, documents, images, invoice_state, seed, stats
from app import months as month_buckets
from sqlalchemy import create_engine, func, inspect, select


@pytest.fixture()
def engine(tmp_path):
    test_engine = create_engine(f"sqlite:///{tmp_path / 'seed.db'}")
    yield test_engine
    test_engine.dispose()


def _counts(engine) -> dict[str, int]:
    with engine.connect() as conn:
        return {
            table.name: conn.execute(
                select(func.count()).select_from(table)
            ).scalar_one()
            for table in (
                db.organizations,
                db.contacts,
                db.deals,
                db.activities,
                db.company_settings,
                db.products,
                db.invoices,
                db.invoice_lines,
                db.payments,
                db.quotes,
                db.quote_lines,
                db.bills,
                db.journal_entries,
                db.journal_lines,
            )
        }


def test_schema_has_the_tables(engine):
    seed.ensure_seeded(engine)
    assert set(inspect(engine).get_table_names()) == {
        "organizations",
        "contacts",
        "deals",
        "activities",
        "company_settings",
        "products",
        "bills",
        "number_counters",
        "invoices",
        "invoice_lines",
        "payments",
        "quotes",
        "quote_lines",
        "journal_entries",
        "journal_lines",
    }


def test_schema_fields_match_the_data_model(engine):
    seed.ensure_seeded(engine)
    columns = inspect(engine).get_columns
    assert [column["name"] for column in columns("organizations")] == [
        "id",
        "name",
        "website",
        "industry",
        "notes",
        "created_by",
        "updated_by",
        "billing_address",
    ]
    assert [column["name"] for column in columns("contacts")] == [
        "id",
        "name",
        "email",
        "phone",
        "job_title",
        "organization_id",
        "status",
        "created_by",
        "updated_by",
    ]
    assert [column["name"] for column in columns("deals")] == [
        "id",
        "name",
        "organization_id",
        "contact_id",
        "stage",
        "value_cents",
        "probability",
        "close_date",
        "position",
        "created_by",
        "updated_by",
    ]
    assert [column["name"] for column in columns("activities")] == [
        "id",
        "type",
        "contact_id",
        "deal_id",
        "description",
        "happened_at",
        "follow_up_date",
        "done",
        "created_by",
        "updated_by",
    ]
    assert [column["name"] for column in columns("company_settings")] == [
        "id",
        "name",
        "address",
        "email",
        "phone",
        "tax_label",
        "tax_rate_thousandths",
        "payment_terms_days",
        "quote_prefix",
        "invoice_prefix",
        "updated_by",
        "updated_at",
        "invoice_design",
        "accent_color",
        "logo_data",
        "logo_content_type",
        "opening_balance_cents",
        "opening_balance_date",
        # Added by 0014, which can only append it.
        "copilot_model",
    ]
    assert [column["name"] for column in columns("products")] == [
        "id",
        "name",
        "description",
        "price_cents",
        "active",
        "created_by",
        "updated_by",
    ]
    assert [column["name"] for column in columns("bills")] == [
        "id",
        "organization_id",
        "bill_number",
        "bill_date",
        "due_date",
        "category",
        "amount_cents",
        "tax_cents",
        "total_cents",
        "notes",
        "paid_date",
        "created_by",
        "updated_by",
    ]
    assert [column["name"] for column in columns("number_counters")] == [
        "id",
        "kind",
        "last_number",
    ]
    assert [column["name"] for column in columns("invoices")] == [
        "id",
        "number",
        "deal_id",
        "organization_id",
        "status",
        "issue_date",
        "due_date",
        "subtotal_cents",
        "tax_label",
        "tax_rate_thousandths",
        "tax_cents",
        "total_cents",
        "bill_to_name",
        "bill_to_address",
        "bill_to_contact_name",
        "bill_to_contact_email",
        "created_by",
        "updated_by",
        # Added by 0012, which can only append it.
        "quote_id",
    ]
    assert [column["name"] for column in columns("invoice_lines")] == [
        "id",
        "invoice_id",
        "product_id",
        "description",
        "quantity",
        "unit_price_cents",
        "position",
    ]
    assert [column["name"] for column in columns("quotes")] == [
        "id",
        "number",
        "deal_id",
        "status",
        "created_at",
        "valid_until",
        "tax_label",
        "tax_rate_thousandths",
        "created_by",
        "updated_by",
    ]
    assert [column["name"] for column in columns("quote_lines")] == [
        "id",
        "quote_id",
        "product_id",
        "product_name",
        "description",
        "quantity",
        "unit_price_cents",
        "position",
    ]
    assert [column["name"] for column in columns("payments")] == [
        "id",
        "invoice_id",
        "paid_on",
        "amount_cents",
        "method",
        "reference",
        "created_by",
    ]
    assert [column["name"] for column in columns("journal_entries")] == [
        "id",
        "entry_date",
        "event",
        "record_kind",
        "record_id",
        "reverses_entry_id",
        "created_by",
    ]
    assert [column["name"] for column in columns("journal_lines")] == [
        "id",
        "entry_id",
        "account",
        "debit_cents",
        "credit_cents",
    ]


def test_fresh_database_is_seeded(engine):
    seed.ensure_seeded(engine)
    counts = _counts(engine)
    assert all(count > 0 for count in counts.values()), counts


def _settings(engine) -> dict:
    with engine.connect() as connection:
        return dict(connection.execute(select(db.company_settings)).mappings().one())


def test_fresh_database_starts_as_brightloop(engine):
    seed.ensure_seeded(engine)

    settings = _settings(engine)

    assert settings["id"] == 1
    assert settings["name"] == "Brightloop"
    assert settings["address"] == ("1 Brightloop Plaza, Floor 12, New York, NY 10004")
    assert settings["email"] == "hello@brightloop.example"
    assert settings["phone"] == "+1 555 0100"
    assert settings["tax_label"] == "Sales tax"
    assert settings["tax_rate_thousandths"] == 8875
    assert settings["payment_terms_days"] == 30
    assert settings["quote_prefix"] == "QT-"
    assert settings["invoice_prefix"] == "INV-"
    assert settings["copilot_model"] == "openrouter/free"
    assert settings["updated_by"] == "priya@brightloop.example"
    # Two days before the seed ran, as the spec says, on the clock the seed
    # made it from: UTC, never the machine's local date.
    assert settings["updated_at"].date() == datetime.now(UTC).date() - timedelta(days=2)


def test_a_database_with_records_but_no_settings_row_gets_one(engine):
    seed.ensure_seeded(engine)
    with engine.begin() as connection:
        connection.execute(db.company_settings.delete())

    db.prepare(engine)

    settings = _settings(engine)
    assert settings["name"] == "Brightloop"
    assert settings["updated_by"] == "priya@brightloop.example"


def test_an_existing_settings_row_is_not_replaced(engine):
    seed.ensure_seeded(engine)
    with engine.begin() as connection:
        connection.execute(
            db.company_settings.update()
            .where(db.company_settings.c.id == 1)
            .values(name="Brightloop Studio", tax_rate_thousandths=7000)
        )

    db.prepare(engine)
    seed.ensure_settings(engine)

    settings = _settings(engine)
    assert settings["name"] == "Brightloop Studio"
    assert settings["tax_rate_thousandths"] == 7000


def test_sample_data_covers_every_stage(engine):
    seed.ensure_seeded(engine)
    with engine.connect() as conn:
        stages = set(conn.execute(select(db.deals.c.stage)).scalars())
    assert stages == set(db.STAGE_PROBABILITIES)


def test_sample_data_has_a_year_of_won_deals_and_work_in_proposal_and_negotiation(
    engine,
):
    seed.ensure_seeded(engine)
    with engine.connect() as conn:
        won = conn.execute(
            select(func.count()).select_from(db.deals).where(db.deals.c.stage == "Won")
        ).scalar_one()
        working = conn.execute(
            select(func.count())
            .select_from(db.deals)
            .where(db.deals.c.stage.in_(["Proposal", "Negotiation"]))
        ).scalar_one()
        organizations = conn.execute(
            select(func.count()).select_from(db.organizations)
        ).scalar_one()
        contacts = conn.execute(
            select(func.count()).select_from(db.contacts)
        ).scalar_one()
        deals = conn.execute(select(func.count()).select_from(db.deals)).scalar_one()

    assert (won, working) == (12, 8)
    assert (organizations, contacts, deals) == (21, 24, 30)


def test_sample_data_covers_every_contact_status(engine):
    seed.ensure_seeded(engine)
    with engine.connect() as conn:
        statuses = set(conn.execute(select(db.contacts.c.status)).scalars())
    assert statuses == {"lead", "qualified", "customer"}


def test_sample_data_has_open_deals_due_ahead_and_running_late(engine):
    seed.ensure_seeded(engine)
    today = date.today()
    with engine.connect() as conn:
        open_dates = (
            conn.execute(
                select(db.deals.c.close_date).where(
                    db.deals.c.stage.not_in(["Won", "Lost"])
                )
            )
            .scalars()
            .all()
        )
    assert any(close_date > today for close_date in open_dates)
    assert any(close_date < today for close_date in open_dates)


def test_sample_data_has_follow_ups_overdue_upcoming_and_done(engine):
    seed.ensure_seeded(engine)
    today = date.today()
    with engine.connect() as conn:
        pending = conn.execute(
            select(db.activities.c.follow_up_date, db.activities.c.done).where(
                db.activities.c.follow_up_date.is_not(None)
            )
        ).all()
    assert any(not done and follow_up < today for follow_up, done in pending)
    assert any(not done and follow_up >= today for follow_up, done in pending)
    assert any(done for _, done in pending)


def test_sample_data_has_a_dozen_products_with_two_archived(engine):
    seed.ensure_seeded(engine)
    with engine.connect() as conn:
        products = conn.execute(
            select(db.products.c.name, db.products.c.price_cents, db.products.c.active)
        ).all()

    assert len(products) == 12
    assert sum(1 for product in products if product.active) == 10
    assert sum(1 for product in products if not product.active) == 2
    assert any(product.price_cents % 100 for product in products)

    prices = {product.name: product.price_cents for product in products}
    assert prices["Priority support"] == 14_950
    assert prices["Onsite training day"] == 120_000


def _quotes(engine) -> list[dict]:
    with engine.connect() as conn:
        return [dict(row) for row in conn.execute(select(db.quotes)).mappings()]


def _lines_of(engine) -> dict[int, list[dict]]:
    with engine.connect() as conn:
        rows = [
            dict(row)
            for row in conn.execute(
                select(db.quote_lines).order_by(
                    db.quote_lines.c.quote_id, db.quote_lines.c.position
                )
            ).mappings()
        ]
    grouped: dict[int, list[dict]] = {}
    for row in rows:
        grouped.setdefault(row["quote_id"], []).append(row)
    return grouped


def test_the_sample_quotes_cover_the_open_deals_with_every_state(engine):
    seed.ensure_seeded(engine)
    today = date.today()
    quotes = _quotes(engine)
    with engine.connect() as conn:
        open_deals = (
            conn.execute(
                select(db.deals.c.id).where(
                    db.deals.c.stage.in_(["Proposal", "Negotiation"])
                )
            )
            .scalars()
            .all()
        )

    states = {"draft": 0, "sent": 0, "expired": 0, "declined": 0, "accepted": 0}
    for quote in quotes:
        if quote["status"] == "sent" and today > quote["valid_until"]:
            states["expired"] += 1
        else:
            states[quote["status"]] += 1

    assert len(quotes) == 12
    assert states["draft"] >= 2
    assert states["sent"] >= 2
    assert 1 <= states["expired"] <= 2
    assert states["declined"] >= 1
    assert states["accepted"] >= 1
    # Every open Proposal and Negotiation deal carries its quote.
    assert {quote["deal_id"] for quote in quotes} >= set(open_deals)


RECENT_WIN_DAYS = 92
"""How far back the sample's last three months reach: the longest three
calendar months can be, so the same won deals fall inside them whatever day
the seed runs."""


def test_every_recent_win_has_one_accepted_quote_and_one_invoice_with_the_same_lines(
    engine,
):
    """The one story: every won deal of the last three months carries the
    accepted quote that won it and its invoice, the same lines from the quote
    to the invoice and one value all the way through."""
    seed.ensure_seeded(engine)
    today = date.today()
    quotes = _quotes(engine)
    quote_lines = _lines_of(engine)
    with engine.connect() as conn:
        deals = {
            row["id"]: dict(row) for row in conn.execute(select(db.deals)).mappings()
        }
        invoices = [dict(row) for row in conn.execute(select(db.invoices)).mappings()]
        invoice_lines = [
            dict(row) for row in conn.execute(select(db.invoice_lines)).mappings()
        ]

    won = [deal for deal in deals.values() if deal["stage"] == "Won"]
    edge = today - timedelta(days=RECENT_WIN_DAYS)
    recent = [deal for deal in won if deal["close_date"] >= edge]
    older = [deal for deal in won if deal["close_date"] < edge]
    # The window's edge has a won deal on each side, so the rule is proved at
    # the boundary as well as inside it.
    assert recent and older

    accepted = [quote for quote in quotes if quote["status"] == "accepted"]
    # Exactly the last three months' wins, one accepted quote each.
    assert len(accepted) == len(recent)
    assert {quote["deal_id"] for quote in accepted} == {deal["id"] for deal in recent}

    accepted_by_deal = {quote["deal_id"]: quote for quote in accepted}
    invoice_by_deal = {invoice["deal_id"]: invoice for invoice in invoices}
    lines_by_invoice = defaultdict(list)
    for line in invoice_lines:
        lines_by_invoice[line["invoice_id"]].append(line)

    for deal in recent:
        quote = accepted_by_deal[deal["id"]]
        invoice = invoice_by_deal[deal["id"]]
        offered = sorted(quote_lines[quote["id"]], key=lambda row: row["position"])
        billed = sorted(
            lines_by_invoice[invoice["id"]], key=lambda row: row["position"]
        )
        # The quote that won the deal was created before it closed...
        assert quote["created_at"] <= deal["close_date"]
        # ...and the invoice bills the same lines: the same products,
        # quantities and prices, each named after its product...
        assert [
            (row["product_id"], row["quantity"], row["unit_price_cents"])
            for row in offered
        ] == [
            (row["product_id"], row["quantity"], row["unit_price_cents"])
            for row in billed
        ]
        assert [row["description"] for row in billed] == [
            row["product_name"] for row in offered
        ]
        # ...and one value all the way through, before tax.
        subtotal = sum(row["quantity"] * row["unit_price_cents"] for row in offered)
        assert subtotal == deal["value_cents"] == invoice["subtotal_cents"]


def test_every_sample_invoice_made_from_a_quote_links_to_its_own_deals_accepted_quote(
    engine,
):
    """One link per story quote, on that quote's own deal, with one value all
    the way through: the count comes from the story, and is pinned here."""
    seed.ensure_seeded(engine)
    with engine.connect() as conn:
        invoices = [dict(row) for row in conn.execute(select(db.invoices)).mappings()]
        quotes = {
            row["id"]: dict(row) for row in conn.execute(select(db.quotes)).mappings()
        }
        deals = {
            row["id"]: dict(row) for row in conn.execute(select(db.deals)).mappings()
        }
        quote_lines = [
            dict(row) for row in conn.execute(select(db.quote_lines)).mappings()
        ]

    linked = [invoice for invoice in invoices if invoice["quote_id"] is not None]
    story_quotes = sum(
        1 for _, quote_created, *_ in seed.WON_STORY if quote_created is not None
    )
    assert len(linked) == story_quotes == 4

    accepted_by_deal = {
        quote["deal_id"]: quote
        for quote in quotes.values()
        if quote["status"] == "accepted"
    }
    billed: set[int] = set()
    for invoice in linked:
        quote = quotes[invoice["quote_id"]]
        # The accepted quote of this invoice's own deal, and no other.
        assert quote["status"] == "accepted"
        assert quote["deal_id"] == invoice["deal_id"]
        assert accepted_by_deal[invoice["deal_id"]]["id"] == quote["id"]
        billed.add(quote["id"])
        subtotal = sum(
            line["quantity"] * line["unit_price_cents"]
            for line in quote_lines
            if line["quote_id"] == quote["id"]
        )
        # One value all the way through, before tax.
        assert invoice["subtotal_cents"] == deals[invoice["deal_id"]]["value_cents"]
        assert invoice["subtotal_cents"] == subtotal
    # Every accepted quote is billed, and no invoice without one carries a link.
    assert billed == {quote["id"] for quote in accepted_by_deal.values()}
    for invoice in invoices:
        if invoice["quote_id"] is None:
            assert invoice["deal_id"] not in accepted_by_deal

    # Re-seeding keeps every link.
    seed.seed(engine)
    with engine.connect() as conn:
        again = [
            value
            for (value,) in conn.execute(select(db.invoices.c.quote_id)).all()
            if value is not None
        ]
    assert sorted(again) == sorted(billed)


def test_the_dashboard_figures_agree_with_each_other(engine):
    """The dashboard's figures describe the same events: what was won is what
    was invoiced, month by month and in total; what came in plus what is still
    owed is what was issued; and every bar adds up to the figure beside it."""
    seed.ensure_seeded(engine)
    today = date.today()
    starts = month_buckets.last_month_starts(today)
    with engine.connect() as conn:
        payload = stats.dashboard_payload(conn, today)
        rows = conn.execute(
            select(
                db.invoices.c.status,
                db.invoices.c.subtotal_cents,
                db.invoices.c.total_cents,
                db.deals.c.close_date,
            ).select_from(
                db.invoices.join(db.deals, db.invoices.c.deal_id == db.deals.c.id)
            )
        ).all()
        received_cents = conn.execute(
            select(func.coalesce(func.sum(db.payments.c.amount_cents), 0))
        ).scalar_one()

    # The won figure shows twice — the KPI and the funnel chip — and both add
    # up to the monthly bars.
    won = payload["won"]
    assert won["total_revenue_cents"] == sum(
        month["revenue_cents"] for month in won["months"]
    )
    assert won["total_revenue_cents"] == payload["funnel"]["won_12m_cents"]
    assert won["total_deals"] == sum(month["deals"] for month in won["months"])
    assert won["total_deals"] == payload["funnel"]["won_12m_count"]

    # What was won is what was invoiced, before tax, in every month.
    invoiced = dict.fromkeys((month["month"] for month in won["months"]), 0)
    issued_totals = 0
    for status, subtotal_cents, total_cents, close_date in rows:
        if close_date >= starts[0]:
            capped = min(close_date, today)
            key = f"{capped.year}-{capped.month:02d}"
            invoiced[key] += subtotal_cents
        if status == invoice_state.ISSUED:
            issued_totals += total_cents
    assert invoiced == {
        month["month"]: month["revenue_cents"] for month in won["months"]
    }

    # What came in plus what is still owed is what was issued, the aging bars
    # add up to what is owed, and the payments chart is every payment.
    money = payload["money"]
    aging = {row["bucket"]: row["cents"] for row in money["aging"]}
    assert money["owed_cents"] == sum(aging.values())
    assert (
        money["overdue_cents"] == money["owed_cents"] - aging[invoice_state.NOT_YET_DUE]
    )
    assert issued_totals == received_cents + money["owed_cents"]
    assert sum(month["cents"] for month in money["payments"]) == received_cents

    # The pipeline shows twice — the KPI and the funnel bars — and the
    # suppliers' three figures add up on the sample.
    assert payload["pipeline"]["value_cents"] == sum(
        stage["value_cents"] for stage in payload["funnel"]["stages"]
    )
    assert payload["pipeline"]["count"] == sum(
        stage["count"] for stage in payload["funnel"]["stages"]
    )
    payables = payload["payables"]
    assert payables["unpaid"]["total_cents"] == (
        payables["overdue"]["total_cents"] + payables["due_soon"]["total_cents"]
    )
    assert payables["unpaid"]["count"] == (
        payables["overdue"]["count"] + payables["due_soon"]["count"]
    )


def test_the_sample_quotes_are_numbered_in_order_with_the_counter_at_the_last(engine):
    seed.ensure_seeded(engine)
    with engine.connect() as conn:
        numbers = (
            conn.execute(select(db.quotes.c.number).order_by(db.quotes.c.id))
            .scalars()
            .all()
        )
        counter = conn.execute(
            select(db.number_counters.c.last_number).where(
                db.number_counters.c.kind == "quote"
            )
        ).scalar_one()

    assert numbers == [f"QT-{index:04d}" for index in range(1, 13)]
    assert counter == len(numbers)


def test_three_supplier_organizations_come_with_bills(engine):
    seed.ensure_seeded(engine)
    with engine.connect() as conn:
        counts = dict(
            conn.execute(
                select(db.organizations.c.name, func.count(db.bills.c.id))
                .select_from(
                    db.bills.join(
                        db.organizations,
                        db.bills.c.organization_id == db.organizations.c.id,
                    )
                )
                .group_by(db.organizations.c.name)
            ).all()
        )

    assert set(counts) == {
        "Vantage Software",
        "Cedar Contractors",
        "Riverview Property",
    }
    assert all(count > 0 for count in counts.values())


def test_sample_bills_cover_every_month_category_and_status(engine):
    seed.ensure_seeded(engine)
    today = date.today()
    with engine.connect() as conn:
        bills = conn.execute(select(db.bills)).mappings().all()

    assert bills
    assert {bill["category"] for bill in bills} == {
        "Software",
        "Contractors",
        "Travel",
        "Office",
        "Marketing",
        "Other",
    }

    unpaid = [bill for bill in bills if bill["paid_date"] is None]
    assert any(bill["due_date"] < today for bill in unpaid)  # overdue bills
    assert any(
        today <= bill["due_date"] <= today + timedelta(days=30) for bill in unpaid
    )

    # Every one of the last twelve months has paid bills, so every month of
    # the spending chart has bars.
    paid_months = {
        f"{bill['paid_date'].year}-{bill['paid_date'].month:02d}"
        for bill in bills
        if bill["paid_date"] is not None
    }
    assert {
        start.strftime("%Y-%m") for start in month_buckets.last_month_starts(today)
    } <= paid_months


def test_the_unpaid_sample_bills_cover_every_aging_bucket(engine):
    """The supplier half of the Aged balances sample (intent criterion 4): the
    bills still waiting have their due dates in all five buckets, so a fresh
    copy shows suppliers in every part."""
    seed.ensure_seeded(engine)
    today = date.today()
    with engine.connect() as conn:
        due_dates = (
            conn.execute(
                select(db.bills.c.due_date).where(db.bills.c.paid_date.is_(None))
            )
            .scalars()
            .all()
        )

    assert due_dates
    buckets = {invoice_state.aging_bucket(due, today) for due in due_dates}
    assert buckets == set(invoice_state.AGING_BUCKETS)


# The six figures the balance sheet shows, as the reply carries them.
SHEET_FIGURES = (
    "cash",
    "receivable",
    "payable",
    "tax_payable",
    "owners_equity",
    "profit",
)


def _balance_stops(today: date) -> list[date]:
    """The twelve stops the page's slider offers, computed the way the client
    computes them (accounting decision 25): the last twelve calendar months'
    ends, each clamped to today — so today is always the last stop and no stop
    falls on a day the books have not reached — with a stop that would repeat
    collapsed to one."""
    stops = [
        min(month_buckets.month_end(start), today)
        for start in month_buckets.last_month_starts(today)
    ]
    return list(dict.fromkeys(stops))


def test_the_sample_balance_sheet_is_full_at_every_stop(engine):
    """Criterion 4: on a fresh copy, all six figures are above zero at each of
    the twelve days the slider stops on, so the bars and the columns are full
    from the first visit."""
    seed.ensure_seeded(engine)
    today = date.today()
    stops = _balance_stops(today)

    assert len(stops) == 12
    assert stops == sorted(set(stops))
    assert all(stop <= today for stop in stops)
    assert stops[-1] == today

    with engine.connect() as connection:
        for day in stops:
            sheet = books.balance_sheet(connection, day)
            figures = {
                row["account"]: row["balance_cents"]
                for row in sheet["left"] + sheet["right"]
            }
            assert all(figures[name] > 0 for name in SHEET_FIGURES), (day, figures)
            # Every entry balances, so the two sides agree on every stop too.
            assert sheet["difference_cents"] == 0, day


def test_activities_link_to_exactly_one_record(engine):
    seed.ensure_seeded(engine)
    with engine.connect() as conn:
        rows = conn.execute(
            select(db.activities.c.contact_id, db.activities.c.deal_id)
        ).all()
    assert rows
    assert all(
        (contact_id is None) != (deal_id is None) for contact_id, deal_id in rows
    )


def _attribution(engine) -> list[tuple]:
    """The two emails every sample row carries: who added it, who changed it."""
    with engine.connect() as connection:
        rows = []
        for table in (
            db.organizations,
            db.contacts,
            db.deals,
            db.activities,
            db.products,
            db.invoices,
            db.bills,
        ):
            rows += connection.execute(
                select(table.c.created_by, table.c.updated_by)
            ).all()
    return rows


def test_the_sample_comes_with_four_teammates_one_without_a_name(engine):
    seed.ensure_seeded(engine)

    assert len(auth.TEAMMATES) == 4
    assert [teammate["name"] for teammate in auth.TEAMMATES].count("") == 1
    # Every teammate is in the data, so the one with no name has records
    # whose line has only the email to fall back to.
    assert {teammate["email"] for teammate in auth.TEAMMATES} <= {
        email for row in _attribution(engine) for email in row
    }


def test_every_sample_record_is_attributed_to_a_teammate(engine):
    seed.ensure_seeded(engine)
    teammate_emails = {teammate["email"] for teammate in auth.TEAMMATES}

    rows = _attribution(engine)

    assert rows
    assert all(created and updated for created, updated in rows)
    assert {email for row in rows for email in row} <= teammate_emails


def test_some_sample_records_were_last_changed_by_another_teammate(engine):
    seed.ensure_seeded(engine)

    rows = _attribution(engine)

    assert any(created != updated for created, updated in rows)


def test_sample_stage_changes_go_down_to_a_teammate(engine):
    seed.ensure_seeded(engine)
    teammate_emails = {teammate["email"] for teammate in auth.TEAMMATES}

    with engine.connect() as connection:
        moves = connection.execute(
            select(db.activities.c.created_by, db.activities.c.updated_by).where(
                db.activities.c.type == "stage_change"
            )
        ).all()

    assert moves
    assert all(email in teammate_emails for move in moves for email in move)


def test_reseeding_is_idempotent(engine):
    seed.ensure_seeded(engine)
    before = _counts(engine)
    seed.ensure_seeded(engine)
    assert _counts(engine) == before
    seed.seed(engine)
    assert _counts(engine) == before
    assert before["company_settings"] == 1


def test_startup_repairs_links_that_point_at_missing_records(engine):
    seed.ensure_seeded(engine)
    with engine.begin() as conn:
        deal_id = conn.execute(select(db.deals.c.id).limit(1)).scalar_one()
        contact_id = conn.execute(select(db.contacts.c.id).limit(1)).scalar_one()
        conn.execute(
            db.deals.update().where(db.deals.c.id == deal_id).values(contact_id=999_999)
        )
        conn.execute(
            db.contacts.update()
            .where(db.contacts.c.id == contact_id)
            .values(organization_id=999_999)
        )

    seed.repair_links(engine)

    with engine.connect() as conn:
        assert (
            conn.execute(
                select(db.deals.c.contact_id).where(db.deals.c.id == deal_id)
            ).scalar_one()
            is None
        )
        assert (
            conn.execute(
                select(db.contacts.c.organization_id).where(
                    db.contacts.c.id == contact_id
                )
            ).scalar_one()
            is None
        )
        # Links that were already valid, and every record, are left alone.
        others = (
            conn.execute(select(db.deals.c.contact_id).where(db.deals.c.id != deal_id))
            .scalars()
            .all()
        )
        assert others and all(other is not None for other in others)
    assert all(count > 0 for count in _counts(engine).values())


def test_api_serves_the_seeded_records(client_for, sign_in_as):
    from app.main import app

    with client_for(app, sign_in_as()) as client:
        organizations = client.get("/api/organizations").json()
        contacts = client.get("/api/contacts").json()
        deals = client.get("/api/deals").json()
        activities = client.get("/api/activities").json()
        settings = client.get("/api/settings").json()
        products = client.get("/api/products").json()
        bills = client.get("/api/bills").json()

    assert organizations and {"id", "name", "website", "industry", "notes"} <= set(
        organizations[0]
    )
    assert contacts and {"name", "email", "status"} <= set(contacts[0])
    assert deals and {
        "stage",
        "value_cents",
        "probability",
        "close_date",
        "position",
    } <= set(deals[0])
    assert activities and {"type", "description", "happened_at", "done"} <= set(
        activities[0]
    )
    assert settings["name"] == "Brightloop"
    assert settings["tax_rate_thousandths"] == 8875
    assert settings["updated_by"] == "priya@brightloop.example"
    assert products and {
        "name",
        "description",
        "price_cents",
        "active",
    } <= set(products[0])
    assert len(products) == 10
    assert bills and {
        "bill_number",
        "organization_name",
        "total_cents",
        "status",
    } <= set(bills[0])

    assert isinstance(activities[0]["happened_at"], str)
    assert isinstance(deals[0]["close_date"], str)
    assert datetime.fromisoformat(activities[0]["happened_at"])
    assert date.fromisoformat(deals[0]["close_date"])


def test_every_won_deal_of_the_last_year_has_one_invoice_whose_lines_add_up(
    engine,
):
    seed.ensure_seeded(engine)
    window = month_buckets.last_month_starts(date.today())[0]

    with engine.connect() as conn:
        won = conn.execute(
            select(db.deals.c.id, db.deals.c.value_cents).where(
                db.deals.c.stage == "Won",
                db.deals.c.close_date.is_not(None),
                db.deals.c.close_date >= window,
            )
        ).all()
        invoices = conn.execute(select(db.invoices)).mappings().all()
        lines = conn.execute(select(db.invoice_lines)).mappings().all()

    by_deal = defaultdict(list)
    for invoice in invoices:
        by_deal[invoice["deal_id"]].append(invoice)
    lines_by_invoice = defaultdict(list)
    for line in lines:
        lines_by_invoice[line["invoice_id"]].append(line)

    assert len(won) >= 11  # one deal can close outside the window on some days
    for deal_id, value_cents in won:
        mine = by_deal[deal_id]
        assert len(mine) == 1, f"deal {deal_id} has {len(mine)} invoices"
        invoice = mine[0]
        assert invoice["subtotal_cents"] == value_cents
        assert (
            sum(
                line["quantity"] * line["unit_price_cents"]
                for line in lines_by_invoice[invoice["id"]]
            )
            == value_cents
        )


def test_the_sample_invoices_spread_over_paid_part_paid_overdue_and_draft(engine):
    seed.ensure_seeded(engine)
    today = date.today()

    with engine.connect() as conn:
        issued = conn.execute(
            select(
                db.invoices.c.status,
                db.invoices.c.due_date,
                db.invoices.c.total_cents,
                func.coalesce(func.sum(db.payments.c.amount_cents), 0),
            )
            .select_from(
                db.invoices.outerjoin(
                    db.payments, db.payments.c.invoice_id == db.invoices.c.id
                )
            )
            .where(db.invoices.c.status == invoice_state.ISSUED)
            .group_by(db.invoices.c.id)
        ).all()
        drafts = conn.execute(
            select(func.count())
            .select_from(db.invoices)
            .where(db.invoices.c.status == invoice_state.DRAFT)
        ).scalar_one()

    shown = {
        invoice_state.display_status(status, total, paid, due, today)
        for status, due, total, paid in issued
    }
    assert {"paid", "part paid", "overdue"} <= shown
    assert drafts >= 1

    # Money still owed sits in every one of the five buckets, by different ages.
    owed = [(due, total - paid) for _, due, total, paid in issued if total > paid]
    assert owed
    buckets = {invoice_state.aging_bucket(due, today) for due, _ in owed}
    assert buckets == set(invoice_state.AGING_BUCKETS)
    ages = {invoice_state.days_overdue(due, today) for due, _ in owed if due < today}
    assert len(ages) >= 3


def test_the_sample_counts_are_pinned_for_the_figures_quoted_in_docs(engine):
    """The composition `docs/STATUS.md` quotes, taken from this run, not from memory."""
    seed.ensure_seeded(engine)
    today = date.today()

    with engine.connect() as conn:
        rows = conn.execute(
            select(
                db.invoices.c.status,
                db.invoices.c.due_date,
                db.invoices.c.total_cents,
                func.coalesce(func.sum(db.payments.c.amount_cents), 0),
            )
            .select_from(
                db.invoices.outerjoin(
                    db.payments, db.payments.c.invoice_id == db.invoices.c.id
                )
            )
            .group_by(db.invoices.c.id)
        ).all()
        payments = conn.execute(
            select(func.count()).select_from(db.payments)
        ).scalar_one()

    shown = Counter(
        invoice_state.display_status(status, total, paid, due, today)
        for status, due, total, paid in rows
    )
    assert dict(shown) == {
        invoice_state.PAID: 5,
        invoice_state.PART_PAID: 1,
        invoice_state.OVERDUE: 4,
        invoice_state.DRAFT: 2,
    }
    assert payments == 13


def test_the_organizations_with_invoices_carry_billing_addresses(engine):
    seed.ensure_seeded(engine)

    with engine.connect() as conn:
        without = conn.execute(
            select(db.organizations.c.name).where(
                db.organizations.c.billing_address.is_(None),
                db.organizations.c.id.in_(select(db.invoices.c.organization_id)),
            )
        ).all()

    assert without == []


def test_the_settings_row_comes_with_a_design_and_its_logo(engine):
    seed.ensure_seeded(engine)

    with engine.connect() as conn:
        row = (
            conn.execute(
                select(db.company_settings).where(db.company_settings.c.id == 1)
            )
            .mappings()
            .one()
        )

    assert row["invoice_design"] == documents.DEFAULT_INVOICE_DESIGN
    assert row["accent_color"] == documents.DEFAULT_ACCENT_COLOR
    assert row["logo_content_type"] == "image/png"
    assert images.content_type_of(row["logo_data"]) == "image/png"


def test_the_settings_row_carries_the_opening_cash_balance_pair(engine):
    seed.ensure_seeded(engine)

    with engine.connect() as conn:
        row = (
            conn.execute(
                select(db.company_settings).where(db.company_settings.c.id == 1)
            )
            .mappings()
            .one()
        )

    # Dated the day before the chart's first month, from this seed's own
    # clock: whatever day the reset runs, the line starts before every bucket.
    first_month = month_buckets.last_month_starts(date.today())[0]
    assert row["opening_balance_date"] == first_month - timedelta(days=1)
    assert row["opening_balance_date"] < first_month
    assert row["opening_balance_cents"] == seed.SAMPLE_OPENING_BALANCE_CENTS


def test_a_reset_restores_the_opening_cash_balance_pair(engine):
    seed.ensure_seeded(engine)
    with engine.begin() as conn:
        conn.execute(
            db.company_settings.update().values(
                opening_balance_cents=None, opening_balance_date=None
            )
        )

    seed.reset(engine)

    with engine.connect() as conn:
        row = (
            conn.execute(
                select(db.company_settings).where(db.company_settings.c.id == 1)
            )
            .mappings()
            .one()
        )
    assert row["opening_balance_cents"] == seed.SAMPLE_OPENING_BALANCE_CENTS
    assert row["opening_balance_date"] == (
        month_buckets.last_month_starts(date.today())[0] - timedelta(days=1)
    )


def test_a_reset_restores_the_copilots_model(engine):
    seed.ensure_seeded(engine)
    with engine.begin() as conn:
        conn.execute(db.company_settings.update().values(copilot_model="someone/else"))

    seed.reset(engine)

    assert _settings(engine)["copilot_model"] == "openrouter/free"


def test_payments_are_spread_across_the_year_the_charts_show(engine):
    seed.ensure_seeded(engine)
    window = month_buckets.last_month_starts(date.today())

    with engine.connect() as conn:
        paid_on = conn.execute(select(db.payments.c.paid_on)).scalars().all()

    assert paid_on
    assert all(window[0] <= day <= date.today() for day in paid_on)
    months = {month_buckets.month_key(day) for day in paid_on}
    assert len(months) >= 6
    assert len(months) <= len(window)


def test_the_next_invoice_number_is_not_one_the_seed_already_gave(engine):
    seed.ensure_seeded(engine)

    with engine.connect() as conn:
        numbers = (
            conn.execute(
                select(db.invoices.c.number).where(db.invoices.c.number.is_not(None))
            )
            .scalars()
            .all()
        )
        counter = conn.execute(
            select(db.number_counters.c.last_number).where(
                db.number_counters.c.kind == "invoice"
            )
        ).scalar_one()

    assert len(numbers) == 10
    assert sorted(numbers)[-1] == f"INV-{counter:04d}"


def _entries(connection, record_kind: str, record_id: int) -> list[dict]:
    """Every entry posted for one record, oldest first."""
    return [
        dict(row)
        for row in connection.execute(
            select(db.journal_entries)
            .where(
                db.journal_entries.c.record_kind == record_kind,
                db.journal_entries.c.record_id == record_id,
            )
            .order_by(db.journal_entries.c.id)
        ).mappings()
    ]


def _legs(connection, entry_id: int) -> set[tuple]:
    """One entry's lines as (account, debit, credit), either side empty."""
    return {
        (account, debit, credit)
        for account, debit, credit in connection.execute(
            select(
                db.journal_lines.c.account,
                db.journal_lines.c.debit_cents,
                db.journal_lines.c.credit_cents,
            ).where(db.journal_lines.c.entry_id == entry_id)
        ).all()
    }


def _expected_bill_legs(bill: dict) -> set[tuple]:
    """A bill's own entry: its category's expense account and Payable."""
    account = f"expense_{bill['category'].lower()}"
    return {
        (account, bill["total_cents"], None),
        ("payable", None, bill["total_cents"]),
    }


def test_every_sample_invoice_payment_and_bill_carries_its_entry(engine):
    """The books start complete: every money record in the sample posted its
    entry as it was inserted, on the record's own date and in the name of the
    teammate the record was added by."""
    seed.ensure_seeded(engine)

    with engine.connect() as conn:
        invoices = [dict(row) for row in conn.execute(select(db.invoices)).mappings()]
        payments = [dict(row) for row in conn.execute(select(db.payments)).mappings()]
        bills = [dict(row) for row in conn.execute(select(db.bills)).mappings()]

        issued = [invoice for invoice in invoices if invoice["status"] == "issued"]
        assert issued  # something to count
        for invoice in issued:
            [entry] = _entries(conn, "invoice", invoice["id"])
            assert entry["event"] == "issue_invoice"
            assert entry["entry_date"] == invoice["issue_date"]
            assert entry["created_by"] == invoice["created_by"]
            assert entry["reverses_entry_id"] is None
            assert _legs(conn, entry["id"]) == {
                ("receivable", invoice["total_cents"], None),
                ("revenue", None, invoice["subtotal_cents"]),
                ("tax_payable", None, invoice["tax_cents"]),
            }

        assert payments  # something to count
        for payment in payments:
            [entry] = _entries(conn, "payment", payment["id"])
            assert entry["event"] == "record_payment"
            assert entry["entry_date"] == payment["paid_on"]
            assert entry["created_by"] == payment["created_by"]
            assert _legs(conn, entry["id"]) == {
                ("cash", payment["amount_cents"], None),
                ("receivable", None, payment["amount_cents"]),
            }

        paid = [bill for bill in bills if bill["paid_date"] is not None]
        assert paid  # something to count
        for bill in paid:
            entries = _entries(conn, "bill", bill["id"])
            assert [entry["event"] for entry in entries] == ["add_bill", "pay_bill"]
            [billed, settled] = entries
            assert billed["entry_date"] == bill["bill_date"]
            assert settled["entry_date"] == bill["paid_date"]
            assert billed["created_by"] == bill["created_by"]
            assert _legs(conn, billed["id"]) == _expected_bill_legs(bill)
            assert _legs(conn, settled["id"]) == {
                ("payable", bill["total_cents"], None),
                ("cash", None, bill["total_cents"]),
            }


def test_sample_drafts_and_unpaid_bills_carry_only_the_entries_they_should(engine):
    """A draft invoice posts nothing and an unpaid bill posts no cash: only
    the records that moved money have entries, and none has a second one."""
    seed.ensure_seeded(engine)

    with engine.connect() as conn:
        invoices = [dict(row) for row in conn.execute(select(db.invoices)).mappings()]
        bills = [dict(row) for row in conn.execute(select(db.bills)).mappings()]

        drafts = [invoice for invoice in invoices if invoice["status"] != "issued"]
        assert drafts  # something to count
        for invoice in drafts:
            assert _entries(conn, "invoice", invoice["id"]) == []

        unpaid = [bill for bill in bills if bill["paid_date"] is None]
        assert unpaid  # something to count
        for bill in unpaid:
            [entry] = _entries(conn, "bill", bill["id"])
            assert entry["event"] == "add_bill"
            assert entry["entry_date"] == bill["bill_date"]
            assert _legs(conn, entry["id"]) == _expected_bill_legs(bill)


def test_the_sample_opening_pair_carries_its_entry(engine):
    """The opening cash balance posts Cash against Owner's equity on its own
    day, credited to whoever last changed the settings."""
    seed.ensure_seeded(engine)

    with engine.connect() as conn:
        settings = conn.execute(select(db.company_settings)).mappings().one()
        [entry] = _entries(conn, "settings", settings["id"])
        legs = _legs(conn, entry["id"])
        expected_cents = settings["opening_balance_cents"]
        recorded_on = settings["opening_balance_date"]
        recorded_by = settings["updated_by"]

    assert entry["event"] == "opening_balance"
    assert entry["entry_date"] == recorded_on
    assert entry["created_by"] == recorded_by
    assert entry["reverses_entry_id"] is None
    assert legs == {
        ("cash", expected_cents, None),
        ("owners_equity", None, expected_cents),
    }


def test_the_books_cash_equals_the_cash_flow_charts_balance_today(engine):
    """Criterion 4: on a fresh sample, the ledger's Cash today is the balance
    the cash flow chart shows for today. One seed, one clock — the seed's own
    `date.today()` — behind both figures, so they cannot disagree or flip at
    midnight between them."""
    seed.ensure_seeded(engine)
    today = date.today()

    with engine.connect() as conn:
        chart = cashflow.summary(conn, today)
        debits, credits = conn.execute(
            select(
                func.coalesce(func.sum(db.journal_lines.c.debit_cents), 0),
                func.coalesce(func.sum(db.journal_lines.c.credit_cents), 0),
            )
            .select_from(
                db.journal_lines.join(
                    db.journal_entries,
                    db.journal_lines.c.entry_id == db.journal_entries.c.id,
                )
            )
            .where(
                db.journal_lines.c.account == "cash",
                db.journal_entries.c.entry_date <= today,
            )
        ).one()

    assert chart["today_cents"] is not None
    assert int(debits) - int(credits) == chart["today_cents"]
