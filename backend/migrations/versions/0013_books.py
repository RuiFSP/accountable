"""The books: two tables for the entries and their lines, and the backfill that
gives the records already in a database their entries.

The backfill takes everything from the rows themselves — dates, amounts,
accounts and who to credit — through the same posting code the routes and the
seed use, so an upgraded copy carries exactly what a seeded one would. A void
invoice nets to nothing and posts nothing, and an opening pair of zero cents
posts nothing either.

Revision ID: 0013
Revises: 0012
Create Date: 2026-11-29
"""

import sqlalchemy as sa
from alembic import context, op

revision = "0013"
down_revision = "0012"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "journal_entries",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("entry_date", sa.Date(), nullable=False),
        sa.Column("event", sa.String(), nullable=False),
        sa.Column("record_kind", sa.String(), nullable=False),
        sa.Column("record_id", sa.Integer(), nullable=False),
        sa.Column("reverses_entry_id", sa.Integer(), nullable=True),
        sa.Column("created_by", sa.String(), nullable=True),
        sa.ForeignKeyConstraint(["reverses_entry_id"], ["journal_entries.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "journal_lines",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("entry_id", sa.Integer(), nullable=False),
        sa.Column("account", sa.String(), nullable=False),
        sa.Column("debit_cents", sa.Integer(), nullable=True),
        sa.Column("credit_cents", sa.Integer(), nullable=True),
        sa.ForeignKeyConstraint(["entry_id"], ["journal_entries.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    if op.get_bind().dialect.name == "postgresql":
        op.execute("ALTER TABLE journal_entries ENABLE ROW LEVEL SECURITY")
        op.execute("ALTER TABLE journal_lines ENABLE ROW LEVEL SECURITY")
    if context.is_offline_mode():
        # Offline rendering has no rows to read: the SQL is the whole reply.
        return
    _backfill(op.get_bind())


def _backfill(connection) -> None:
    """Post an entry for every record already in the database, in the order
    the plan names: issued invoices, payments, bills with their paid entries,
    then the settings' opening pair."""
    from app import books, db, invoice_state
    from sqlalchemy import select

    for invoice in connection.execute(
        select(db.invoices).where(db.invoices.c.status == invoice_state.ISSUED)
    ).mappings():
        books.post(
            connection,
            entry_date=invoice["issue_date"],
            event="issue_invoice",
            record_kind="invoice",
            record_id=invoice["id"],
            lines=books.issue_lines(
                int(invoice["subtotal_cents"] or 0),
                int(invoice["tax_cents"] or 0),
                int(invoice["total_cents"] or 0),
            ),
            user=invoice["created_by"] or invoice["updated_by"],
        )

    for payment in connection.execute(select(db.payments)).mappings():
        books.post(
            connection,
            entry_date=payment["paid_on"],
            event="record_payment",
            record_kind="payment",
            record_id=payment["id"],
            lines=books.payment_lines(int(payment["amount_cents"])),
            user=payment["created_by"],
        )

    for bill in connection.execute(select(db.bills)).mappings():
        total_cents = int(bill["total_cents"])
        books.post(
            connection,
            entry_date=bill["bill_date"],
            event="add_bill",
            record_kind="bill",
            record_id=bill["id"],
            lines=books.bill_lines(bill["category"], total_cents),
            user=bill["created_by"],
        )
        if bill["paid_date"] is not None:
            books.post(
                connection,
                entry_date=bill["paid_date"],
                event="pay_bill",
                record_kind="bill",
                record_id=bill["id"],
                lines=books.paid_lines(total_cents),
                user=bill["created_by"],
            )

    settings = (
        connection.execute(
            # The columns this backfill needs, named one by one: a migration
            # runs at its own revision, before later ones add their columns,
            # so it must not read the row as today's metadata defines it.
            select(
                db.company_settings.c.id,
                db.company_settings.c.opening_balance_cents,
                db.company_settings.c.opening_balance_date,
                db.company_settings.c.updated_by,
            ).where(db.company_settings.c.id == 1)
        )
        .mappings()
        .first()
    )
    if settings is None:
        return
    cents = settings["opening_balance_cents"]
    day = settings["opening_balance_date"]
    if cents is None or day is None:
        return
    books.post(
        connection,
        entry_date=day,
        event="opening_balance",
        record_kind="settings",
        record_id=settings["id"],
        lines=books.opening_lines(int(cents)),
        user=settings["updated_by"],
    )


def downgrade() -> None:
    if op.get_bind().dialect.name == "postgresql":
        op.execute("ALTER TABLE journal_lines DISABLE ROW LEVEL SECURITY")
        op.execute("ALTER TABLE journal_entries DISABLE ROW LEVEL SECURITY")
    op.drop_table("journal_lines")
    op.drop_table("journal_entries")
