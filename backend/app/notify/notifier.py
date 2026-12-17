"""The notifier (spec §6.2, §8.7; D2, D6, D7): runs in the worker after each ingest commit.

1. **Plan**, in one transaction:
   - For each event the notifier hasn't handled (`events.notified_at IS NULL`), oldest first, find
     who gets a push, insert a `notifications` row per push (status `pending`) *before* sending,
     and mark the event handled.
   - The unique key (place, event, kind) means a (place, event) pair is never pushed twice, across
     cycles and restarts. «Once per device» is checked with the device row locked.
   - Severe events go to the matched places (§8.5) that pass the §6.2 push rules, at most one per
     device, to the device's nearest qualifying place (ties: the oldest). The device row is locked
     while that is decided (decided 2026-12-02, #19).
   - District-wide Savnet notices go to places in the district that follow Savnet, at most one per
     device, to the device's oldest qualifying place. The device row is locked while that is
     decided (D2). Other district notices are never pushed.
   - A device with its device-wide switch `alert_push` off (Settings, M2 D4) gets no push, for
     severe events or district notices, and no row: turning the switch back on never sends an old
     event. The place's own `push` switch must be on too.
   - An event first seen more than `push_late_after_s` after it was stored (the worker died between
     ingest and notify) is marked handled without a push (decided 2026-11-14).
   - An upgrade (D18, #60): when a thread update makes a handled event severe, the ingestor sets
     `upgraded_at` and clears `notified_at`, so the event comes back here. «Detection» is then
     `upgraded_at`, the first message may be up to `push_upgrade_max_age_min` (3 hours) old, and
     the title starts «Oppdatering: ». The other rules apply as before. A place, and a device, never
     gets a second push for an event, so severe → normal → severe pushes at most once.
2. **Deliver**: send to Expo in batches of ≤ 100, and record each ticket on its row (`sent` with the
   ticket id, or `error:<code>`). In dry run, log instead (`dry_run`). A token Expo reports as
   DeviceNotRegistered is set to NULL.
3. **Receipts**: rows `sent` more than 15 minutes ago get their receipt (`ok` or `error:<code>`).
   A receipt still missing after a day is `receipt_missing`.

Events placed or improved later (a thread update, the step 1 command) are not pushed: they were
already handled when first stored. The one exception is an update that makes the event severe
(decided 2026-12-16, D18).
"""

from __future__ import annotations

import json
import logging
from collections.abc import Callable
from contextlib import AbstractAsyncContextManager
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any, Protocol

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from app.match.categories import app_category
from app.match.rules import places_for_event
from app.notify.copy import DISTRICT_BODY, district_title, push_body, push_title
from app.notify.expo import ExpoClient, ExpoFailed, error_code
from app.notify.rules import Facts, day_bounds, why_not
from app.settings import Settings

log = logging.getLogger("app.notify")

DEVICE_NOT_REGISTERED = "DeviceNotRegistered"


class Begins(Protocol):
    """An AsyncEngine, or anything with the same begin() (tests use savepoints)."""

    def begin(self) -> AbstractAsyncContextManager[AsyncConnection]: ...


@dataclass
class Outgoing:
    notification_id: int
    token: str
    title: str
    body: str
    event_id: str
    place_id: str

    def message(self) -> dict[str, Any]:
        return {
            "to": self.token,
            "title": self.title,
            "body": self.body,
            "data": {"event_id": self.event_id, "place_id": self.place_id},
            "sound": "default",
            "priority": "high",
        }


@dataclass
class NotifyResult:
    events: int = 0  # events handled this run
    late: int = 0  # handled without a push because the notifier saw them too late
    planned: int = 0  # notifications rows inserted
    sent: int = 0  # accepted by Expo (or logged, in dry run)
    failed: int = 0
    receipts_ok: int = 0
    receipts_error: int = 0
    skipped: dict[str, int] = field(default_factory=dict)  # why matched places got no push

    def skip(self, reason: str) -> None:
        self.skipped[reason] = self.skipped.get(reason, 0) + 1


def _window(v: Any) -> dict[str, Any]:
    return v if isinstance(v, dict) else json.loads(v)


