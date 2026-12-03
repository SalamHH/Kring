"""job_runs: the last day a daily job ran (M2 step 4, D12).

One row per job, with the day (Europe/Oslo) it last ran. The retention job claims its day here in
the same transaction as its deletions, so it runs at most once a day, across restarts, and a
failed run is retried next cycle.

Revision ID: 0010
Revises: 0009
Create Date: 2026-12-03
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0010"
down_revision: str | None = "0009"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("""
        CREATE TABLE job_runs (
          job          TEXT PRIMARY KEY,
          last_day     DATE NOT NULL,
          last_run_at  TIMESTAMPTZ NOT NULL
        )
    """)


def downgrade() -> None:
    op.execute("DROP TABLE job_runs")
