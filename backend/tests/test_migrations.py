from datetime import date

import pytest
from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory
from app import db
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.exc import IntegrityError
from test_books_checks import (
    assert_every_entry_balances,
    assert_payable_equals_the_unpaid_bills,
    assert_receivable_equals_what_the_invoices_say_is_still_owed,
    assert_the_books_balance,
)

RECORD_TABLES = (
    "organizations",
    "contacts",
    "deals",
    "activities",
    "products",
    "bills",
)
# The four that already existed when 0002 added their attribution columns.
ATTRIBUTED_TABLES = ("organizations", "contacts", "deals", "activities")
SETTINGS_TABLE = "company_settings"
# Every table the metadata defines, so a later area's table is covered without
# this list being edited again.
TABLES = tuple(table.name for table in db.metadata.sorted_tables)


def alembic_config(connection=None, url=None) -> Config:
    config = Config(str(db.BACKEND_DIR / "alembic.ini"))
    if connection is not None:
        config.attributes["connection"] = connection
    if url is not None:
        config.set_main_option("sqlalchemy.url", url)
    return config


def head_revision() -> str:
    """The one revision the migrations end at."""
    head = ScriptDirectory.from_config(alembic_config()).get_current_head()
    assert head is not None
    return head


def columns(engine, table) -> list[tuple]:
    return [
        (column["name"], str(column["type"]), column["nullable"], column["primary_key"])
        for column in inspect(engine).get_columns(table)
    ]


def foreign_keys(engine, table) -> list[tuple]:
    return sorted(
        (
            tuple(foreign_key["constrained_columns"]),
            foreign_key["referred_table"],
            tuple(foreign_key["referred_columns"]),
        )
        for foreign_key in inspect(engine).get_foreign_keys(table)
    )


def insert_one_of_each(connection) -> None:
    connection.execute(text("INSERT INTO organizations (name) VALUES ('Keep Me')"))
    connection.execute(
        text("INSERT INTO contacts (name, status) VALUES ('Keep Person', 'lead')")
    )
    connection.execute(
        text(
            "INSERT INTO deals (name, stage, value_cents, probability, position) "
            "VALUES ('Keep Deal', 'New', 100, 10, 0)"
        )
    )
    connection.execute(
        text(
            "INSERT INTO activities (type, description, happened_at, done) "
            "VALUES ('note', 'Keep Note', '2026-01-01 09:00:00', 0)"
        )
    )


def assert_kept_its_rows_and_gained_settings(connection) -> None:
    for table in ATTRIBUTED_TABLES:
        assert connection.execute(text(f"SELECT COUNT(*) FROM {table}")).scalar() == 1
    assert connection.execute(text("SELECT COUNT(*) FROM products")).scalar() == 0
    assert connection.execute(text("SELECT COUNT(*) FROM bills")).scalar() == 0
    settings = connection.execute(
        text(
            "SELECT name, updated_by, invoice_design, accent_color, "
            "logo_content_type FROM company_settings WHERE id = 1"
        )
    ).one()
    # A database with no settings row starts as Brightloop, logo and all.
    assert settings == (
        "Brightloop",
        "priya@brightloop.example",
        "classic",
        "#073B4C",
        "image/png",
    )


def test_migrations_build_exactly_the_schema_the_tables_define():
    # In-memory engines: a disk commit costs ~180ms on this filesystem, and
    # the intent caps every unit test at a second.
    migrated = create_engine("sqlite:///:memory:")
    db.prepare(migrated)
    defined = create_engine("sqlite:///:memory:")
    db.metadata.create_all(defined)

    for table in TABLES:
        assert columns(migrated, table) == columns(defined, table)
        assert foreign_keys(migrated, table) == foreign_keys(defined, table)


