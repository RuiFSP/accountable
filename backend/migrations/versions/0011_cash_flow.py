"""The opening cash balance: the pair the cash flow chart's line starts from.

A database whose settings predate this change gains no opening balance
(company-settings decision 18): both columns are added empty and nothing else
is written — the sample row belongs to the seed.

Revision ID: 0011
Revises: 0010
Create Date: 2026-11-28
"""

import sqlalchemy as sa
from alembic import op

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "company_settings",
        sa.Column("opening_balance_cents", sa.Integer(), nullable=True),
    )
    op.add_column(
        "company_settings",
        sa.Column("opening_balance_date", sa.Date(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("company_settings", "opening_balance_date")
    op.drop_column("company_settings", "opening_balance_cents")
