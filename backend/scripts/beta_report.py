"""M2 step 3: the beta report (spec §13; M2 D6), read-only. Run it in the worker shell on Render
(docs/deploy.md), or locally against any database with KRING_DATABASE_URL:

    uv run --no-sync python -m scripts.beta_report --since 2026-12-14

`--since` is the day the beta started (Europe/Oslo); the device metrics cover devices registered
from then. It runs in a read-only transaction and prints aggregates only: no device ids, place
labels, coordinates or tokens.

How each §13 metric is measured:
- **activation**: devices that created a place within 30 minutes of registering. A place deleted
  since is not seen, so this can only undercount.
- **pushes per active device per week** (median): delivered pushes (`sent`, `ok`,
  `receipt_missing`) per week since the device registered, counted as at least one week, over the
  active devices: a place, and seen in the last 7 days.
- **push opt-out within 30 days**: devices at least 30 days old with no push token or `alert_push`
  off; and their places with push off.
- **digest open rate**: `digest_push_open` counts over digests with receipt `ok`, since the start.
- **D30 retention**: devices at least 30 days old, seen 30 days or more after registering
  (`last_seen_at` is updated at most hourly).
- **«Feil plassering?» rate**: `placement_feedback` rows over `incident_open` counts.
- **push latency** p50/p95: sent_at minus the first police message, for delivered pushes, as in M1.

The usage counters are anonymous and global, so the two rates built on them cover every device,
not only those registered since the start.
"""

from __future__ import annotations

import argparse
import asyncio
from dataclasses import dataclass
from datetime import date, datetime, time
from zoneinfo import ZoneInfo

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection, create_async_engine

from app.settings import get_settings

OSLO = ZoneInfo("Europe/Oslo")
DELIVERED = ("sent", "ok", "receipt_missing")


@dataclass
class Report:
    devices: int = 0
    activated: int = 0
    active_devices: int = 0
    pushes_per_week_median: float | None = None
    devices_30d: int = 0
    opted_out_30d: int = 0
    places_30d: int = 0
    places_push_off_30d: int = 0
    digests_ok: int = 0
    digest_opens: int = 0
    retained_30d: int = 0
    feedback: int = 0
    incident_opens: int = 0
    latency_n: int = 0
    latency_p50_s: float | None = None
    latency_p95_s: float | None = None


def _ratio(n: int, d: int) -> str:
    return f"{n}/{d} = {100 * n / d:.0f} %" if d else f"{n}/0 = —"


