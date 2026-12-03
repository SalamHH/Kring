"""devices.alert_push and devices.digest_push (M2 step 1, D4).

The device-wide push switches in Settings (spec §6 F9, §8.4). An alert push needs both the place's
push switch and alert_push on; the weekly digest needs digest_push only. Both default to on, so
devices registered before this migration keep getting what they got.

Revision ID: 0007
Revises: 0006
Create Date: 2026-12-03
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0007"
down_revision: str | None = "0006"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("ALTER TABLE devices ADD COLUMN alert_push BOOLEAN NOT NULL DEFAULT true")
    op.execute("ALTER TABLE devices ADD COLUMN digest_push BOOLEAN NOT NULL DEFAULT true")


def downgrade() -> None:
    op.execute("ALTER TABLE devices DROP COLUMN digest_push")
    op.execute("ALTER TABLE devices DROP COLUMN alert_push")
