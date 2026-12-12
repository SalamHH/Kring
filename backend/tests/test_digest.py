"""M2 step 2: the weekly digest job and GET /v1/digest (spec §6 F7, §7.4, §8.7; D9-D11).

Time is controlled: the sender gets a fixed clock, GET /v1/digest a fixed `now`. Expo is mocked
(respx), as in the notifier tests, whose helpers this module reuses. 2026-11-22 is a Sunday in
ISO week 47; 2026-10-25 is the last Sunday of October, when Oslo goes from CEST to CET.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import text

from app.digest.copy import digest_body, digest_title, hendelser
from app.digest.sender import DigestResult, DigestSender
from app.digest.window import due_window, latest_window
from app.notify.expo import ExpoClient
from app.settings import Settings
from tests import test_notify
from tests.api_client import api_client
from tests.test_notify import OSLO, PUSH_URL, RECEIPTS_URL, Conn, Env, _no_sleep, _words

env = test_notify.env  # the notifier tests' fixture

SUNDAY_18 = datetime(2026, 11, 22, 18, 0, tzinfo=OSLO)


def sender(env: Env, *, dry_run: bool = False, **settings: Any) -> DigestSender:
    client = ExpoClient(env.http, PUSH_URL, RECEIPTS_URL, sleep=_no_sleep)
    return DigestSender(Settings(push_dry_run=dry_run, **settings), client, clock=lambda: env.now)


async def run(env: Env, s: DigestSender | None = None) -> DigestResult:
    return await (s or sender(env)).run(Conn(env.db))


async def sends(env: Env, device: uuid.UUID | None = None) -> list[Any]:
    cond = "WHERE device_id = :d" if device else ""
    return (
        await env.db.execute(
            text(f"SELECT * FROM digest_sends {cond} ORDER BY sent_at"), {"d": device} if device else {}
        )
    ).all()


def digests(env: Env) -> list[dict[str, Any]]:
    return [m for m in env.expo.messages if m.get("data", {}).get("kind") == "digest"]


# --- the window ----------------------------------------------------------------------------


def test_latest_window_ends_on_the_last_sunday_18_00() -> None:
    w = latest_window(SUNDAY_18, "Europe/Oslo")
    assert (w.start, w.end, w.iso_week, w.week_number) == (
        datetime(2026, 11, 15, 18, tzinfo=OSLO), SUNDAY_18, "2026-W47", 47,
    )  # fmt: skip
    before = latest_window(SUNDAY_18 - timedelta(minutes=1), "Europe/Oslo")
    assert before.end == datetime(2026, 11, 15, 18, tzinfo=OSLO) and before.iso_week == "2026-W46"
    # Any day of the next week still sees W47 as the latest.
    assert latest_window(datetime(2026, 11, 28, 23, 59, tzinfo=OSLO), "Europe/Oslo").iso_week == "2026-W47"


def test_the_window_in_the_dst_week_is_7_calendar_days() -> None:
    w = latest_window(datetime(2026, 10, 25, 18, tzinfo=OSLO), "Europe/Oslo")
    assert w.start == datetime(2026, 10, 18, 18, tzinfo=OSLO)  # CEST, 16:00 UTC
    assert w.end == datetime(2026, 10, 25, 18, tzinfo=OSLO)  # CET, 17:00 UTC
    assert w.end.astimezone(UTC) - w.start.astimezone(UTC) == timedelta(hours=169)
    assert w.iso_week == "2026-W43"


def test_iso_week_at_the_year_boundary() -> None:
    assert latest_window(datetime(2027, 1, 3, 18, tzinfo=OSLO), "Europe/Oslo").iso_week == "2026-W53"


def test_due_up_to_6_hours_late() -> None:
    assert due_window(SUNDAY_18 - timedelta(seconds=1), "Europe/Oslo") is None
    assert due_window(SUNDAY_18, "Europe/Oslo") is not None
    assert due_window(SUNDAY_18 + timedelta(hours=6), "Europe/Oslo") is not None
    assert due_window(SUNDAY_18 + timedelta(hours=6, minutes=1), "Europe/Oslo") is None


# --- sending -------------------------------------------------------------------------------


async def test_sent_once_at_sunday_18_00(env: Env, caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level("INFO", logger="app.digest")
    device = await env.device()
    await env.place(device, label="Skolen")
    env.now = SUNDAY_18 - timedelta(minutes=1)
    res = await run(env)
    assert res.planned == 0 and await sends(env) == []

    env.now = SUNDAY_18
    res = await run(env)
    assert (res.planned, res.sent) == (1, 1)
    [m] = env.expo.messages
    assert m["to"] == await env.token(device)
    assert m["data"] == {"kind": "digest", "week": "2026-W47"}
    assert m["title"] == "Uke 47: rolig ved Skolen" and m["body"] == "Ingen hendelser siste 7 dager."
    [row] = await sends(env)
    assert (row.iso_week, row.status, row.ticket_id) == ("2026-W47", "sent", "ticket-1-0")
    # The log has the device and the week, never the push text with the label (§8.8).
    assert f"digest: device {device} 2026-W47" in caplog.text and "Skolen" not in caplog.text

    env.now = SUNDAY_18 + timedelta(minutes=1)
    assert (await run(env)).planned == 0  # the next cycle
    assert (await run(env, sender(env))).planned == 0  # a restarted worker
    assert len(env.expo.messages) == 1


@pytest.mark.parametrize(
    ("late", "sent"), [(timedelta(hours=6), True), (timedelta(hours=6, minutes=1), False)]
)
async def test_caught_up_6_hours_late_never_later(env: Env, late: timedelta, sent: bool) -> None:
    device = await env.device()
    await env.place(device)
    env.now = SUNDAY_18 + late
    res = await run(env)
    assert res.planned == (1 if sent else 0) and len(await sends(env)) == (1 if sent else 0)


async def test_a_device_in_another_tz_gets_it_at_its_own_18_00(env: Env) -> None:
    ny = ZoneInfo("America/New_York")  # 6 hours behind Oslo in November
    oslo_device = await env.device()
    await env.place(oslo_device)
    ny_device = await env.device(tz="America/New_York")
    await env.place(ny_device)

    env.now = SUNDAY_18
    await run(env)
    assert [m["to"] for m in env.expo.messages] == [await env.token(oslo_device)]

    env.now = datetime(2026, 11, 22, 17, 59, tzinfo=ny)
    assert (await run(env)).planned == 0  # 23:59 in Oslo: the Oslo device is done, NY not due
    env.now = datetime(2026, 11, 22, 18, 0, tzinfo=ny)
    await run(env)
    assert [m["to"] for m in env.expo.messages][-1] == await env.token(ny_device)
    assert {r.iso_week for r in await sends(env)} == {"2026-W47"}


async def test_the_dst_week_counts_by_local_time(env: Env) -> None:
    device = await env.device()
    await env.place(device, label="Skolen")
    for first in (
        datetime(2026, 10, 18, 17, 59, tzinfo=OSLO),  # before the window
        datetime(2026, 10, 18, 18, 0, tzinfo=OSLO),  # first moment, CEST
        datetime(2026, 10, 25, 17, 59, tzinfo=OSLO),  # last minute, CET
        datetime(2026, 10, 25, 18, 0, tzinfo=OSLO),  # the next window
    ):
        await env.event(first=first)
    env.now = datetime(2026, 10, 25, 18, 0, tzinfo=OSLO)  # 17:00 UTC
    await run(env)
    [m] = env.expo.messages
    assert m["title"] == "Uke 43: 2 hendelser ved Skolen" and m["data"]["week"] == "2026-W43"


@pytest.mark.parametrize("case", ["digest_push_off", "no_token", "no_places", "only_uncovered"])
async def test_no_digest_and_no_row(env: Env, case: str) -> None:
    device = await env.device(token=None if case == "no_token" else "auto")
    if case == "digest_push_off":
        await env.db.execute(text("UPDATE devices SET digest_push = false WHERE id = :d"), {"d": device})
    if case != "no_places":
        await env.place(device, knr="5001" if case == "only_uncovered" else "0301")  # 5001 Trondheim
    env.now = SUNDAY_18
    assert (await run(env)).planned == 0
    assert env.expo.messages == [] and await sends(env) == []


async def test_alert_push_and_place_push_off_dont_stop_the_digest(env: Env) -> None:
    device = await env.device()
    await env.place(device, push=False)
    await env.db.execute(text("UPDATE devices SET alert_push = false WHERE id = :d"), {"d": device})
    env.now = SUNDAY_18
    assert (await run(env)).planned == 1


async def test_counts_and_copy_for_several_places(env: Env) -> None:
    device = await env.device()
    await env.place(device, label="Hjemme")
    await env.place(device, label="Skolen", north_m=100)  # both contain the events below
    await env.place(device, label="Hytta", knr="5001")  # not covered: left out
    week = SUNDAY_18 - timedelta(days=2)
    await env.event(first=week)  # severe Brann, matched at both places: one incident
    await env.event(first=week, category="Ro og orden", severity="normal")
    await env.event(first=week, tier="bydel", distance=1500)  # imprecise nearby (u 100 → 1 600 m)
    await env.event(first=week, category="Tyveri")  # not followed
    await env.event(first=SUNDAY_18 - timedelta(days=8))  # last week
    env.now = SUNDAY_18
    await run(env)
    [m] = env.expo.messages
    assert m["title"] == "Uke 47: 2 hendelser rundt stedene dine"
    assert m["body"] == "1 alvorlig."  # the bydel event is 1 600 m off at most: outside 1 000 + 100


async def test_imprecise_nearby_in_the_body(env: Env) -> None:
    device = await env.device()
    await env.place(device, label="Skolen")
    week = SUNDAY_18 - timedelta(days=2)
    await env.event(first=week)
    await env.event(first=week, tier="bydel", distance=1050)  # distance ≤ radius + u
    await env.event(first=week, tier="bydel", distance=1080)
    env.now = SUNDAY_18
    await run(env)
    [m] = env.expo.messages
    assert (m["title"], m["body"]) == (
        "Uke 47: 1 hendelse ved Skolen",
        "1 alvorlig. 2 til er bare oppgitt med bydel.",
    )


async def test_district_notices_are_not_counted(env: Env) -> None:
    device = await env.device()
    await env.place(device, label="Skolen")
    await env.event(first=SUNDAY_18 - timedelta(days=1), scope="distrikt", category="Savnet", distance=None)
    env.now = SUNDAY_18
    await run(env)
    assert env.expo.messages[0]["title"] == "Uke 47: rolig ved Skolen"


async def test_a_digest_doesnt_count_towards_the_daily_push_limit(env: Env) -> None:
    device = await env.device()
    pid = await env.place(device)
    env.now = SUNDAY_18 + timedelta(minutes=5)
    for i in range(2):  # two pushes earlier today
        eid = await env.event(first=SUNDAY_18 - timedelta(hours=3 + i))
        await env.db.execute(
            text("INSERT INTO notifications (place_id, event_id, kind, sent_at) VALUES (:p, :e, 'push', :t)"),
            {"p": pid, "e": eid, "t": SUNDAY_18 - timedelta(hours=2)},
        )
    await env.db.execute(text("UPDATE events SET notified_at = now()"))
    await run(env)  # the digest
    await env.event()  # a third severe incident today
    res = await env.run()  # the notifier
    assert res.planned == 1 and len(env.expo.messages) == 2


async def test_dry_run_logs_and_marks_the_row(env: Env, caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level("INFO", logger="app.digest")
    device = await env.device()
    await env.place(device, label="Skolen")
    env.now = SUNDAY_18
    res = await run(env, sender(env, dry_run=True))
    assert res.sent == 1 and env.expo.sent == []
    assert [r.status for r in await sends(env)] == ["dry_run"]
    assert f"digest (dry run): device {device} 2026-W47: Uke 47: rolig ved Skolen" in caplog.text
    assert "ExponentPushToken" not in caplog.text


async def test_a_send_failure_marks_the_row_and_never_resends(env: Env) -> None:
    device = await env.device()
    await env.place(device)
    env.now = SUNDAY_18
    env.expo.fail = True
    assert (await run(env)).failed == 1
    env.expo.fail = False
    env.now += timedelta(minutes=1)
    assert (await run(env)).planned == 0
    assert [r.status for r in await sends(env, device)] == ["error:send_failed"]


async def test_receipts_and_device_not_registered(env: Env) -> None:
    devices = [await env.device() for _ in range(3)]
    for d in devices:
        await env.place(d)
    rejected = await env.device()
    await env.place(rejected)
    env.expo.ticket_errors[await env.token(rejected)] = "DeviceNotRegistered"
    env.now = SUNDAY_18
    await run(env)
    assert await env.token(rejected) is None  # the ticket said so
    ticket = {r.device_id: r.ticket_id for r in await sends(env)}
    env.expo.receipts = {
        ticket[devices[0]]: {"status": "ok"},
        ticket[devices[1]]: {
            "status": "error",
            "message": "gone",
            "details": {"error": "DeviceNotRegistered"},
        },
    }
    env.now = SUNDAY_18 + timedelta(minutes=14)
    await run(env)
    assert env.expo.receipt_requests == []  # not before 15 minutes
    env.now = SUNDAY_18 + timedelta(minutes=16)
    res = await run(env)
    assert (res.receipts_ok, res.receipts_error) == (1, 1)
    status = {r.device_id: r.status for r in await sends(env)}
    assert status == {
        devices[0]: "ok", devices[1]: "error:DeviceNotRegistered", devices[2]: "sent",
        rejected: "error:DeviceNotRegistered",
    }  # fmt: skip
    assert await env.token(devices[1]) is None and await env.token(devices[0]) is not None
    env.now = SUNDAY_18 + timedelta(days=1, minutes=1)
    await run(env)
    assert {r.device_id: r.status for r in await sends(env)}[devices[2]] == "receipt_missing"


async def test_deleting_a_device_deletes_its_digest_sends(env: Env) -> None:
    device = await env.device()
    await env.place(device)
    env.now = SUNDAY_18
    await run(env)
    await env.db.execute(text("DELETE FROM devices WHERE id = :d"), {"d": device})
    assert await sends(env) == []


async def test_notifications_has_no_digest_kind_any_more(env: Env) -> None:
    device = await env.device()
    pid = await env.place(device)
    eid = await env.event()
    with pytest.raises(Exception, match="notifications_kind_check"):
        async with env.db.begin_nested():
            await env.db.execute(
                text("INSERT INTO notifications (place_id, event_id, kind) VALUES (:p, :e, 'digest')"),
                {"p": pid, "e": eid},
            )


# --- copy ----------------------------------------------------------------------------------


def test_titles() -> None:
    assert digest_title(week_number=46, matched=0, labels=["Skolen"]) == "Uke 46: rolig ved Skolen"
    assert digest_title(week_number=46, matched=1, labels=["Skolen"]) == "Uke 46: 1 hendelse ved Skolen"
    assert digest_title(week_number=46, matched=2, labels=["Skolen"]) == "Uke 46: 2 hendelser ved Skolen"
    two = ["Skolen", "Hjemme"]
    assert digest_title(week_number=46, matched=0, labels=two) == "Uke 46: rolig rundt stedene dine"
    assert digest_title(week_number=46, matched=4, labels=two) == "Uke 46: 4 hendelser rundt stedene dine"


def test_plurals() -> None:
    assert [hendelser(n) for n in (0, 1, 2, 4)] == ["0 hendelser", "1 hendelse", "2 hendelser", "4 hendelser"]


@pytest.mark.parametrize(
    ("matched", "severe", "imprecise", "body"),
    [
        (0, 0, 0, "Ingen hendelser siste 7 dager."),
        (0, 0, 2, "Ingen hendelser siste 7 dager. 2 i nærheten er bare oppgitt med bydel."),
        (4, 1, 2, "1 alvorlig. 2 til er bare oppgitt med bydel."),
        (4, 2, 0, "2 alvorlige."),
        (3, 0, 1, "Ingen alvorlige. 1 til er bare oppgitt med bydel."),
    ],
)
def test_bodies(matched: int, severe: int, imprecise: int, body: str) -> None:
    assert digest_body(matched=matched, severe=severe, imprecise_nearby=imprecise) == body


async def test_no_police_text_in_title_or_body(env: Env) -> None:
    police = "Mann i 40-årene med kniv truet ansatte ved Grønland T-bane, beskrevet som høy med mørk jakke."
    device = await env.device()
    await env.place(device, label="Skolen")
    await env.event(first=SUNDAY_18 - timedelta(days=1), message=police)
    env.now = SUNDAY_18
    await run(env)
    [m] = env.expo.messages
    ours = _words(m["title"] + " " + m["body"])
    common = {"i", "med", "ved", "som"}
    assert not (ours & (_words(police) - common)), ours & _words(police)


# --- GET /v1/digest ------------------------------------------------------------------------


async def test_get_digest(env: Env) -> None:
    async with api_client(env.db, now=lambda: SUNDAY_18 + timedelta(days=1)) as client:
        r = await client.post("/v1/devices")
        did, secret = uuid.UUID(r.json()["device_id"]), r.json()["secret"]
        hjemme = await env.place(did, label="Hjemme", created=SUNDAY_18 - timedelta(days=30))
        skolen = await env.place(
            did, label="Skolen", north_m=100, radius=1500, created=SUNDAY_18 - timedelta(days=20)
        )
        await env.place(did, label="Hytta", knr="5001")
        week = SUNDAY_18 - timedelta(days=2)
        await env.event(first=week)
        await env.event(first=week, category="Ro og orden", severity="normal", distance=1200)  # Skolen only
        await env.event(first=week, tier="bydel", distance=1050)
        await env.event(first=week, category="Trafikk")  # hidden: neither follows Trafikk
        await env.event(first=SUNDAY_18 + timedelta(hours=1))  # this week, not ended yet
        r = await client.get("/v1/digest", headers={"Authorization": f"Bearer {secret}"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["week"] == "2026-W47"
    assert datetime.fromisoformat(body["from"]) == datetime(2026, 11, 15, 18, tzinfo=OSLO)
    assert datetime.fromisoformat(body["to"]) == SUNDAY_18
    assert body["places"] == [
        {"place_id": str(hjemme), "label": "Hjemme", "radius_m": 1000, "matched": 1, "severe": 1,
         "imprecise_nearby": 1},
        {"place_id": str(skolen), "label": "Skolen", "radius_m": 1500, "matched": 2, "severe": 1,
         "imprecise_nearby": 1},
    ]  # fmt: skip
    assert body["totals"] == {"matched": 2, "severe": 1, "imprecise_nearby": 1}  # distinct incidents
    assert body["hidden_traffic"] == 1


async def test_get_digest_for_a_new_device_and_without_covered_places(env: Env) -> None:
    now = datetime(2026, 11, 25, 9, tzinfo=UTC)  # Wednesday
    async with api_client(env.db, now=lambda: now) as client:
        r = await client.post("/v1/devices", json={"tz": "Europe/Oslo"})
        did, auth = uuid.UUID(r.json()["device_id"]), {"Authorization": f"Bearer {r.json()['secret']}"}
        r = await client.get("/v1/digest", headers=auth)
        assert r.status_code == 200 and r.json()["places"] == [] and r.json()["week"] == "2026-W47"
        await env.place(did, label="Skolen")  # made after the window: it still shows last week
        await env.event(first=SUNDAY_18 - timedelta(days=1))
        r = await client.get("/v1/digest", headers=auth)
        assert [p["matched"] for p in r.json()["places"]] == [1]
        assert (await client.get("/v1/digest")).status_code == 401
