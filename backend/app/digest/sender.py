"""The weekly digest push (spec §6 F7, §7.4, §8.7; M2 D9-D11). The worker runs it every cycle,
after the notifier.

1. **Plan**, in one transaction: for each device with `digest_push` on, a push token and at least
   one covered place, whose digest is due (Sunday 18:00 in its tz, up to 6 hours late), insert a
   `digest_sends` row (status `pending`) *before* sending. Its unique key (device, ISO week) means
   a device never gets the same week twice, across cycles and restarts. The digest is sent in a
   quiet week too, and doesn't count towards the 3 pushes a day.
2. **Deliver**: as for pushes (`app.notify.notifier`): batches of ≤ 100, `sent` with the ticket id
   or `error:<code>`, `dry_run` in dry run, and a token Expo reports as DeviceNotRegistered is set
   to NULL.
3. **Receipts**: polled with the same delays as push receipts: `ok`, `error:<code>`, or
   `receipt_missing` after a day.

Payload data: `{kind: "digest", week: "2026-W46"}`.

Every cycle reads the eligible devices and works out in Python whether each one is due; outside
Sunday evening nothing more happens. That is cheap at beta scale (§14 M4 revisits it).
"""

from __future__ import annotations

import logging
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from app.digest.copy import digest_body, digest_title
from app.digest.counts import COVERED_SQL, device_digest
from app.digest.window import SEND_LATE, due_window
from app.notify.expo import ExpoClient, ExpoFailed, error_code
from app.notify.notifier import DEVICE_NOT_REGISTERED, Begins
from app.settings import Settings

log = logging.getLogger("app.digest")


@dataclass
class OutgoingDigest:
    device_id: Any
    iso_week: str
    token: str
    title: str
    body: str

    def message(self) -> dict[str, Any]:
        return {
            "to": self.token,
            "title": self.title,
            "body": self.body,
            "data": {"kind": "digest", "week": self.iso_week},
            "sound": "default",
        }


@dataclass
class DigestResult:
    planned: int = 0
    sent: int = 0
    failed: int = 0
    receipts_ok: int = 0
    receipts_error: int = 0