async def compute(conn: AsyncConnection, since: datetime, now: datetime) -> Report:
    p = {"since": since, "now": now, "delivered": list(DELIVERED), "since_day": since.astimezone(OSLO).date()}

    async def one(sql: str) -> tuple:
        return tuple((await conn.execute(text(sql), p)).one())

    r = Report()
    r.devices, r.activated = await one("""
        SELECT count(*),
               count(*) FILTER (WHERE EXISTS (
                 SELECT 1 FROM places pl
                 WHERE pl.device_id = d.id AND pl.created_at <= d.created_at + interval '30 minutes'))
        FROM devices d WHERE d.created_at >= :since AND d.created_at <= :now
    """)
    r.active_devices, median = await one("""
        SELECT count(*), percentile_cont(0.5) WITHIN GROUP (ORDER BY rate)
        FROM (
          SELECT (SELECT count(*) FROM notifications n JOIN places pl ON pl.id = n.place_id
                  WHERE pl.device_id = d.id AND n.kind = 'push' AND n.status = ANY(:delivered)
                    AND n.sent_at >= :since AND n.sent_at <= :now)
                 / greatest(extract(epoch FROM CAST(:now AS timestamptz) - d.created_at) / 604800, 1)
                 AS rate
          FROM devices d
          WHERE d.created_at >= :since AND d.created_at <= :now
            AND d.last_seen_at >= CAST(:now AS timestamptz) - interval '7 days'
            AND EXISTS (SELECT 1 FROM places pl WHERE pl.device_id = d.id)
        ) x
    """)
    r.pushes_per_week_median = None if median is None else round(float(median), 2)
    r.devices_30d, r.opted_out_30d, r.retained_30d = await one("""
        SELECT count(*),
               count(*) FILTER (WHERE d.push_token IS NULL OR NOT d.alert_push),
               count(*) FILTER (WHERE d.last_seen_at >= d.created_at + interval '30 days')
        FROM devices d
        WHERE d.created_at >= :since AND d.created_at <= CAST(:now AS timestamptz) - interval '30 days'
    """)
    r.places_30d, r.places_push_off_30d = await one("""
        SELECT count(*), count(*) FILTER (WHERE NOT pl.push)
        FROM places pl JOIN devices d ON d.id = pl.device_id
        WHERE d.created_at >= :since AND d.created_at <= CAST(:now AS timestamptz) - interval '30 days'
    """)
    (r.digests_ok,) = await one(
        "SELECT count(*) FROM digest_sends WHERE status = 'ok' AND sent_at >= :since AND sent_at <= :now"
    )
    r.digest_opens, r.incident_opens = await one("""
        SELECT COALESCE(sum(count) FILTER (WHERE name = 'digest_push_open'), 0),
               COALESCE(sum(count) FILTER (WHERE name = 'incident_open'), 0)
        FROM usage_daily
        WHERE day >= :since_day AND day <= (CAST(:now AS timestamptz) AT TIME ZONE 'Europe/Oslo')::date
    """)
    (r.feedback,) = await one(
        "SELECT count(*) FROM placement_feedback WHERE created_at >= :since AND created_at <= :now"
    )
    r.latency_n, p50, p95 = await one("""
        SELECT count(*),
               percentile_cont(0.5) WITHIN GROUP (ORDER BY s), percentile_cont(0.95) WITHIN GROUP (ORDER BY s)
        FROM (SELECT extract(epoch FROM n.sent_at - e.first_message_at) AS s
              FROM notifications n JOIN events e ON e.id = n.event_id
              WHERE n.kind = 'push' AND n.status = ANY(:delivered)
                AND n.sent_at >= :since AND n.sent_at <= :now) x
    """)
    r.latency_p50_s = None if p50 is None else round(float(p50), 1)
    r.latency_p95_s = None if p95 is None else round(float(p95), 1)
    return r


def lines(r: Report, since: date) -> list[str]:
    def num(v: float | None, unit: str = "") -> str:
        return "—" if v is None else f"{v:g}{unit}"

    return [
        f"Beta report: devices registered from {since.isoformat()} (Europe/Oslo). Targets from spec §13.",
        f"activation (a place within 30 min): {_ratio(r.activated, r.devices)}  [target ≥ 70 %]",
        f"pushes per active device per week, median: {num(r.pushes_per_week_median)}"
        f" over {r.active_devices} active devices  [target 0.5 to 2]",
        f"push opt-out, devices ≥ 30 days old: {_ratio(r.opted_out_30d, r.devices_30d)}  [target < 10 %]",
        f"  their places with push off: {_ratio(r.places_push_off_30d, r.places_30d)}",
        f"digest open rate (opens / digests ok): {_ratio(r.digest_opens, r.digests_ok)}  [target ≥ 30 %]",
        f"D30 retention: {_ratio(r.retained_30d, r.devices_30d)}  [target ≥ 35 %]",
        f"«Feil plassering?» rate (feedback / incident opens): {_ratio(r.feedback, r.incident_opens)}"
        "  [target < 5 %]",
        f"push latency, {r.latency_n} delivered pushes: p50 {num(r.latency_p50_s, ' s')},"
        f" p95 {num(r.latency_p95_s, ' s')}  [target p95 ≤ 120 s]",
    ]


async def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--since", required=True, type=date.fromisoformat, help="beta start, YYYY-MM-DD")
    args = ap.parse_args()
    since = datetime.combine(args.since, time(0), tzinfo=OSLO)
    engine = create_async_engine(get_settings().database_url)
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SET TRANSACTION READ ONLY"))
            now = (await conn.execute(text("SELECT now()"))).scalar_one()
            for line in lines(await compute(conn, since, now), args.since):
                print(line)
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
