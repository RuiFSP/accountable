"""One invoice per accepted quote: the link from the invoice back to it.

The column is added empty — the sample links belong to the seed — and a unique
index makes a second invoice on the same quote impossible, void ones included,
on SQLite and Postgres alike. The column lands last on both, the way SQLite's
ALTER TABLE can only add it.

Revision ID: 0012
Revises: 0011
Create Date: 2026-11-29
"""

from alembic import op

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Plain DDL rather than add_column: the column carries the reference to
    # quotes, and SQLite has no ALTER for constraints outside batch mode.
    op.execute(
        "ALTER TABLE invoices ADD COLUMN quote_id INTEGER REFERENCES quotes (id)"
    )
    op.create_index("uq_invoices_quote", "invoices", ["quote_id"], unique=True)


def downgrade() -> None:
    op.drop_index("uq_invoices_quote", table_name="invoices")
    op.drop_column("invoices", "quote_id")
