"""M1 step 13: push latency, receipts and duplicate checks, read-only. Run it in the worker shell
on Render (docs/deploy.md), or locally against any database with KRING_DATABASE_URL:

    uv run --no-sync python -m scripts.m1_report

It prints aggregates and per-push rows with public data only (police thread id, category,
times). No place labels, coordinates, device ids or tokens. It writes nothing.

Latency = notifications.sent_at - events.first_message_at, split into police -> ingest
(events.ingested_at) and ingest -> push.
"""

from __future__ import annotations

import asyncio

from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

from app.settings import get_settings

# Push went live on Render with M1 step 7.
PUSH_LIVE = "2026-11-14 00:00+01"

PUSHES = """
    SELECT n.id, n.event_id, e.scope, e.category, e.severity, n.status, n.sent_at,
           e.first_message_at, e.ingested_at,
           extract(epoch FROM n.sent_at - e.first_message_at) AS total_s,
           extract(epoch FROM e.ingested_at - e.first_message_at) AS ingest_s,
           extract(epoch FROM n.sent_at - e.ingested_at) AS push_s
    FROM notifications n JOIN events e ON e.id = n.event_id
    WHERE n.kind = 'push'
"""


def p(q: float, col: str) -> str:
    return f"round(percentile_cont({q}) WITHIN GROUP (ORDER BY {col})::numeric, 1)"


WEEKS = f"extract(epoch FROM now() - greatest(p.created_at, timestamptz '{PUSH_LIVE}')) / 604800"

SECTIONS: dict[str, str] = {
    "worker: last success | last error at | last error": """
        SELECT last_success_at::text, last_error_at::text, last_error FROM ingest_state
    """,
    "devices | with push token | places | places with push on": """
        SELECT (SELECT count(*) FROM devices),
               (SELECT count(*) FROM devices WHERE push_token IS NOT NULL),
               (SELECT count(*) FROM places), (SELECT count(*) FROM places WHERE push)
    """,
    "places: template | radius m | categories | push | created": """
        SELECT template, radius_m, array_length(categories, 1), push, created_at::date::text
        FROM places ORDER BY created_at
    """,
    "events with ingested_at: count | first | last": """
        SELECT count(*), min(ingested_at)::text, max(ingested_at)::text
        FROM events WHERE ingested_at IS NOT NULL
    """,
    "police -> ingest, every event, s: p50 | p95 | max | over 5 min": f"""
        SELECT {p(0.5, "s")}, {p(0.95, "s")}, round(max(s)::numeric, 1),
               count(*) FILTER (WHERE s > 300)
        FROM (SELECT extract(epoch FROM ingested_at - first_message_at) AS s
              FROM events WHERE ingested_at IS NOT NULL) x
    """,
    "pushes by status": """
        SELECT status, count(*) FROM notifications WHERE kind = 'push' GROUP BY 1 ORDER BY 1
    """,
    "pushes: count | first sent | last sent": f"""
        SELECT count(*), min(sent_at)::text, max(sent_at)::text FROM ({PUSHES}) x
    """,
    "latency s: n | total p50 p95 max | ingest p50 p95 | push p50 p95": f"""
        SELECT count(*), {p(0.5, "total_s")}, {p(0.95, "total_s")}, round(max(total_s)::numeric, 1),
               {p(0.5, "ingest_s")}, {p(0.95, "ingest_s")}, {p(0.5, "push_s")}, {p(0.95, "push_s")}
        FROM ({PUSHES}) x WHERE status NOT IN ('pending', 'dry_run')
    """,
    "per place: template | radius m | pushes | weeks with push | per week": f"""
        SELECT template, radius_m, pushes, round(weeks::numeric, 2),
               round((pushes / greatest(weeks, 1.0 / 7))::numeric, 1)
        FROM (SELECT p.template, p.radius_m, p.created_at, count(n.id) AS pushes, {WEEKS} AS weeks
              FROM places p LEFT JOIN notifications n ON n.place_id = p.id AND n.kind = 'push'
              WHERE p.push GROUP BY p.id) x
        ORDER BY created_at
    """,
    "pushes by category | severity | scope": f"""
        SELECT category, severity, scope, count(*) FROM ({PUSHES}) x GROUP BY 1, 2, 3 ORDER BY 4 DESC
    """,
    "CHECK duplicate (place, event) pushes, expect none": """
        SELECT event_id, count(*) FROM notifications WHERE kind = 'push'
        GROUP BY place_id, event_id HAVING count(*) > 1
    """,
    "CHECK duplicate (device, district notice) pushes, expect none": """
        SELECT n.event_id, count(*)
        FROM notifications n JOIN places p ON p.id = n.place_id JOIN events e ON e.id = n.event_id
        WHERE n.kind = 'push' AND e.scope = 'distrikt'
        GROUP BY p.device_id, n.event_id HAVING count(*) > 1
    """,
    "CHECK pushes without receipt ok: id | event | status | sent": """
        SELECT id, event_id, status, sent_at::text FROM notifications
        WHERE kind = 'push' AND status IS DISTINCT FROM 'ok' ORDER BY sent_at
    """,
    "every push: sent (Oslo) | event | category | severity | status | total s | ingest s | push s": f"""
        SELECT to_char(sent_at AT TIME ZONE 'Europe/Oslo', 'MM-DD HH24:MI'), event_id, category,
               severity, status, round(total_s::numeric), round(ingest_s::numeric),
               round(push_s::numeric)
        FROM ({PUSHES}) x ORDER BY sent_at
    """,
}


async def main() -> None:
    engine = create_async_engine(get_settings().database_url)
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SET TRANSACTION READ ONLY"))
            for title, sql in SECTIONS.items():
                print(f"{title}:")
                rows = (await conn.execute(text(sql))).all()
                if not rows:
                    print("  (none)")
                for row in rows:
                    print("  " + " | ".join("—" if v is None else str(v) for v in row))
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
