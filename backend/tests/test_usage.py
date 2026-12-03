"""M2 step 3: POST /v1/usage and the beta report (spec §8.6, §8.8, §13; D6).

The report is checked on a seeded database against numbers counted by hand. Its dates are in
2025, so nothing else in the test database falls inside its window.
"""

from __future__ import annotations

import itertools
import json
import uuid
from datetime import UTC, date, datetime, timedelta

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from scripts.beta_report import Report, compute, lines
from tests.api_client import api_client, device

# --- POST /v1/usage ------------------------------------------------------------------------


async def counts(db: AsyncConnection) -> dict[str, int]:
    rows = await db.execute(
        text("SELECT name, count FROM usage_daily WHERE day = (now() AT TIME ZONE 'Europe/Oslo')::date")
    )
    return {r.name: r.count for r in rows}


async def test_a_ping_adds_one_to_todays_counter(db: AsyncConnection) -> None:
    before = await counts(db)
    async with api_client(db) as client:
        auth = await device(client)
        for name in ("incident_open", "incident_open", "digest_view", "digest_push_open"):
            r = await client.post("/v1/usage", json={"name": name}, headers=auth)
            assert r.status_code == 204, r.text
        other = await device(client)
        assert (
            await client.post("/v1/usage", json={"name": "incident_open"}, headers=other)
        ).status_code == 204
    after = await counts(db)
    assert {k: after[k] - before.get(k, 0) for k in after} == {
        "incident_open": 3, "digest_view": 1, "digest_push_open": 1,
    }  # fmt: skip


@pytest.mark.parametrize(
    "body",
    [{"name": "screen_view"}, {"name": ""}, {"name": None}, {}, {"name": "incident_open", "device": "x"}],
)
async def test_an_unknown_name_is_422(db: AsyncConnection, body: dict[str, object]) -> None:
    async with api_client(db) as client:
        r = await client.post("/v1/usage", json=body, headers=await device(client))
    assert r.status_code == 422 and r.json()["error"] == "invalid_request"


async def test_a_ping_needs_a_device(db: AsyncConnection) -> None:
    async with api_client(db) as client:
        r = await client.post("/v1/usage", json={"name": "incident_open"})
        assert r.status_code == 401 and r.headers["WWW-Authenticate"] == "Bearer"
        r = await client.post(
            "/v1/usage", json={"name": "incident_open"}, headers={"Authorization": "Bearer nope"}
        )
        assert r.status_code == 401


async def test_usage_daily_has_no_device_column(db: AsyncConnection) -> None:
    rows = await db.execute(
        text("SELECT column_name FROM information_schema.columns WHERE table_name = 'usage_daily'")
    )
    assert {r[0] for r in rows} == {"day", "name", "count"}


# --- the beta report -----------------------------------------------------------------------

NOW = datetime(2025, 5, 1, 10, tzinfo=UTC)
SINCE = datetime(2025, 2, 28, 23, tzinfo=UTC)  # 2025-03-01 00:00 in Oslo
_ids = itertools.count()


class Seed:
    def __init__(self, db: AsyncConnection) -> None:
        self.db = db

    async def device(
        self, created: datetime, *, token: bool = True, alert: bool = True, seen: datetime | None = None
    ) -> uuid.UUID:
        did = uuid.uuid4()
        await self.db.execute(
            text("""
                INSERT INTO devices (id, secret_hash, push_token, alert_push, created_at, last_seen_at)
                VALUES (:id, :h, :t, :a, :c, :s)
            """),
            {"id": did, "h": f"report-{did.hex}", "t": "ExponentPushToken[r]" if token else None, "a": alert,
             "c": created, "s": seen or created},
        )  # fmt: skip
        return did

    async def place(self, device: uuid.UUID, created: datetime, *, push: bool = True) -> uuid.UUID:
        pid = uuid.uuid4()
        await self.db.execute(
            text("""
                INSERT INTO places (id, device_id, label, template, center, radius_m, categories, time_window,
                                    push, created_at)
                VALUES (:id, :d, 'R', 'hjem', ST_SetSRID(ST_MakePoint(10.75, 59.91), 4326)::geography, 1000,
                        ARRAY['Brann'], CAST(:tw AS jsonb), :push, :c)
            """),
            {"id": pid, "d": device, "tw": json.dumps({"all": True}), "push": push, "c": created},
        )
        return pid

    async def push(self, place: uuid.UUID, sent: datetime, status: str, latency_s: int = 60) -> None:
        eid = f"report-{next(_ids)}"
        first = sent - timedelta(seconds=latency_s)
        await self.db.execute(
            text("""
                INSERT INTO events (id, category, severity, first_message_at, last_message_at, raw)
                VALUES (:id, 'Brann', 'severe', :f, :f, '{}')
            """),
            {"id": eid, "f": first},
        )
        await self.db.execute(
            text("""
                INSERT INTO notifications (place_id, event_id, kind, sent_at, status)
                VALUES (:p, :e, 'push', :s, :st)
            """),
            {"p": place, "e": eid, "s": sent, "st": status},
        )

    async def digest(self, device: uuid.UUID, week: str, sent: datetime, status: str) -> None:
        await self.db.execute(
            text("INSERT INTO digest_sends (device_id, iso_week, sent_at, status) VALUES (:d, :w, :s, :st)"),
            {"d": device, "w": week, "s": sent, "st": status},
        )

    async def usage(self, day: date, name: str, count: int) -> None:
        await self.db.execute(
            text("INSERT INTO usage_daily (day, name, count) VALUES (:d, :n, :c)"),
            {"d": day, "n": name, "c": count},
        )

    async def feedback(self, place: uuid.UUID, created: datetime) -> None:
        await self.db.execute(
            text("INSERT INTO placement_feedback (event_id, place_id, created_at) VALUES ('x', :p, :c)"),
            {"p": place, "c": created},
        )


