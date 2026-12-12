"""M2 step 4: the retention job (spec §8.8; D12).

The clock is set in 2010, so the only rows past retention are the ones seeded here (everything
else in the test database is from 2024 on). Each boundary is tested a day either side.
"""

from __future__ import annotations

import json
import logging
import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Any

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

import app.retention as retention
from app.retention import SEARCH_AFTER, Retention, RetentionResult, delete_expired
from app.settings import Settings
from tests.test_notify import Conn

NOW = datetime(2010, 6, 15, 10, tzinfo=UTC)  # 12:00 in Oslo
DAY = timedelta(days=1)
DEVICE_CUT = datetime(2009, 6, 15, 10, tzinfo=UTC)  # NOW minus 12 months
EVENT_CUT = datetime(2009, 5, 15, 10, tzinfo=UTC)  # NOW minus 13 months


class Seed:
    def __init__(self, db: AsyncConnection) -> None:
        self.db = db
        self.n = 0

    async def device(self, created: datetime, seen: datetime | None) -> uuid.UUID:
        did = uuid.uuid4()
        await self.db.execute(
            text("INSERT INTO devices (id, secret_hash, created_at, last_seen_at) VALUES (:id, :h, :c, :s)"),
            {"id": did, "h": f"retention-{did.hex}", "c": created, "s": seen},
        )
        return did

    async def place(self, device: uuid.UUID) -> uuid.UUID:
        pid = uuid.uuid4()
        await self.db.execute(
            text("""
                INSERT INTO places (id, device_id, label, template, center, radius_m, categories, time_window)
                VALUES (:id, :d, 'E2E retention', 'hjem',
                        ST_SetSRID(ST_MakePoint(10.75, 59.91), 4326)::geography, 1000,
                        ARRAY['Brann'], CAST(:tw AS jsonb))
            """),
            {"id": pid, "d": device, "tw": json.dumps({"all": True})},
        )
        return pid

    async def event(self, first: datetime, last: datetime, messages: int = 2) -> str:
        self.n += 1
        eid = f"retention-{self.n}"
        await self.db.execute(
            text("""
                INSERT INTO events (id, category, severity, first_message_at, last_message_at, raw,
                                    notified_at)
                VALUES (:id, 'Brann', 'severe', :f, :l, '{}', :l)
            """),
            {"id": eid, "f": first, "l": last},
        )
        for seq in range(messages):
            await self.db.execute(
                text("INSERT INTO event_messages (event_id, seq, created_at, text) VALUES (:e, :s, :c, 'x')"),
                {"e": eid, "s": seq, "c": first},
            )
        return eid

    async def push(self, place: uuid.UUID, event: str) -> None:
        await self.db.execute(
            text("""
                INSERT INTO notifications (place_id, event_id, kind, status) VALUES (:p, :e, 'push', 'ok')
            """),
            {"p": place, "e": event},
        )

    async def digest(self, device: uuid.UUID, week: str) -> None:
        await self.db.execute(
            text("INSERT INTO digest_sends (device_id, iso_week, status) VALUES (:d, :w, 'ok')"),
            {"d": device, "w": week},
        )

    async def feedback(self, event: str, place: uuid.UUID) -> None:
        await self.db.execute(
            text("INSERT INTO placement_feedback (event_id, place_id) VALUES (:e, :p)"),
            {"e": event, "p": place},
        )

    async def usage(self, day: date) -> None:
        await self.db.execute(
            text("INSERT INTO usage_daily (day, name, count) VALUES (:d, 'incident_open', 3)"), {"d": day}
        )


async def ids(db: AsyncConnection, sql: str) -> set[Any]:
    return {r[0] for r in await db.execute(text(sql))}


async def test_the_boundaries(db: AsyncConnection) -> None:
    s = Seed(db)
    # Devices: by last_seen_at, or created_at when it is NULL.
    kept_seen = await s.device(DEVICE_CUT - 300 * DAY, DEVICE_CUT + DAY)
    gone_seen = await s.device(DEVICE_CUT - 300 * DAY, DEVICE_CUT - DAY)
    kept_new = await s.device(DEVICE_CUT + DAY, None)
    gone_new = await s.device(DEVICE_CUT - DAY, None)
    recent = await s.device(DEVICE_CUT - 900 * DAY, NOW - DAY)  # old, but seen yesterday
    # Events: by last_message_at, not first_message_at.
    kept_ev = await s.event(EVENT_CUT - 30 * DAY, EVENT_CUT + DAY)
    gone_ev = await s.event(EVENT_CUT - 30 * DAY, EVENT_CUT - DAY, messages=3)
    fresh_ev = await s.event(NOW - 2 * DAY, NOW - DAY)

    p_kept = await s.place(kept_seen)
    p_gone = await s.place(gone_seen)
    p_gone2 = await s.place(gone_seen)
    await s.place(gone_new)
    p_recent = await s.place(recent)
    await s.push(p_kept, kept_ev)  # kept
    await s.push(p_kept, gone_ev)  # goes with the event
    await s.push(p_gone, kept_ev)  # goes with the device
    await s.push(p_gone2, fresh_ev)  # goes with the device
    await s.digest(gone_seen, "2009-W20")
    await s.digest(kept_seen, "2009-W20")
    await s.feedback(kept_ev, p_kept)  # kept
    await s.feedback(gone_ev, p_kept)  # goes with the event
    await s.feedback(kept_ev, p_gone)  # goes with the place
    await s.feedback(gone_ev, p_recent)  # goes with the event
    # Usage: the day is a date in Oslo; NOW is 2010-06-15, so 2009-05-15 is the oldest kept.
    for d in (date(2009, 5, 14), date(2009, 5, 15), date(2009, 5, 16), date(2008, 1, 1)):
        await s.usage(d)

    r = await delete_expired(db, NOW)
    assert r == RetentionResult(
        devices=2, places=3, device_notifications=2, digest_sends=1, device_feedback=1,
        events=1, event_messages=3, event_notifications=1, event_feedback=2,
        usage_rows=2,
    )  # fmt: skip

    seeded = {kept_seen, gone_seen, kept_new, gone_new, recent}
    assert await ids(db, "SELECT id FROM devices") & seeded == {kept_seen, kept_new, recent}
    assert await ids(db, "SELECT id FROM events WHERE id LIKE 'retention-%'") == {kept_ev, fresh_ev}
    assert await ids(db, "SELECT event_id FROM event_messages WHERE event_id LIKE 'retention-%'") == {
        kept_ev, fresh_ev,
    }  # fmt: skip
    assert await ids(db, "SELECT place_id || ' ' || event_id FROM notifications") & {
        f"{p} {e}" for p in (p_kept, p_gone, p_gone2) for e in (kept_ev, gone_ev, fresh_ev)
    } == {f"{p_kept} {kept_ev}"}
    assert await ids(db, "SELECT device_id FROM digest_sends") & seeded == {kept_seen}
    feedback = "SELECT place_id || ' ' || event_id FROM placement_feedback WHERE event_id LIKE 'retention-%'"
    assert await ids(db, feedback) == {f"{p_kept} {kept_ev}"}
    assert await ids(db, "SELECT day FROM usage_daily WHERE day < '2010-01-01'") == {
        date(2009, 5, 15), date(2009, 5, 16),
    }  # fmt: skip


