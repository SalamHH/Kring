"""The digest's numbers for one device and window (spec §6 F7; M2 D9, D10).

Per covered place: matched, severe (of the matched) and imprecise nearby, by the same rules as
`GET /v1/places/{id}/events` (§6.2; `app.match.rules.events_near`), for events whose first message
is inside the window. Places outside the ingested area (`covered: false`) are left out, since
«rolig» for them would be misleading. District notices are not counted.

The totals count distinct incidents: one incident matched at two places is one «hendelse». The
numbers are never stored; they are computed again whenever they are needed (D10).
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from app.digest.window import Window
from app.match.rules import IMPRECISE_NEARBY, MATCH, Circle, events_near, hidden_traffic


@dataclass(frozen=True)
class PlaceCounts:
    place_id: uuid.UUID
    label: str
    radius_m: int
    matched: int
    severe: int
    imprecise_nearby: int


@dataclass
class DeviceDigest:
    window: Window
    places: list[PlaceCounts] = field(default_factory=list)
    matched: int = 0
    severe: int = 0
    imprecise_nearby: int = 0
    hidden_traffic: int = 0


COVERED_SQL = "left(p.kommunenummer, 2) = ANY(CAST(:fylker AS text[]))"


async def covered_places(conn: AsyncConnection, device_id: Any, fylker: list[str]) -> list[Any]:
    rows = await conn.execute(
        text(f"""
            SELECT p.id, p.label, p.radius_m, p.categories,
                   ST_Y(p.center::geometry) AS lat, ST_X(p.center::geometry) AS lon
            FROM places p
            WHERE p.device_id = :d AND {COVERED_SQL}
            ORDER BY p.created_at, p.id
        """),
        {"d": device_id, "fylker": fylker},
    )
    return list(rows)


async def device_digest(
    conn: AsyncConnection, device_id: Any, window: Window, fylker: list[str]
) -> DeviceDigest:
    out = DeviceDigest(window=window)
    matched: set[str] = set()
    severe: set[str] = set()
    imprecise: set[str] = set()
    traffic: set[str] = set()
    for p in await covered_places(conn, device_id, fylker):
        circle = Circle(p.lat, p.lon, p.radius_m)
        cats = list(p.categories)
        near = await events_near(conn, circle, cats, window.start, window.end)
        m = [r for r in near if r.relation == MATCH]
        s = [r for r in m if r.severity == "severe"]
        i = [r for r in near if r.relation == IMPRECISE_NEARBY]
        out.places.append(PlaceCounts(p.id, p.label, p.radius_m, len(m), len(s), len(i)))
        matched.update(r.id for r in m)
        severe.update(r.id for r in s)
        imprecise.update(r.id for r in i)
        traffic.update(await hidden_traffic(conn, circle, cats, window.start, window.end))
    # An incident that matches one place and is only imprecise nearby at another counts as matched.
    out.matched, out.severe = len(matched), len(severe)
    out.imprecise_nearby = len(imprecise - matched)
    out.hidden_traffic = len(traffic - matched)
    return out
