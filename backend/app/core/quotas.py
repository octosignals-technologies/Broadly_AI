from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Station, UsageOperationType, UsageRecord, UsageStatus


def current_month_start_utc() -> datetime:
    now = datetime.now(UTC)
    return datetime(now.year, now.month, 1, tzinfo=UTC)


async def get_monthly_usage_totals(
    db: AsyncSession, station_id
) -> tuple[int, int]:
    """Return (ai_requests_this_month, tts_seconds_this_month) for succeeded station usage."""
    month_start = current_month_start_utc()

    ai_res = await db.execute(
        select(func.count(UsageRecord.id)).where(
            UsageRecord.station_id == station_id,
            UsageRecord.status == UsageStatus.SUCCEEDED,
            UsageRecord.created_at >= month_start,
            UsageRecord.operation_type.in_(
                [UsageOperationType.SCRIPT_GENERATE, UsageOperationType.SCRIPT_TRANSFORM]
            ),
        )
    )
    ai_count = int(ai_res.scalar() or 0)

    tts_res = await db.execute(
        select(func.coalesce(func.sum(UsageRecord.output_units), 0)).where(
            UsageRecord.station_id == station_id,
            UsageRecord.status == UsageStatus.SUCCEEDED,
            UsageRecord.created_at >= month_start,
            UsageRecord.operation_type == UsageOperationType.TTS_GENERATE,
        )
    )
    tts_seconds = int(tts_res.scalar() or 0)
    return ai_count, tts_seconds


async def enforce_ai_quota(db: AsyncSession, station: Station) -> None:
    """Raise HTTP 429 if station quota enforcement is enabled and monthly AI limit is reached."""
    if not station.enforce_quotas:
        return
    ai_count, _ = await get_monthly_usage_totals(db, station.id)
    if ai_count >= station.monthly_ai_requests_limit:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(
                f"Monthly AI script quota reached ({ai_count}/{station.monthly_ai_requests_limit}). "
                "Ask your Platform Admin to raise the station limit."
            ),
        )


async def enforce_tts_quota(db: AsyncSession, station: Station) -> None:
    """Raise HTTP 429 if station quota enforcement is enabled and monthly TTS seconds limit is reached."""
    if not station.enforce_quotas:
        return
    _, tts_seconds = await get_monthly_usage_totals(db, station.id)
    if tts_seconds >= station.monthly_tts_seconds_limit:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(
                f"Monthly TTS audio quota reached ({tts_seconds}s/{station.monthly_tts_seconds_limit}s). "
                "Ask your Platform Admin to raise the station limit."
            ),
        )