async def test_cached_searches_go_after_30_days_and_place_centres_at_once(db: AsyncConnection) -> None:
    # What people typed is kept 30 days (the privacy policy); a cached place centre (cached
    # before M2 step 13) would outlive its place, so any left are deleted. Kartverket's lookups
    # for the police log (adrp, sted4, …) are public data and stay.
    rows = {
        "sok|adr|retention old": NOW - timedelta(days=30, seconds=1),
        "sok|sted|retention new": NOW - timedelta(days=30) + timedelta(seconds=1),
        "kpkt|59.91000|10.77000": NOW,
        "adrp|retention|0301": NOW - timedelta(days=400),
    }
    for key, at in rows.items():
        await db.execute(
            text("INSERT INTO geocode_cache (key, value, fetched_at) VALUES (:k, '[]', :at)"),
            {"k": key, "at": at},
        )
    r = await delete_expired(db, NOW)
    assert (r.search_rows, r.point_rows) == (1, 1)
    left = await ids(db, "SELECT key FROM geocode_cache WHERE key LIKE '%retention%' OR key LIKE 'kpkt|%'")
    assert left == {"sok|sted|retention new", "adrp|retention|0301"}


def test_the_search_retention_matches_the_cache_age() -> None:
    assert SEARCH_AFTER == f"{Settings().search_cache_max_age_days} days"


async def test_nothing_to_delete(db: AsyncConnection) -> None:
    assert await delete_expired(db, NOW) == RetentionResult()


async def run_at(db: AsyncConnection, when: datetime) -> RetentionResult | None:
    return await Retention(clock=lambda: when).run(Conn(db))


async def test_it_runs_once_a_day_in_oslo_across_restarts(
    db: AsyncConnection, caplog: pytest.LogCaptureFixture
) -> None:
    await db.execute(text("DELETE FROM job_runs"))
    caplog.set_level(logging.INFO, logger="app.retention")
    s = Seed(db)
    first = await run_at(db, NOW)
    assert first == RetentionResult()
    assert "retention: deleted 0 devices (0 places" in caplog.text
    # Later the same day, in a new Retention as after a restart: nothing, even with work to do.
    await s.device(DEVICE_CUT - DAY, None)
    assert await run_at(db, datetime(2010, 6, 15, 21, 59, tzinfo=UTC)) is None  # 23:59 in Oslo
    # 00:30 the next day in Oslo is still the 15th in UTC: it runs.
    second = await run_at(db, datetime(2010, 6, 15, 22, 30, tzinfo=UTC))
    assert second is not None and second.devices == 1
    row = (await db.execute(text("SELECT last_day, last_run_at FROM job_runs WHERE job = 'retention'"))).one()
    assert row.last_day == date(2010, 6, 16) and row.last_run_at == datetime(2010, 6, 15, 22, 30, tzinfo=UTC)
    assert await run_at(db, datetime(2010, 6, 16, 8, tzinfo=UTC)) is None


async def test_a_failed_run_is_retried_the_same_day(
    db: AsyncConnection, monkeypatch: pytest.MonkeyPatch
) -> None:
    await db.execute(text("DELETE FROM job_runs"))
    s = Seed(db)
    gone = await s.device(DEVICE_CUT - DAY, None)
    real = retention.delete_expired

    async def broken(conn: AsyncConnection, now: datetime) -> RetentionResult:
        await real(conn, now)
        raise RuntimeError("disk full")

    monkeypatch.setattr(retention, "delete_expired", broken)
    with pytest.raises(RuntimeError):
        await run_at(db, NOW)
    # Rolled back: the device is still there, and today is not claimed.
    assert gone in await ids(db, "SELECT id FROM devices")
    assert await ids(db, "SELECT job FROM job_runs") == set()
    monkeypatch.setattr(retention, "delete_expired", real)
    r = await run_at(db, NOW + timedelta(minutes=1))
    assert r is not None and r.devices == 1
