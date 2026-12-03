"""digest_sends, and notifications keeps pushes only (M2 step 2, D10).

One row per device and ISO week, inserted before the digest is sent (§8.7), so a device never
gets the same week's digest twice, across cycles and restarts. Status and receipts work as for
pushes. The digest's numbers are not stored: GET /v1/digest computes them again.

notifications is keyed per place and event, and its unique key doesn't hold for a NULL event, so
the unused 'digest' kind is removed from its CHECK. Decided 2026-12-02, spec §8.4.

Revision ID: 0008
Revises: 0007
Create Date: 2026-12-03
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0008"
down_revision: str | None = "0007"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("""
        CREATE TABLE digest_sends (
          device_id  UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
          iso_week   TEXT NOT NULL CHECK (iso_week ~ '^[0-9]{4}-W[0-9]{2}$'),
          sent_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
          ticket_id  TEXT,
          status     TEXT,
          CONSTRAINT digest_sends_device_week_key UNIQUE (device_id, iso_week)
        )
    """)
    # Fails if a 'digest' row exists; none was ever written (M1 sent pushes only).
    op.execute("ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check")
    op.execute("ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN ('push'))")


def downgrade() -> None:
    op.execute("ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check")
    op.execute(
        "ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN ('push','digest'))"
    )
    op.execute("DROP TABLE digest_sends")
