"""`GET /v1/digest` (spec §6 F7; M2 D3, D10): the latest digest window that has ended for the
device, in its tz, computed again on every read (the numbers are never stored).

A new device sees last week's numbers for its places, whether or not a digest was sent. Places
outside the ingested area are left out, so `places` is empty for a device with no covered place
(the app then hides the digest card).
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import text

from app.api.deps import CurrentDevice, Session
from app.digest.counts import device_digest
from app.digest.window import latest_window

router = APIRouter(prefix="/v1", tags=["digest"])


def get_now() -> datetime:
    """The current time; tests override it."""
    return datetime.now(UTC)


Now = Annotated[datetime, Depends(get_now)]


class DigestPlace(BaseModel):
    place_id: uuid.UUID
    label: str
    radius_m: int
    matched: int
    severe: int
    imprecise_nearby: int


class DigestTotals(BaseModel):
    matched: int  # distinct incidents: one matched at two places counts once
    severe: int
    imprecise_nearby: int


class Digest(BaseModel):
    model_config = ConfigDict(populate_by_name=True, serialize_by_alias=True)

    week: str  # ISO week of the Sunday the window ends, «2026-W46»
    from_: datetime = Field(alias="from")  # inclusive, in the device's tz
    to: datetime  # exclusive: Sunday 18:00
    places: list[DigestPlace]
    totals: DigestTotals
    hidden_traffic: int  # Trafikk incidents that would have matched a place that doesn't follow it


@router.get("/digest", response_model=Digest, response_model_by_alias=True)
async def get_digest(request: Request, device: CurrentDevice, session: Session, now: Now) -> Digest:
    conn = await session.connection()
    tz = (await conn.execute(text("SELECT tz FROM devices WHERE id = :d"), {"d": device.id})).scalar_one()
    w = latest_window(now, tz)
    dg = await device_digest(conn, device.id, w, request.app.state.settings.allowed_fylker)
    return Digest(
        week=w.iso_week,
        from_=w.start,
        to=w.end,
        places=[
            DigestPlace(
                place_id=p.place_id,
                label=p.label,
                radius_m=p.radius_m,
                matched=p.matched,
                severe=p.severe,
                imprecise_nearby=p.imprecise_nearby,
            )
            for p in dg.places
        ],
        totals=DigestTotals(matched=dg.matched, severe=dg.severe, imprecise_nearby=dg.imprecise_nearby),
        hidden_traffic=dg.hidden_traffic,
    )