async def test_the_report_on_a_seeded_database(db: AsyncConnection) -> None:
    s = Seed(db)
    days = lambda n: NOW - timedelta(days=n)  # noqa: E731
    # A: 60 days old, activated, active, retained; 3 delivered pushes; two places, one push off.
    a = await s.device(days(60), seen=days(1))
    pa = await s.place(a, days(60) + timedelta(minutes=10))
    await s.place(a, days(50), push=False)
    for status, lat in (("ok", 60), ("sent", 90), ("receipt_missing", 120)):
        await s.push(pa, days(20), status, lat)
    await s.push(pa, days(19), "dry_run")
    await s.push(pa, days(18), "error:DeviceNotRegistered")
    # B: 50 days old, its place after 45 minutes (not activated), no token, last seen after 10 days.
    b = await s.device(days(50), token=False, seen=days(40))
    await s.place(b, days(50) + timedelta(minutes=45))
    # C: 40 days old, activated, alert_push off, active and retained, no pushes.
    c = await s.device(days(40), alert=False, seen=days(2))
    await s.place(c, days(40) + timedelta(minutes=5))
    # D: 4 days old (not in the 30-day metrics), activated, active, 1 push (30 s).
    d = await s.device(days(4), seen=days(1))
    pd = await s.place(d, days(4) + timedelta(minutes=1))
    await s.push(pd, days(2), "ok", 30)
    # E: registered before the beta: left out of the device metrics.
    e = await s.device(SINCE - timedelta(days=10), seen=days(1))
    pe = await s.place(e, SINCE - timedelta(days=10))
    await s.push(pe, SINCE - timedelta(days=5), "ok")
    # F: 1 day old, no place.
    await s.device(days(1))

    await s.digest(a, "2025-W11", datetime(2025, 3, 16, 17, tzinfo=UTC), "ok")
    await s.digest(a, "2025-W12", datetime(2025, 3, 23, 17, tzinfo=UTC), "ok")
    await s.digest(b, "2025-W12", datetime(2025, 3, 23, 17, tzinfo=UTC), "sent")
    await s.digest(c, "2025-W12", datetime(2025, 3, 23, 17, tzinfo=UTC), "error:DeviceNotRegistered")
    await s.digest(e, "2025-W08", datetime(2025, 2, 23, 17, tzinfo=UTC), "ok")  # before the beta
    await s.usage(date(2025, 2, 20), "digest_push_open", 5)  # before the beta
    await s.usage(date(2025, 3, 1), "digest_push_open", 1)  # the first day, in Oslo
    await s.usage(date(2025, 3, 10), "incident_open", 10)
    await s.usage(date(2025, 4, 10), "incident_open", 10)
    await s.usage(date(2025, 3, 10), "digest_view", 7)  # not used by the report
    await s.usage(date(2025, 5, 2), "incident_open", 100)  # after `now`
    await s.feedback(pa, datetime(2025, 3, 10, tzinfo=UTC))
    await s.feedback(pa, datetime(2025, 2, 20, tzinfo=UTC))  # before the beta

    r = await compute(db, SINCE, NOW)
    assert r == Report(
        devices=5, activated=3,  # A, B, C, D, F; A, C, D
        active_devices=3, pushes_per_week_median=0.35,  # A 3/(60/7) = 0.35, C 0, D 1/1
        devices_30d=3, opted_out_30d=2,  # A, B, C; B (no token), C (alert off)
        places_30d=4, places_push_off_30d=1,
        digests_ok=2, digest_opens=1,
        retained_30d=2,  # A, C
        feedback=1, incident_opens=20,
        latency_n=4, latency_p50_s=75.0, latency_p95_s=115.5,  # 30, 60, 90, 120 s
    )  # fmt: skip
    out = "\n".join(lines(r, date(2025, 3, 1)))
    assert "activation (a place within 30 min): 3/5 = 60 %" in out
    assert "digest open rate (opens / digests ok): 1/2 = 50 %" in out
    assert "p50 75 s, p95 115.5 s" in out


async def test_the_report_on_an_empty_window(db: AsyncConnection) -> None:
    r = await compute(db, datetime(2024, 1, 1, tzinfo=UTC), datetime(2024, 1, 2, tzinfo=UTC))
    assert r == Report()
    assert "0/0 = —" in "\n".join(lines(r, date(2024, 1, 1)))


async def test_the_report_runs_in_a_read_only_transaction(migrated_db: str) -> None:
    from sqlalchemy.ext.asyncio import create_async_engine

    engine = create_async_engine(migrated_db)
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SET TRANSACTION READ ONLY"))
            await compute(conn, SINCE, NOW)  # every query is a read
            with pytest.raises(Exception, match="read-only"):
                await conn.execute(text("INSERT INTO usage_daily VALUES ('2025-01-01', 'x', 1)"))
    finally:
        await engine.dispose()
