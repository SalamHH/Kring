"""The digest window (spec §6 F7, §8.7; M2 D9).

A digest covers the 7 days ending Sunday 18:00 in the device's tz: from the previous Sunday 18:00
(inclusive) to this Sunday 18:00 (exclusive), by the events' first message time. In the week clocks
change, that is 7 calendar days, not 168 hours. The week is the ISO week of the Sunday it ends,
written «2026-W46».

The digest is due from Sunday 18:00 and is sent up to `late` after it (6 hours), so a worker outage
at 18:00 is caught up, but never later: there is no Monday-morning digest.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

SEND_AT = time(18, 0)
SEND_LATE = timedelta(hours=6)


@dataclass(frozen=True)
class Window:
    start: datetime  # inclusive, aware, in the device's tz
    end: datetime  # exclusive: Sunday 18:00

    @property
    def iso_week(self) -> str:
        y, w, _ = self.end.date().isocalendar()
        return f"{y}-W{w:02d}"

    @property
    def week_number(self) -> int:
        return self.end.date().isocalendar()[1]


def _at_send_time(d: date, z: ZoneInfo) -> datetime:
    return datetime.combine(d, SEND_AT, tzinfo=z)


def latest_window(now: datetime, tz: str) -> Window:
    """The latest window that has ended at `now` (its end ≤ now).

    Comparisons are made in UTC: Python compares and subtracts two datetimes in the same zone by
    wall clock, which is off by an hour across a DST change."""
    z = ZoneInfo(tz)
    today = now.astimezone(z).date()
    sunday = today - timedelta(days=today.isoweekday() % 7)  # Sunday is isoweekday 7
    if _at_send_time(sunday, z).astimezone(UTC) > now.astimezone(UTC):
        sunday -= timedelta(days=7)
    return Window(start=_at_send_time(sunday - timedelta(days=7), z), end=_at_send_time(sunday, z))


def due_window(now: datetime, tz: str, late: timedelta = SEND_LATE) -> Window | None:
    """The window whose digest is due at `now`: it ended at most `late` ago. Else None."""
    w = latest_window(now, tz)
    return w if now.astimezone(UTC) - w.end.astimezone(UTC) <= late else None
