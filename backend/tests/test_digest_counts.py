"""M2 step 2: the digest counts equal GET /v1/places/{id}/events for the same window (D9), on the
recorded Oslo quarter.

The quarter is moved so its last message is now. For several places (sizes, categories, places on
the same incidents), GET /v1/digest's per-place counts must equal the events the place's list
returns with a first message inside the digest window: matched, severe of the matched, and
imprecise nearby. The digest sender's copy uses the same numbers.
"""

from __future__ import annotations

import json
import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import text

from app.digest.counts import device_digest
from app.digest.window import latest_window
from app.match.categories import APP_CATEGORIES
from tests.api_client import api_client
from tests.test_ingestor import N_OSLO, Env, env  # noqa: F401  (env is a fixture)

ANNET = [c for c in APP_CATEGORIES if c != "Trafikk"]
PLACES = [
    # label, lat, lon, radius, categories
    ("Tøyen skole", 59.91483, 10.77318, 1000, ["Vold", "Brann", "Savnet", "Ro og orden"]),
    ("Oslo S", 59.9110, 10.7522, 500, ANNET),
    ("Grønland", 59.9127, 10.7600, 2000, ["Innbrudd", "Brann", "Vold", "Ro og orden"]),
    ("Majorstuen", 59.9296, 10.7146, 300, list(APP_CATEGORIES)),
    ("Sentrum", 59.9133, 10.7389, 1500, ["Tyveri", "Ro og orden", "Andre"]),
]


async def add_place(
    db: Any, device: uuid.UUID, label: str, lat: float, lon: float, r: int, c: list[str]
) -> None:
    await db.execute(
        text("""
            INSERT INTO places (id, device_id, label, template, center, radius_m, categories, time_window,
                                kommunenummer)
            VALUES (:id, :d, :label, 'annet', ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography, :r, :c,
                    CAST(:tw AS jsonb), '0301')
        """),
        {"id": uuid.uuid4(), "d": device, "label": label, "lat": lat, "lon": lon, "r": r, "c": c,
         "tw": json.dumps({"all": True})},
    )  # fmt: skip


async def test_digest_counts_equal_the_place_lists(env: Env) -> None:  # noqa: F811
    res = await env.cycle()
    assert res.ok and res.new == N_OSLO
    db = env.conn
    await db.execute(
        text("""
            UPDATE events SET first_message_at = first_message_at + d, last_message_at = last_message_at + d
            FROM (SELECT now() - max(last_message_at) AS d FROM events) s
        """)
    )
    now = (await db.execute(text("SELECT now()"))).scalar_one()
    window = latest_window(now, "Europe/Oslo")

    async with api_client(db, now=lambda: now) as client:
        r = await client.post("/v1/devices")
        device = uuid.UUID(r.json()["device_id"])
        auth = {"Authorization": f"Bearer {r.json()['secret']}"}
        for p in PLACES:
            await add_place(db, device, *p)
        digest = (await client.get("/v1/digest", headers=auth)).json()
        assert digest["week"] == window.iso_week

        all_matched: set[str] = set()
        all_imprecise: set[str] = set()
        all_severe: set[str] = set()
        for place in digest["places"]:
            r = await client.get(f"/v1/places/{place['place_id']}/events", params={"days": 30}, headers=auth)
            assert r.status_code == 200, r.text
            inside = [
                e for e in r.json()["events"]
                if window.start <= datetime.fromisoformat(e["first_message_at"]) < window.end
            ]  # fmt: skip
            matched = [e for e in inside if e["relation"] == "match"]
            imprecise = [e for e in inside if e["relation"] == "imprecise_nearby"]
            severe = [e for e in matched if e["severity"] == "severe"]
            expected = (len(matched), len(severe), len(imprecise))
            assert (place["matched"], place["severe"], place["imprecise_nearby"]) == expected, place["label"]
            all_matched |= {e["id"] for e in matched}
            all_severe |= {e["id"] for e in severe}
            all_imprecise |= {e["id"] for e in imprecise}

    assert digest["totals"] == {
        "matched": len(all_matched),
        "severe": len(all_severe),
        "imprecise_nearby": len(all_imprecise - all_matched),
    }
    # The sample must exercise the rules, not compare zeros.
    assert sum(p["matched"] for p in digest["places"]) > 0, digest
    assert sum(p["imprecise_nearby"] for p in digest["places"]) > 0, digest
    # The sender computes the same numbers.
    dg = await device_digest(db, device, window, ["03", "32"])
    assert (dg.matched, dg.severe, dg.imprecise_nearby) == tuple(digest["totals"].values())
    assert datetime.fromisoformat(digest["to"]) == window.end and window.end <= now.astimezone(UTC)