def _by_device(places: list[Any]) -> dict[Any, list[Any]]:
    """Group place rows by device, keeping their order. Devices come in sorted order, so two
    notifiers lock device rows in the same order."""
    out: dict[Any, list[Any]] = {}
    for p in places:
        out.setdefault(p.device_id, []).append(p)
    return dict(sorted(out.items(), key=lambda kv: str(kv[0])))


class Notifier:
    def __init__(
        self, settings: Settings, expo: ExpoClient | None, clock: Callable[[], datetime] | None = None
    ) -> None:
        self.settings = settings
        self.expo = expo
        self.dry_run = settings.push_dry_run or expo is None
        self._clock = clock  # tests set it; otherwise the database's clock_timestamp()

    async def _now(self, conn: AsyncConnection) -> datetime:
        if self._clock is not None:
            return self._clock()
        return (await conn.execute(text("SELECT clock_timestamp()"))).scalar_one()

    async def run(self, engine: Begins) -> NotifyResult:
        res = NotifyResult()
        async with engine.begin() as conn:
            outgoing = await self.plan(conn, res)
        if outgoing:
            async with engine.begin() as conn:
                await self.deliver(conn, outgoing, res)
        if not self.dry_run:
            async with engine.begin() as conn:
                await self.poll_receipts(conn, res)
        if res.events or res.planned or res.receipts_ok or res.receipts_error:
            log.info(
                "notify: %d events, %d late, %d pushes planned, %d sent%s, %d failed, "
                "receipts %d ok / %d error; no push: %s",
                res.events, res.late, res.planned, res.sent, " (dry run)" if self.dry_run else "", res.failed,
                res.receipts_ok, res.receipts_error,
                ", ".join(f"{k} {v}" for k, v in sorted(res.skipped.items())) or "-",
            )  # fmt: skip
        return res

    # --- 1. plan ------------------------------------------------------------------------------

    async def plan(self, conn: AsyncConnection, res: NotifyResult) -> list[Outgoing]:
        now = await self._now(conn)
        pending = (
            await conn.execute(
                text("""
                    SELECT id, scope, category, severity, first_message_at, ingested_at, upgraded_at,
                           is_active,
                           precision_tier, geocode_method, geocode_match, area, municipality, district
                    FROM events WHERE notified_at IS NULL
                    ORDER BY ingested_at NULLS FIRST, id
                    FOR UPDATE SKIP LOCKED
                """)
            )
        ).all()
        outgoing: list[Outgoing] = []
        late = timedelta(seconds=self.settings.push_late_after_s)
        for e in pending:
            res.events += 1
            detected = e.upgraded_at or e.ingested_at
            if detected is None or now - detected > late:
                res.late += 1
            elif e.scope == "distrikt":
                outgoing += await self._plan_district(conn, e, now, res)
            else:
                outgoing += await self._plan_event(conn, e, now, res)
        if pending:
            await conn.execute(
                text("UPDATE events SET notified_at = :now WHERE id = ANY(:ids)"),
                {"ids": [e.id for e in pending], "now": now},
            )
        return outgoing

    async def _pushes_today(self, conn: AsyncConnection, place_id: Any, now: datetime, tz: str) -> int:
        start, end = day_bounds(now, tz)
        return int(
            (
                await conn.execute(
                    text("""
                        SELECT count(*) FROM notifications
                        WHERE place_id = :p AND kind = 'push' AND sent_at >= :s AND sent_at < :e
                    """),
                    {"p": place_id, "s": start, "e": end},
                )
            ).scalar_one()
        )

    def _facts(self, e: Any, place: Any, tz: str, token: str | None, pushes_today: int) -> Facts:
        return Facts(
            severe=e.severity == "severe",
            first_message_at=e.first_message_at,
            detected_at=e.upgraded_at or e.ingested_at,
            window=_window(place.time_window),
            tz=tz,
            pushes_today=pushes_today,
            push_on=place.push,
            has_token=bool(token),
        )

    def _why_not(self, f: Facts, *, upgrade: bool) -> str | None:
        s = self.settings
        max_age = s.push_upgrade_max_age_min if upgrade else s.push_max_age_min
        return why_not(f, max_age_min=max_age, daily_limit=s.push_daily_limit)

    async def _insert(self, conn: AsyncConnection, place_id: Any, event_id: str, now: datetime) -> int | None:
        row = (
            await conn.execute(
                text("""
                    INSERT INTO notifications (place_id, event_id, kind, status, sent_at)
                    VALUES (:p, :e, 'push', 'pending', :now)
                    ON CONFLICT (place_id, event_id, kind) DO NOTHING
                    RETURNING id
                """),
                {"p": place_id, "e": event_id, "now": now},
            )
        ).first()
        return row[0] if row else None

    async def _plan_event(
        self, conn: AsyncConnection, e: Any, now: datetime, res: NotifyResult
    ) -> list[Outgoing]:
        if e.severity != "severe":
            return []  # nothing to push; skip the place lookup
        places = await places_for_event(conn, e.id)
        if not places:
            return []
        body = push_body(
            category=e.category,
            is_active=e.is_active,
            precision_tier=e.precision_tier,
            geocode_method=e.geocode_method,
            geocode_match=e.geocode_match,
            area=e.area,
            municipality=e.municipality,
            district=e.district,
        )
        out: list[Outgoing] = []
        for device_id, device_places in _by_device(places).items():
            # #19: once per device, at its nearest qualifying place (ties: the oldest).
            device_places.sort(key=lambda p: (p.distance_m, p.created_at, str(p.id)))
            o = await self._once_per_device(
                conn,
                e,
                device_id,
                device_places,
                now,
                res,
                lambda p: (
                    push_title(
                        category=e.category,
                        distance_m=p.distance_m,
                        place_label_text=p.label,
                        update=e.upgraded_at is not None,
                    ),
                    body,
                ),
            )
            if o:
                out.append(o)
        return out

    async def _once_per_device(
        self,
        conn: AsyncConnection,
        e: Any,
        device_id: Any,
        places: list[Any],
        now: datetime,
        res: NotifyResult,
        text_for: Callable[[Any], tuple[str, str]],
    ) -> Outgoing | None:
        """Push e to the first place in `places` (all on one device) that passes the push rules,
        unless the device already has a push for e or has alert pushes off (M2 D4). The
        notifications key is per place, so «once per device» is checked here, with the device row
        locked (D2, #19)."""
        d = (
            await conn.execute(
                text("SELECT id, tz, push_token, alert_push FROM devices WHERE id = :d FOR UPDATE"),
                {"d": device_id},
            )
        ).one()
        if not d.alert_push:
            res.skip("alert push off")
            return None
        already = (
            await conn.execute(
                text("""
                    SELECT 1 FROM notifications n JOIN places p ON p.id = n.place_id
                    WHERE n.event_id = :e AND n.kind = 'push' AND p.device_id = :d
                """),
                {"e": e.id, "d": device_id},
            )
        ).first()
        if already:
            res.skip("already pushed")
            return None
        for p in places:
            facts = self._facts(e, p, d.tz, d.push_token, await self._pushes_today(conn, p.id, now, d.tz))
            reason = self._why_not(facts, upgrade=e.upgraded_at is not None)
            if reason:
                res.skip(reason)
                continue
            nid = await self._insert(conn, p.id, e.id, now)
            if nid is None:
                continue
            res.planned += 1
            title, body = text_for(p)
            return Outgoing(nid, d.push_token, title, body, e.id, str(p.id))
        return None

    async def _plan_district(
        self, conn: AsyncConnection, e: Any, now: datetime, res: NotifyResult
    ) -> list[Outgoing]:
        if app_category(e.category) != "Savnet":
            return []  # D2: other district notices are never pushed
        rows = (
            await conn.execute(
                text("""
                    SELECT p.id, p.device_id, p.label, p.time_window, p.push, p.created_at
                    FROM places p
                    WHERE 'Savnet' = ANY (p.categories)
                      AND p.kommunenummer IN (
                        SELECT DISTINCT kommunenummer FROM events
                        WHERE scope = 'kommune' AND kommunenummer IS NOT NULL
                          AND lower(district) = lower(:district)
                      )
                    ORDER BY p.device_id, p.created_at, p.id
                """),
                {"district": e.district or e.municipality},
            )
        ).all()
        title = district_title(category=e.category, district=e.district or e.municipality)
        out: list[Outgoing] = []
        for device_id, places in _by_device(rows).items():  # each device's places, oldest first
            o = await self._once_per_device(
                conn, e, device_id, places, now, res, lambda _p: (title, DISTRICT_BODY)
            )
            if o:
                out.append(o)
        return out

    # --- 2. deliver ---------------------------------------------------------------------------

    async def _set(self, conn: AsyncConnection, nid: int, status: str, ticket_id: str | None = None) -> None:
        # sent_at becomes the time Expo accepted it (step 13 measures latency to it).
        await conn.execute(
            text("""
                UPDATE notifications SET status = :s, ticket_id = COALESCE(:t, ticket_id), sent_at = :now
                WHERE id = :id
            """),
            {"s": status, "t": ticket_id, "id": nid, "now": await self._now(conn)},
        )

    async def _forget_token(self, conn: AsyncConnection, token: str) -> None:
        await conn.execute(text("UPDATE devices SET push_token = NULL WHERE push_token = :t"), {"t": token})

    async def deliver(self, conn: AsyncConnection, outgoing: list[Outgoing], res: NotifyResult) -> None:
        if self.dry_run:
            for o in outgoing:
                log.info(
                    "push (dry run): event %s → place %s: %s | %s", o.event_id, o.place_id, o.title, o.body
                )
                await self._set(conn, o.notification_id, "dry_run")
                res.sent += 1
            return
        assert self.expo is not None
        try:
            tickets = await self.expo.send([o.message() for o in outgoing])
        except ExpoFailed as e:
            log.error("notify: Expo send failed for %d pushes: %s", len(outgoing), e)
            for o in outgoing:
                await self._set(conn, o.notification_id, "error:send_failed")
            res.failed += len(outgoing)
            return
        for o, t in zip(outgoing, tickets, strict=True):
            if t.get("status") == "ok" and t.get("id"):
                await self._set(conn, o.notification_id, "sent", str(t["id"]))
                res.sent += 1
                # No push text: it holds the place's label (§8.8).
                log.info("push: event %s → place %s", o.event_id, o.place_id)
                continue
            code = error_code(t)
            await self._set(conn, o.notification_id, f"error:{code}")
            res.failed += 1
            log.warning("notify: push for event %s → place %s rejected: %s", o.event_id, o.place_id, code)
            if code == DEVICE_NOT_REGISTERED:
                await self._forget_token(conn, o.token)

    # --- 3. receipts --------------------------------------------------------------------------

    async def poll_receipts(self, conn: AsyncConnection, res: NotifyResult) -> None:
        assert self.expo is not None
        rows = (
            await conn.execute(
                text("""
                    SELECT n.id, n.ticket_id, p.device_id,
                           n.sent_at < CAST(:now AS timestamptz) - make_interval(secs => :give_up) AS expired
                    FROM notifications n JOIN places p ON p.id = n.place_id
                    WHERE n.status = 'sent'
                      AND n.sent_at < CAST(:now AS timestamptz) - make_interval(secs => :delay)
                    ORDER BY n.sent_at
                    LIMIT 1000
                """),
                {
                    "delay": self.settings.receipt_delay_s,
                    "give_up": self.settings.receipt_give_up_s,
                    "now": await self._now(conn),
                },
            )
        ).all()
        if not rows:
            return
        try:
            receipts = await self.expo.receipts([r.ticket_id for r in rows])
        except ExpoFailed as e:
            log.warning("notify: Expo receipts failed, retried next cycle: %s", e)
            return
        for r in rows:
            rec = receipts.get(r.ticket_id)
            if rec is None:
                if r.expired:
                    await conn.execute(
                        text("UPDATE notifications SET status = 'receipt_missing' WHERE id = :id"),
                        {"id": r.id},
                    )
                continue
            if rec.get("status") == "ok":
                status = "ok"
                res.receipts_ok += 1
            else:
                code = error_code(rec)
                status = f"error:{code}"
                res.receipts_error += 1
                log.warning("notify: receipt for notification %d: %s", r.id, code)
                if code == DEVICE_NOT_REGISTERED:
                    await conn.execute(
                        text("UPDATE devices SET push_token = NULL WHERE id = :d"), {"d": r.device_id}
                    )
            await conn.execute(
                text("UPDATE notifications SET status = :s WHERE id = :id"), {"s": status, "id": r.id}
            )