class DigestSender:
    def __init__(
        self,
        settings: Settings,
        expo: ExpoClient | None,
        clock: Callable[[], datetime] | None = None,
        late: timedelta = SEND_LATE,
    ) -> None:
        self.settings = settings
        self.expo = expo
        self.dry_run = settings.push_dry_run or expo is None
        self.late = late
        self._clock = clock  # tests set it; otherwise the database's clock_timestamp()

    async def _now(self, conn: AsyncConnection) -> datetime:
        if self._clock is not None:
            return self._clock()
        return (await conn.execute(text("SELECT clock_timestamp()"))).scalar_one()

    async def run(self, engine: Begins) -> DigestResult:
        res = DigestResult()
        async with engine.begin() as conn:
            outgoing = await self.plan(conn, res)
        if outgoing:
            async with engine.begin() as conn:
                await self.deliver(conn, outgoing, res)
        if not self.dry_run:
            async with engine.begin() as conn:
                await self.poll_receipts(conn, res)
        if res.planned or res.receipts_ok or res.receipts_error:
            log.info(
                "digest: %d planned, %d sent%s, %d failed, receipts %d ok / %d error",
                res.planned, res.sent, " (dry run)" if self.dry_run else "", res.failed,
                res.receipts_ok, res.receipts_error,
            )  # fmt: skip
        return res

    # --- 1. plan ------------------------------------------------------------------------------

    async def plan(self, conn: AsyncConnection, res: DigestResult) -> list[OutgoingDigest]:
        now = await self._now(conn)
        fylker = self.settings.allowed_fylker
        devices = (
            await conn.execute(
                text(f"""
                    SELECT d.id, d.tz, d.push_token FROM devices d
                    WHERE d.digest_push AND d.push_token IS NOT NULL
                      AND EXISTS (SELECT 1 FROM places p WHERE p.device_id = d.id AND {COVERED_SQL})
                    ORDER BY d.id
                """),
                {"fylker": fylker},
            )
        ).all()
        out: list[OutgoingDigest] = []
        for d in devices:
            w = due_window(now, d.tz, self.late)
            if w is None:
                continue
            inserted = (
                await conn.execute(
                    text("""
                        INSERT INTO digest_sends (device_id, iso_week, status, sent_at)
                        VALUES (:d, :w, 'pending', :now)
                        ON CONFLICT (device_id, iso_week) DO NOTHING
                        RETURNING device_id
                    """),
                    {"d": d.id, "w": w.iso_week, "now": now},
                )
            ).first()
            if inserted is None:
                continue  # already sent this week
            dg = await device_digest(conn, d.id, w, fylker)
            title = digest_title(
                week_number=w.week_number, matched=dg.matched, labels=[p.label for p in dg.places]
            )
            body = digest_body(matched=dg.matched, severe=dg.severe, imprecise_nearby=dg.imprecise_nearby)
            out.append(OutgoingDigest(d.id, w.iso_week, d.push_token, title, body))
            res.planned += 1
        return out

    # --- 2. deliver ---------------------------------------------------------------------------

    async def _set(
        self, conn: AsyncConnection, o: OutgoingDigest, status: str, ticket: str | None = None
    ) -> None:
        await conn.execute(
            text("""
                UPDATE digest_sends SET status = :s, ticket_id = COALESCE(:t, ticket_id), sent_at = :now
                WHERE device_id = :d AND iso_week = :w
            """),
            {"s": status, "t": ticket, "d": o.device_id, "w": o.iso_week, "now": await self._now(conn)},
        )

    async def deliver(self, conn: AsyncConnection, outgoing: list[OutgoingDigest], res: DigestResult) -> None:
        if self.dry_run:
            for o in outgoing:
                log.info("digest (dry run): device %s %s: %s | %s", o.device_id, o.iso_week, o.title, o.body)
                await self._set(conn, o, "dry_run")
                res.sent += 1
            return
        assert self.expo is not None
        try:
            tickets = await self.expo.send([o.message() for o in outgoing])
        except ExpoFailed as e:
            log.error("digest: Expo send failed for %d digests: %s", len(outgoing), e)
            for o in outgoing:
                await self._set(conn, o, "error:send_failed")
            res.failed += len(outgoing)
            return
        for o, t in zip(outgoing, tickets, strict=True):
            if t.get("status") == "ok" and t.get("id"):
                await self._set(conn, o, "sent", str(t["id"]))
                res.sent += 1
                # No push text: it holds the place's label (§8.8).
                log.info("digest: device %s %s", o.device_id, o.iso_week)
                continue
            code = error_code(t)
            await self._set(conn, o, f"error:{code}")
            res.failed += 1
            log.warning("digest: device %s %s rejected: %s", o.device_id, o.iso_week, code)
            if code == DEVICE_NOT_REGISTERED:
                await conn.execute(
                    text("UPDATE devices SET push_token = NULL WHERE push_token = :t"), {"t": o.token}
                )

    # --- 3. receipts --------------------------------------------------------------------------

    async def poll_receipts(self, conn: AsyncConnection, res: DigestResult) -> None:
        assert self.expo is not None
        rows = (
            await conn.execute(
                text("""
                    SELECT device_id, iso_week, ticket_id,
                           sent_at < CAST(:now AS timestamptz) - make_interval(secs => :give_up) AS expired
                    FROM digest_sends
                    WHERE status = 'sent'
                      AND sent_at < CAST(:now AS timestamptz) - make_interval(secs => :delay)
                    ORDER BY sent_at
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
            log.warning("digest: Expo receipts failed, retried next cycle: %s", e)
            return
        for r in rows:
            rec = receipts.get(r.ticket_id)
            if rec is None:
                status = "receipt_missing" if r.expired else None
            elif rec.get("status") == "ok":
                status = "ok"
                res.receipts_ok += 1
            else:
                code = error_code(rec)
                status = f"error:{code}"
                res.receipts_error += 1
                log.warning("digest: receipt for device %s %s: %s", r.device_id, r.iso_week, code)
                if code == DEVICE_NOT_REGISTERED:
                    await conn.execute(
                        text("UPDATE devices SET push_token = NULL WHERE id = :d"), {"d": r.device_id}
                    )
            if status:
                await conn.execute(
                    text("UPDATE digest_sends SET status = :s WHERE device_id = :d AND iso_week = :w"),
                    {"s": status, "d": r.device_id, "w": r.iso_week},
                )
