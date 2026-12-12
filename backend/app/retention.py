"""The retention job (spec §8.8; M2 D12). The worker runs it every cycle, after the digest; it does
its work at most once a day.

- **Devices** with no activity for 12 months (`last_seen_at`, or `created_at` when it is NULL)
  are deleted, with their places, notifications and digest sends (ON DELETE CASCADE) and their
  places' `placement_feedback` rows, which have no foreign key and are deleted by hand.
- **Events** whose last message is older than 13 months are deleted, with their messages and
  notifications (cascade) and their `placement_feedback` rows.
- **Usage counters** (`usage_daily`) for days more than 13 months back are deleted.
- **Address searches** cached in `geocode_cache` (`sok|…`, what people typed) are deleted 30 days
  after they were fetched, as the privacy policy says (M2 step 13). So are any `kpkt|…` rows: the
  municipality lookups for place centres, cached before step 13 and no longer cached at all, since
  they keep a place's centre after the place is deleted.

**Once a day**: the job claims today (Europe/Oslo) in `job_runs` in the same transaction as the
deletions. A second cycle the same day, or a restarted worker, finds the day taken and does
nothing; a run that fails is rolled back, claim included, and the next cycle tries again.

The deleted counts are logged, zeros too, so the log shows the job ran.

`python -m app.retention` is a dry run: it prints what would be deleted now, then rolls back.
"""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Callable
from dataclasses import asdict, dataclass
from datetime import datetime

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection, create_async_engine

from app.notify.notifier import Begins
from app.settings import get_settings

log = logging.getLogger("app.retention")

JOB = "retention"
DEVICE_AFTER = "12 months"
EVENT_AFTER = "13 months"
USAGE_AFTER = "13 months"
SEARCH_AFTER = "30 days"  # Settings.search_cache_max_age_days


@dataclass
class RetentionResult:
    devices: int = 0
    places: int = 0
    device_notifications: int = 0
    digest_sends: int = 0
    device_feedback: int = 0
    events: int = 0
    event_messages: int = 0
    event_notifications: int = 0
    event_feedback: int = 0
    usage_rows: int = 0
    search_rows: int = 0
    point_rows: int = 0

    def summary(self) -> str:
        return (
            f"{self.devices} devices ({self.places} places, {self.device_notifications} notifications,"
            f" {self.digest_sends} digest sends, {self.device_feedback} feedback),"
            f" {self.events} events ({self.event_messages} messages, {self.event_notifications}"
            f" notifications, {self.event_feedback} feedback), {self.usage_rows} usage rows,"
            f" {self.search_rows} cached searches, {self.point_rows} cached place centres"
        )


async def delete_expired(conn: AsyncConnection, now: datetime) -> RetentionResult:
    """Delete everything past retention at `now`, in the caller's transaction, and count it."""
    p = {"now": now}
    r = RetentionResult()

    async def one(sql: str) -> tuple:
        return tuple((await conn.execute(text(sql), p)).one())

    async def rowcount(sql: str) -> int:
        return (await conn.execute(text(sql), p)).rowcount

    # Devices. The counts are taken before the delete, since the cascades don't report theirs.
    await conn.execute(
        text(f"""
            CREATE TEMP TABLE retention_devices AS
            SELECT id FROM devices
            WHERE COALESCE(last_seen_at, created_at) < CAST(:now AS timestamptz) - interval '{DEVICE_AFTER}'
        """),
        p,
    )
    r.devices, r.places, r.device_notifications, r.digest_sends = await one("""
        SELECT (SELECT count(*) FROM retention_devices),
               (SELECT count(*) FROM places WHERE device_id IN (SELECT id FROM retention_devices)),
               (SELECT count(*) FROM notifications n JOIN places pl ON pl.id = n.place_id
                WHERE pl.device_id IN (SELECT id FROM retention_devices)),
               (SELECT count(*) FROM digest_sends WHERE device_id IN (SELECT id FROM retention_devices))
    """)
    r.device_feedback = await rowcount("""
        DELETE FROM placement_feedback
        WHERE place_id IN (SELECT id FROM places WHERE device_id IN (SELECT id FROM retention_devices))
    """)
    await conn.execute(text("DELETE FROM devices WHERE id IN (SELECT id FROM retention_devices)"))
    await conn.execute(text("DROP TABLE retention_devices"))

    # Events.
    await conn.execute(
        text(f"""
            CREATE TEMP TABLE retention_events AS
            SELECT id FROM events
            WHERE last_message_at < CAST(:now AS timestamptz) - interval '{EVENT_AFTER}'
        """),
        p,
    )
    r.events, r.event_messages, r.event_notifications = await one("""
        SELECT (SELECT count(*) FROM retention_events),
               (SELECT count(*) FROM event_messages WHERE event_id IN (SELECT id FROM retention_events)),
               (SELECT count(*) FROM notifications WHERE event_id IN (SELECT id FROM retention_events))
    """)
    r.event_feedback = await rowcount(
        "DELETE FROM placement_feedback WHERE event_id IN (SELECT id FROM retention_events)"
    )
    await conn.execute(text("DELETE FROM events WHERE id IN (SELECT id FROM retention_events)"))
    await conn.execute(text("DROP TABLE retention_events"))

    # Usage counters: days are Europe/Oslo dates.
    r.usage_rows = await rowcount(f"""
        DELETE FROM usage_daily
        WHERE day < CAST((CAST(:now AS timestamptz) AT TIME ZONE 'Europe/Oslo')::date
                         - interval '{USAGE_AFTER}' AS date)
    """)

    # Cached address searches, and the place centres no longer cached.
    r.search_rows = await rowcount(f"""
        DELETE FROM geocode_cache
        WHERE key LIKE 'sok|%' AND fetched_at < CAST(:now AS timestamptz) - interval '{SEARCH_AFTER}'
    """)
    r.point_rows = await rowcount("DELETE FROM geocode_cache WHERE key LIKE 'kpkt|%'")
    return r


class Retention:
    def __init__(self, clock: Callable[[], datetime] | None = None) -> None:
        self._clock = clock  # tests set it; otherwise the database's clock_timestamp()

    async def _now(self, conn: AsyncConnection) -> datetime:
        if self._clock is not None:
            return self._clock()
        return (await conn.execute(text("SELECT clock_timestamp()"))).scalar_one()

    async def run(self, engine: Begins) -> RetentionResult | None:
        """Run once today, or return None if today's run is done."""
        async with engine.begin() as conn:
            now = await self._now(conn)
            claimed = (
                await conn.execute(
                    text("""
                        INSERT INTO job_runs (job, last_day, last_run_at)
                        VALUES (:job, (CAST(:now AS timestamptz) AT TIME ZONE 'Europe/Oslo')::date, :now)
                        ON CONFLICT (job) DO UPDATE
                          SET last_day = EXCLUDED.last_day, last_run_at = EXCLUDED.last_run_at
                          WHERE job_runs.last_day < EXCLUDED.last_day
                        RETURNING job
                    """),
                    {"job": JOB, "now": now},
                )
            ).first()
            if claimed is None:
                return None
            res = await delete_expired(conn, now)
        log.info("retention: deleted %s", res.summary())
        return res


async def main() -> None:
    engine = create_async_engine(get_settings().database_url)
    try:
        async with engine.connect() as conn:
            now = (await conn.execute(text("SELECT now()"))).scalar_one()
            res = await delete_expired(conn, now)
            await conn.rollback()
        print(f"retention (dry run, rolled back) at {now.isoformat()}: would delete {res.summary()}")
        for k, v in asdict(res).items():
            print(f"  {k}: {v}")
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
