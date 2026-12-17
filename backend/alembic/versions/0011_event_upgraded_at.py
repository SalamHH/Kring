"""events.upgraded_at: when a thread update last made a handled event severe (M2 D18, #60).

The ingestor sets it, and clears notified_at, when an update raises an event the notifier has
already handled from normal to severe. The notifier then treats the event as an upgrade: «detection»
is upgraded_at, the first message may be up to 3 hours old, and the title says «Oppdatering: ».
NULL means the event was never upgraded.

Revision ID: 0011
Revises: 0010
Create Date: 2026-12-16
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0011"
down_revision: str | None = "0010"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("ALTER TABLE events ADD COLUMN upgraded_at TIMESTAMPTZ")


def downgrade() -> None:
    op.execute("ALTER TABLE events DROP COLUMN upgraded_at")
