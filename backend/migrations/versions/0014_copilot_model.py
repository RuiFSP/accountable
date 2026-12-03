"""The Copilot's model name: a column on the settings row, with the default
every settings row that predates it gains.

The column is non-null with the server default, so a database upgraded from
0013 carries `openrouter/free` on the row it already has (company-settings
decision 28).

Revision ID: 0014
Revises: 0013
Create Date: 2026-12-03
"""

import sqlalchemy as sa
from alembic import op

revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None

DEFAULT_COPILOT_MODEL = "openrouter/free"


def upgrade() -> None:
    op.add_column(
        "company_settings",
        sa.Column(
            "copilot_model",
            sa.String(),
            nullable=False,
            server_default=DEFAULT_COPILOT_MODEL,
        ),
    )


def downgrade() -> None:
    op.drop_column("company_settings", "copilot_model")