def test_database_from_before_the_change_upgrades_and_keeps_its_rows():
    engine = create_engine("sqlite:///:memory:")
    # The schema as it stood before this change: the first migration, then
    # no version table — exactly what create_all used to build.
    with engine.connect() as connection:
        command.upgrade(alembic_config(connection=connection), "0001")
    with engine.begin() as connection:
        connection.execute(text("DROP TABLE alembic_version"))
        insert_one_of_each(connection)

    db.prepare(engine)

    with engine.connect() as connection:
        assert (
            connection.execute(text("SELECT version_num FROM alembic_version")).scalar()
            == head_revision()
        )
        assert (
            connection.execute(text("SELECT created_by FROM organizations")).scalar()
            is None
        )
        assert_kept_its_rows_and_gained_settings(connection)
    for table in ATTRIBUTED_TABLES:
        names = [column["name"] for column in inspect(engine).get_columns(table)]
        assert "created_by" in names
        assert "updated_by" in names
    products = [column["name"] for column in inspect(engine).get_columns("products")]
    assert products == [
        "id",
        "name",
        "description",
        "price_cents",
        "active",
        "created_by",
        "updated_by",
    ]
    bills = [column["name"] for column in inspect(engine).get_columns("bills")]
    assert bills == [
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
    assert foreign_keys(engine, "bills") == [
        (("organization_id",), "organizations", ("id",))
    ]


def test_0002_schema_without_a_version_table_reaches_head_and_keeps_its_rows():
    engine = create_engine("sqlite:///:memory:")
    with engine.connect() as connection:
        command.upgrade(alembic_config(connection=connection), "0002")
    with engine.begin() as connection:
        connection.execute(text("DROP TABLE alembic_version"))
        insert_one_of_each(connection)

    db.prepare(engine)

    with engine.connect() as connection:
        assert (
            connection.execute(text("SELECT version_num FROM alembic_version")).scalar()
            == head_revision()
        )
        assert_kept_its_rows_and_gained_settings(connection)
    assert SETTINGS_TABLE in inspect(engine).get_table_names()


def test_products_schema_without_a_version_table_reaches_head_and_gains_settings():
    engine = create_engine("sqlite:///:memory:")
    with engine.connect() as connection:
        command.upgrade(alembic_config(connection=connection), "0003")
    with engine.begin() as connection:
        connection.execute(text("DROP TABLE alembic_version"))
        insert_one_of_each(connection)
        connection.execute(
            text(
                "INSERT INTO products (name, price_cents, active) "
                "VALUES ('Keep Product', 4950, 1)"
            )
        )

    db.prepare(engine)

    with engine.connect() as connection:
        assert (
            connection.execute(text("SELECT version_num FROM alembic_version")).scalar()
            == head_revision()
        )
        assert connection.execute(text("SELECT COUNT(*) FROM products")).scalar() == 1
        settings = connection.execute(
            text("SELECT name FROM company_settings WHERE id = 1")
        ).scalar_one()
        assert settings == "Brightloop"
    assert SETTINGS_TABLE in inspect(engine).get_table_names()


def test_current_schema_without_a_version_table_is_stamped_at_head():
    engine = create_engine("sqlite:///:memory:")
    db.metadata.create_all(engine)
    assert "alembic_version" not in inspect(engine).get_table_names()
    with engine.begin() as connection:
        insert_one_of_each(connection)

    db.prepare(engine)

    with engine.connect() as connection:
        assert (
            connection.execute(text("SELECT version_num FROM alembic_version")).scalar()
            == head_revision()
        )
        assert_kept_its_rows_and_gained_settings(connection)


@pytest.mark.parametrize("revision", ["0001", "0002", "0003", "0004", "0005"])
def test_a_database_at_an_earlier_revision_upgrades_keeps_its_rows_and_gains_the_documents_defaults(
    revision,
):
    engine = create_engine("sqlite:///:memory:")
    with engine.connect() as connection:
        command.upgrade(alembic_config(connection=connection), revision)
    with engine.begin() as connection:
        insert_one_of_each(connection)
        if revision in ("0004", "0005"):
            # A settings row that predates the Documents section.
            connection.execute(
                text(
                    "INSERT INTO company_settings "
                    "(id, name, tax_rate_thousandths, payment_terms_days, "
                    "updated_by, updated_at) "
                    "VALUES (1, 'Earlier Co', 0, 0, 'someone@example.com', "
                    "'2026-01-01 09:00:00')"
                )
            )

    db.prepare(engine)

    with engine.connect() as connection:
        assert (
            connection.execute(text("SELECT version_num FROM alembic_version")).scalar()
            == head_revision()
        )
        for table in ATTRIBUTED_TABLES:
            assert (
                connection.execute(text(f"SELECT COUNT(*) FROM {table}")).scalar() == 1
            )
        name, design, accent, logo_type = connection.execute(
            text(
                "SELECT name, invoice_design, accent_color, logo_content_type "
                "FROM company_settings WHERE id = 1"
            )
        ).one()
        expected_name = "Earlier Co" if revision in ("0004", "0005") else "Brightloop"
        assert name == expected_name
        if revision in ("0004", "0005"):
            # A row that predates the Documents section keeps what it has and
            # gains the design, the accent and no logo.
            assert (design, accent, logo_type) == ("classic", "#073B4C", None)
        else:
            # A database with no settings row starts as Brightloop, logo and all.
            assert (design, accent, logo_type) == ("classic", "#073B4C", "image/png")


def test_0005_schema_without_a_version_table_reaches_head_and_keeps_its_rows():
    engine = create_engine("sqlite:///:memory:")
    with engine.connect() as connection:
        command.upgrade(alembic_config(connection=connection), "0005")
    with engine.begin() as connection:
        connection.execute(text("DROP TABLE alembic_version"))
        insert_one_of_each(connection)
        connection.execute(
            text("INSERT INTO number_counters (kind, last_number) VALUES ('quote', 7)")
        )

    db.prepare(engine)

    with engine.connect() as connection:
        assert (
            connection.execute(text("SELECT version_num FROM alembic_version")).scalar()
            == head_revision()
        )
        assert (
            connection.execute(
                text("SELECT last_number FROM number_counters WHERE kind = 'quote'")
            ).scalar()
            == 7
        )
        assert_kept_its_rows_and_gained_settings(connection)
        assert connection.execute(text("SELECT COUNT(*) FROM quotes")).scalar() == 0
    assert "quote_lines" in inspect(engine).get_table_names()


def test_a_0005_database_upgrades_to_head_and_keeps_its_rows():
    engine = create_engine("sqlite:///:memory:")
    with engine.connect() as connection:
        command.upgrade(alembic_config(connection=connection), "0005")
    with engine.begin() as connection:
        insert_one_of_each(connection)

    db.prepare(engine)

    with engine.connect() as connection:
        assert (
            connection.execute(text("SELECT version_num FROM alembic_version")).scalar()
            == head_revision()
        )
        assert_kept_its_rows_and_gained_settings(connection)
        for table in (
            "quotes",
            "quote_lines",
            "bills",
            "invoices",
            "invoice_lines",
            "payments",
        ):
            assert table in inspect(engine).get_table_names()


def test_a_0010_database_upgrades_to_0011_keeping_its_rows_with_no_opening_balance():
    engine = create_engine("sqlite:///:memory:")
    with engine.connect() as connection:
        command.upgrade(alembic_config(connection=connection), "0010")
    with engine.begin() as connection:
        insert_one_of_each(connection)
        connection.execute(
            text(
                "INSERT INTO company_settings "
                "(id, name, tax_rate_thousandths, payment_terms_days, "
                "updated_by, updated_at) "
                "VALUES (1, 'Earlier Co', 0, 0, 'someone@example.com', "
                "'2026-01-01 09:00:00')"
            )
        )

    db.prepare(engine)

    with engine.connect() as connection:
        assert (
            connection.execute(text("SELECT version_num FROM alembic_version")).scalar()
            == head_revision()
        )
        assert (
            connection.execute(text("SELECT COUNT(*) FROM organizations")).scalar() == 1
        )
        row = connection.execute(
            text(
                "SELECT name, opening_balance_cents, opening_balance_date "
                "FROM company_settings WHERE id = 1"
            )
        ).one()
    # The row keeps what it has and gains no opening balance.
    assert row == ("Earlier Co", None, None)


def test_a_0013_database_upgrades_to_0014_with_the_model_default():
    engine = create_engine("sqlite:///:memory:")
    with engine.connect() as connection:
        command.upgrade(alembic_config(connection=connection), "0013")
    with engine.begin() as connection:
        insert_one_of_each(connection)
        connection.execute(
            text(
                "INSERT INTO company_settings "
                "(id, name, tax_rate_thousandths, payment_terms_days, "
                "updated_by, updated_at) "
                "VALUES (1, 'Earlier Co', 0, 0, 'someone@example.com', "
                "'2026-01-01 09:00:00')"
            )
        )

    db.prepare(engine)

    column = next(
        column
        for column in inspect(engine).get_columns("company_settings")
        if column["name"] == "copilot_model"
    )
    with engine.connect() as connection:
        assert (
            connection.execute(text("SELECT version_num FROM alembic_version")).scalar()
            == head_revision()
        )
        assert (
            connection.execute(text("SELECT COUNT(*) FROM organizations")).scalar() == 1
        )
        model = connection.execute(
            text("SELECT copilot_model FROM company_settings WHERE id = 1")
        ).scalar()
    # Non-null, with the default the migration gives the row it lands on.
    assert column["nullable"] is False
    assert "openrouter/free" in str(column["default"])
    assert model == "openrouter/free"


def _money_records(connection) -> None:
    """A 0012 database holding every kind of record the backfill posts: an
    issued invoice, a void one and a draft, a payment against the issued one, a
    paid bill and an unpaid one, and the settings' opening pair."""
    connection.execute(text("INSERT INTO organizations (name) VALUES ('Keep Me')"))
    connection.execute(
        text(
            "INSERT INTO invoices (deal_id, organization_id, status, issue_date, "
            "subtotal_cents, tax_label, tax_rate_thousandths, tax_cents, "
            "total_cents, created_by, updated_by) VALUES "
            "(1, 1, 'issued', '2026-05-04', 100000, 'Sales tax', 8875, 8875, "
            "108875, 'sam@brightloop.example', 'sam@brightloop.example')"
        )
    )
    connection.execute(
        text(
            "INSERT INTO invoices (deal_id, organization_id, status, issue_date, "
            "subtotal_cents, tax_cents, total_cents, created_by) VALUES "
            "(1, 1, 'void', '2026-05-05', 50000, 4438, 54438, "
            "'sam@brightloop.example')"
        )
    )
    connection.execute(
        text(
            "INSERT INTO invoices (deal_id, organization_id, status, "
            "subtotal_cents, created_by) VALUES "
            "(2, 1, 'draft', 120000, 'sam@brightloop.example')"
        )
    )
    connection.execute(
        text(
            "INSERT INTO payments (invoice_id, paid_on, amount_cents, method, "
            "created_by) VALUES (1, '2026-06-01', 40000, 'card', "
            "'priya@brightloop.example')"
        )
    )
    connection.execute(
        text(
            "INSERT INTO bills (organization_id, bill_number, bill_date, "
            "due_date, category, amount_cents, tax_cents, total_cents, "
            "paid_date, created_by) VALUES "
            "(1, 'KS-001', '2026-04-02', '2026-05-02', 'Software', 49000, "
            "3920, 52920, '2026-04-08', 'alex@brightloop.example')"
        )
    )
    connection.execute(
        text(
            "INSERT INTO bills (organization_id, bill_number, bill_date, "
            "due_date, category, amount_cents, tax_cents, total_cents, "
            "created_by) VALUES "
            "(1, 'KS-002', '2026-07-09', '2026-08-08', 'Travel', 64000, "
            "5120, 69120, 'alex@brightloop.example')"
        )
    )
    connection.execute(
        text(
            "INSERT INTO company_settings (id, name, tax_rate_thousandths, "
            "payment_terms_days, invoice_design, accent_color, "
            "opening_balance_cents, opening_balance_date, updated_by, "
            "updated_at) VALUES (1, 'Earlier Co', 8875, 30, 'classic', "
            "'#073B4C', 2500000, '2026-01-01', 'priya@brightloop.example', "
            "'2026-01-01 09:00:00')"
        )
    )


def _entries(connection, record_kind: str, record_id: int) -> list[dict]:
    stmt = (
        db.journal_entries.select()
        .where(
            db.journal_entries.c.record_kind == record_kind,
            db.journal_entries.c.record_id == record_id,
        )
        .order_by(db.journal_entries.c.id)
    )
    return [dict(row) for row in connection.execute(stmt).mappings()]


def _legs(connection, entry_id: int) -> set[tuple]:
    stmt = db.journal_lines.select().where(db.journal_lines.c.entry_id == entry_id)
    return {
        (row["account"], row["debit_cents"], row["credit_cents"])
        for row in connection.execute(stmt).mappings()
    }


def test_a_0012_database_with_records_upgrades_to_0013_posting_the_books():
    """The backfill gives the records already there their entries with the
    dates, accounts and attribution the rows themselves carry, and the four
    checks hold on the result. A void invoice and a draft post nothing."""
    engine = create_engine("sqlite:///:memory:")
    with engine.connect() as connection:
        command.upgrade(alembic_config(connection=connection), "0012")
    with engine.begin() as connection:
        _money_records(connection)

    db.prepare(engine)

    with engine.connect() as connection:
        assert (
            connection.execute(text("SELECT version_num FROM alembic_version")).scalar()
            == head_revision()
        )
        for table, kept in (
            ("organizations", 1),
            ("invoices", 3),
            ("payments", 1),
            ("bills", 2),
            ("company_settings", 1),
        ):
            assert (
                connection.execute(text(f"SELECT COUNT(*) FROM {table}")).scalar()
                == kept
            )

        assert_every_entry_balances(connection)
        assert_the_books_balance(connection)
        assert_receivable_equals_what_the_invoices_say_is_still_owed(connection)
        assert_payable_equals_the_unpaid_bills(connection)

        [issue] = _entries(connection, "invoice", 1)
        assert issue["event"] == "issue_invoice"
        assert issue["entry_date"] == date(2026, 5, 4)
        assert issue["created_by"] == "sam@brightloop.example"
        assert issue["reverses_entry_id"] is None
        assert _legs(connection, issue["id"]) == {
            ("receivable", 108875, None),
            ("revenue", None, 100000),
            ("tax_payable", None, 8875),
        }
        # The void one nets to nothing and the draft never moved money.
        assert _entries(connection, "invoice", 2) == []
        assert _entries(connection, "invoice", 3) == []

        [payment] = _entries(connection, "payment", 1)
        assert payment["event"] == "record_payment"
        assert payment["entry_date"] == date(2026, 6, 1)
        assert payment["created_by"] == "priya@brightloop.example"
        assert _legs(connection, payment["id"]) == {
            ("cash", 40000, None),
            ("receivable", None, 40000),
        }

        paid, waiting = _entries(connection, "bill", 1), _entries(connection, "bill", 2)
        assert [entry["event"] for entry in paid] == ["add_bill", "pay_bill"]
        assert paid[0]["entry_date"] == date(2026, 4, 2)
        assert paid[1]["entry_date"] == date(2026, 4, 8)
        assert {entry["created_by"] for entry in paid} == {"alex@brightloop.example"}
        assert _legs(connection, paid[0]["id"]) == {
            ("expense_software", 52920, None),
            ("payable", None, 52920),
        }
        assert _legs(connection, paid[1]["id"]) == {
            ("payable", 52920, None),
            ("cash", None, 52920),
        }
        assert [entry["event"] for entry in waiting] == ["add_bill"]
        assert waiting[0]["entry_date"] == date(2026, 7, 9)
        assert _legs(connection, waiting[0]["id"]) == {
            ("expense_travel", 69120, None),
            ("payable", None, 69120),
        }

        [opening] = _entries(connection, "settings", 1)
        assert opening["event"] == "opening_balance"
        assert opening["entry_date"] == date(2026, 1, 1)
        assert opening["created_by"] == "priya@brightloop.example"
        assert _legs(connection, opening["id"]) == {
            ("cash", 2500000, None),
            ("owners_equity", None, 2500000),
        }

        # Six entries: the issued invoice, the payment, the paid bill's two,
        # the waiting bill's one and the opening pair.
        total = connection.execute(
            text("SELECT COUNT(*) FROM journal_entries")
        ).scalar()
        assert total == 6


def test_the_migrations_have_one_head():
    script = ScriptDirectory.from_config(alembic_config())
    assert len(script.get_heads()) == 1


def test_the_quote_link_is_unique_so_one_quote_is_billed_once():
    engine = create_engine("sqlite:///:memory:")
    db.metadata.create_all(engine)
    assert ("quote_id", "INTEGER", True, False) in columns(engine, "invoices")

    def invoice(deal_id, quote_id):
        return {
            "deal_id": deal_id,
            "organization_id": 1,
            "status": "issued",
            "subtotal_cents": 120_000,
            "quote_id": quote_id,
        }

    with engine.begin() as connection:
        connection.execute(db.invoices.insert().values(**invoice(1, 9)))
        with pytest.raises(IntegrityError):
            connection.execute(db.invoices.insert().values(**invoice(2, 9)))
        # The invoices made on a deal carry no quote: many NULLs are allowed.
        connection.execute(db.invoices.insert().values(**invoice(3, None)))
        connection.execute(db.invoices.insert().values(**invoice(4, None)))
    assert "uq_invoices_quote" in {
        index["name"] for index in inspect(engine).get_indexes("invoices")
    }


def test_a_0011_database_upgrades_to_0012_keeping_its_rows():
    engine = create_engine("sqlite:///:memory:")
    with engine.connect() as connection:
        command.upgrade(alembic_config(connection=connection), "0011")
    with engine.begin() as connection:
        insert_one_of_each(connection)
        connection.execute(
            text(
                "INSERT INTO invoices (deal_id, organization_id, status, subtotal_cents) "
                "VALUES (1, 1, 'draft', 120000)"
            )
        )

    db.prepare(engine)

    with engine.connect() as connection:
        assert (
            connection.execute(text("SELECT version_num FROM alembic_version")).scalar()
            == head_revision()
        )
        assert connection.execute(text("SELECT COUNT(*) FROM invoices")).scalar() == 1
        # The invoice that predates the link keeps it empty.
        assert (
            connection.execute(text("SELECT quote_id FROM invoices")).scalar() is None
        )
    assert "quote_id" in [
        column["name"] for column in inspect(engine).get_columns("invoices")
    ]


def test_an_unversioned_schema_stamps_the_revision_its_tables_match():
    at_0011 = create_engine("sqlite:///:memory:")
    with at_0011.connect() as connection:
        command.upgrade(alembic_config(connection=connection), "0011")
    with at_0011.begin() as connection:
        connection.execute(text("DROP TABLE alembic_version"))
        insert_one_of_each(connection)
    at_0012 = create_engine("sqlite:///:memory:")
    with at_0012.connect() as connection:
        command.upgrade(alembic_config(connection=connection), "0012")
    with at_0012.begin() as connection:
        connection.execute(text("DROP TABLE alembic_version"))
        insert_one_of_each(connection)
    at_0013 = create_engine("sqlite:///:memory:")
    with at_0013.connect() as connection:
        command.upgrade(alembic_config(connection=connection), "0013")
    with at_0013.begin() as connection:
        connection.execute(text("DROP TABLE alembic_version"))
        insert_one_of_each(connection)
    current = create_engine("sqlite:///:memory:")
    db.metadata.create_all(current)

    # A schema carrying the settings' model column is at 0014 whatever else it
    # carries, one carrying the books at 0013, and one without them stamps 0012
    # rather than skipping the migration it needs.
    assert db._unversioned_revision(at_0011) == "0011"
    assert db._unversioned_revision(at_0012) == "0012"
    assert db._unversioned_revision(at_0013) == "0013"
    assert db._unversioned_revision(current) == "0014"

    # The stamp is where the upgrade starts, so the row above still gets there.
    db.prepare(at_0011)
    with at_0011.connect() as connection:
        assert (
            connection.execute(text("SELECT version_num FROM alembic_version")).scalar()
            == head_revision()
        )
        assert (
            connection.execute(text("SELECT COUNT(*) FROM organizations")).scalar() == 1
        )


def test_postgres_offline_sql_adds_the_tables_the_columns_and_row_level_security(
    capsys,
):
    config = alembic_config(url="postgresql://user:pass@localhost:5432/accountable")
    command.upgrade(config, "head", sql=True)

    sql = capsys.readouterr().out
    assert "CREATE TABLE company_settings" in sql
    created = sql[
        sql.index("CREATE TABLE company_settings") : sql.index(
            "ALTER TABLE company_settings ENABLE ROW LEVEL SECURITY"
        )
    ]
    for column in (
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
    ):
        assert f"\n    {column} " in created
    for table in ATTRIBUTED_TABLES:
        assert f"ALTER TABLE {table} ADD COLUMN created_by" in sql
        assert f"ALTER TABLE {table} ADD COLUMN updated_by" in sql
    for table in (*TABLES, "alembic_version"):
        assert f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY" in sql
    assert "CREATE TABLE products" in sql
    for column in ("name", "description", "price_cents", "active"):
        assert f"{column} " in sql.split("CREATE TABLE products")[1]
    assert "CREATE TABLE number_counters" in sql
    for column in ("kind", "last_number"):
        assert f"{column} " in sql.split("CREATE TABLE number_counters")[1]
    assert "CREATE TABLE invoices" in sql
    for column in ("number", "deal_id", "organization_id", "status", "bill_to_name"):
        assert f"{column} " in sql.split("CREATE TABLE invoices")[1]
    # The link back to the quote: the column, its reference and its index.
    assert "ALTER TABLE invoices ADD COLUMN quote_id" in sql
    assert "REFERENCES quotes (id)" in sql
    assert "CREATE UNIQUE INDEX uq_invoices_quote ON invoices (quote_id)" in sql
    assert "CREATE TABLE invoice_lines" in sql
    assert "CREATE TABLE payments" in sql
    assert "CREATE TABLE quotes" in sql
    quote_block = sql.split("CREATE TABLE quotes")[1].split("CREATE TABLE quote_lines")[
        0
    ]
    for column in (
        "number",
        "deal_id",
        "status",
        "created_at",
        "valid_until",
        "tax_label",
        "tax_rate_thousandths",
        "created_by",
        "updated_by",
    ):
        assert f"{column} " in quote_block
    assert "CREATE TABLE quote_lines" in sql
    for column in (
        "quote_id",
        "product_id",
        "product_name",
        "description",
        "quantity",
        "unit_price_cents",
        "position",
    ):
        assert f"{column} " in sql.split("CREATE TABLE quote_lines")[1]
    assert "CREATE TABLE bills" in sql
    created_bills = sql[
        sql.index("CREATE TABLE bills") : sql.index(
            "ALTER TABLE bills ENABLE ROW LEVEL SECURITY"
        )
    ]
    for column in (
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
    ):
        assert f"\n    {column} " in created_bills
    assert "REFERENCES organizations (id)" in created_bills
    # The books: both tables with their columns and the entry a reversal names.
    assert "CREATE TABLE journal_entries" in sql
    created_entries = sql[
        sql.index("CREATE TABLE journal_entries") : sql.index(
            "ALTER TABLE journal_entries ENABLE ROW LEVEL SECURITY"
        )
    ]
    for column in (
        "entry_date",
        "event",
        "record_kind",
        "record_id",
        "reverses_entry_id",
        "created_by",
    ):
        assert f"\n    {column} " in created_entries
    assert "REFERENCES journal_entries (id)" in created_entries
    assert "CREATE TABLE journal_lines" in sql
    created_lines = sql[
        sql.index("CREATE TABLE journal_lines") : sql.index(
            "ALTER TABLE journal_lines ENABLE ROW LEVEL SECURITY"
        )
    ]
    for column in ("entry_id", "account", "debit_cents", "credit_cents"):
        assert f"\n    {column} " in created_lines
    # The Copilot's model column, added to the settings table with its default.
    assert "ALTER TABLE company_settings ADD COLUMN copilot_model" in sql
    assert "DEFAULT 'openrouter/free'" in sql
    # The backfill is data, so it is absent from the rendered SQL.
    assert "INSERT INTO journal_entries" not in sql
