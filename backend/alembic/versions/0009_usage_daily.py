"""usage_daily: anonymous daily usage counters (M2 step 3, D6).

One row per day (Europe/Oslo) and counter name, with a count. There is no device id, so the
counters can't be tied to anyone (spec §8.8). They give the digest open rate and the «Feil
plassering?» rate in §13; the other beta metrics come from the existing tables.

Revision ID: 0009
Revises: 0008
Create Date: 2026-12-03
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0009"
down_revision: str | None = "0008"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("""
        CREATE TABLE usage_daily (
          day    DATE NOT NULL,
          name   TEXT NOT NULL,
          count  INTEGER NOT NULL CHECK (count >= 0),
          PRIMARY KEY (day, name)
        )
    """)


def downgrade() -> None:
    op.execute("DROP TABLE usage_daily")
