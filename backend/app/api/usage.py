"""`POST /v1/usage` (spec §8.6, §8.8, §13; M2 D6): anonymous daily usage counters.

`{name}` adds 1 to today's counter (the day in Europe/Oslo). The names are a fixed list; another
name gets 422. The call needs a device and counts towards its rate limit, so the counters can't be
flooded anonymously, but the device is not recorded: `usage_daily` has no device column.
"""

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Response
from pydantic import BaseModel, ConfigDict
from sqlalchemy import text

from app.api.deps import CurrentDevice, Session

router = APIRouter(prefix="/v1", tags=["usage"])

UsageName = Literal["digest_push_open", "digest_view", "incident_open"]


class UsageIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: UsageName


@router.post("/usage", status_code=204)
async def add_usage(body: UsageIn, device: CurrentDevice, session: Session) -> Response:
    del device  # required for the rate limit, never stored
    await session.execute(
        text("""
            INSERT INTO usage_daily (day, name, count)
            VALUES ((now() AT TIME ZONE 'Europe/Oslo')::date, :name, 1)
            ON CONFLICT (day, name) DO UPDATE SET count = usage_daily.count + 1
        """),
        {"name": body.name},
    )
    return Response(status_code=204)
