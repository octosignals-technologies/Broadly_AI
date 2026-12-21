import csv
import io
from collections import defaultdict
from datetime import UTC, datetime, timedelta
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.deps import (
    StationContext,
    get_station_context,
    require_platform_admin,
    require_station_role,
)
from app.core.quotas import current_month_start_utc, get_monthly_usage_totals
from app.models import (
    AudioAsset,
    AuditEvent,
    Script,
    ScriptStatus,
    Station,
    StationRole,
    SupportedLanguage,
    UsageOperationType,
    UsageRecord,
    UsageStatus,
    User,
)
from app.schemas.reporting import (
    AuditEventOut,
    DailyUsagePointOut,
    LanguageBreakdownOut,
    PlatformAnalyticsOut,
    PlatformStationSummaryOut,
    ProviderUsageBreakdownOut,
    QuotaStatusOut,
    StationAnalyticsOut,
    StationQuotaUpdate,
)

router = APIRouter(tags=["reporting-analytics"])


def _safe_filename_slug(name: str) -> str:
    cleaned = "".join(ch if ch.isalnum() or ch in "-_" else "_" for ch in name.lower())
    return cleaned.strip("_") or "station"


async def _fetch_audit_events(
    db: AsyncSession,
    *,
    station_id: UUID | None,
    action: str | None,
    limit: int,
) -> list[AuditEventOut]:
    stmt = (
        select(AuditEvent, User.full_name, User.email, Station.name)
        .outerjoin(User, AuditEvent.actor_user_id == User.id)
        .outerjoin(Station, AuditEvent.station_id == Station.id)
    )
    if station_id is not None:
        stmt = stmt.where(AuditEvent.station_id == station_id)
    if action and action.strip():
        stmt = stmt.where(AuditEvent.action.ilike(f"%{action.strip()}%"))
    stmt = stmt.order_by(AuditEvent.created_at.desc()).limit(limit)

    rows = (await db.execute(stmt)).all()
    return [
        AuditEventOut(
            id=ev.id,
            station_id=ev.station_id,
            station_name=station_name,
            actor_user_id=ev.actor_user_id,
            actor_name=actor_name,
            actor_email=actor_email,
            action=ev.action,
            resource_type=ev.resource_type,
            resource_id=ev.resource_id,
            details=ev.details or {},
            created_at=ev.created_at,
        )
        for ev, actor_name, actor_email, station_name in rows
    ]


@router.get("/stations/{station_id}/analytics", response_model=StationAnalyticsOut)
async def get_station_analytics(
    days: int = Query(default=30, ge=1, le=365),
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> StationAnalyticsOut:
    """Return station-scoped production, storage, quota, and AI/TTS analytics."""
    station = ctx.station
    since = datetime.now(UTC) - timedelta(days=days)

    scripts_res = await db.execute(
        select(Script.language, Script.status, func.count(Script.id))
        .where(Script.station_id == station.id, Script.is_archived.is_(False))
        .group_by(Script.language, Script.status)
    )
    total_scripts = 0
    approved_scripts = 0
    scripts_by_lang: dict[SupportedLanguage, int] = defaultdict(int)
    for lang, s_status, cnt in scripts_res.all():
        c = int(cnt)
        total_scripts += c
        scripts_by_lang[lang] += c
        if s_status in {ScriptStatus.APPROVED, ScriptStatus.AUDIO_GENERATED}:
            approved_scripts += c

    audio_res = await db.execute(
        select(
            AudioAsset.language,
            func.count(AudioAsset.id),
            func.coalesce(func.sum(AudioAsset.duration_seconds), 0.0),
            func.coalesce(func.sum(AudioAsset.file_size_bytes), 0),
        )
        .where(AudioAsset.station_id == station.id, AudioAsset.is_archived.is_(False))
        .group_by(AudioAsset.language)
    )
    total_audio_assets = 0
    total_audio_duration = 0.0
    total_storage_bytes = 0
    audio_count_by_lang: dict[SupportedLanguage, int] = defaultdict(int)
    audio_dur_by_lang: dict[SupportedLanguage, float] = defaultdict(float)
    for lang, cnt, dur, size_b in audio_res.all():
        total_audio_assets += int(cnt)
        total_audio_duration += float(dur or 0.0)
        total_storage_bytes += int(size_b or 0)
        audio_count_by_lang[lang] += int(cnt)
        audio_dur_by_lang[lang] += float(dur or 0.0)

    usage_rows = (
        await db.execute(
            select(UsageRecord).where(
                UsageRecord.station_id == station.id,
                UsageRecord.created_at >= since,
            )
        )
    ).scalars().all()

    ai_requests_in_window = 0
    tts_succeeded = 0
    tts_failed = 0
    ai_by_lang: dict[SupportedLanguage, int] = defaultdict(int)
    provider_map: dict[tuple[str, str], dict] = {}
    daily_map: dict[str, dict[str, int]] = defaultdict(
        lambda: {"ai_requests": 0, "tts_jobs": 0, "tts_seconds": 0}
    )

    for rec in usage_rows:
        day_key = rec.created_at.astimezone(UTC).strftime("%Y-%m-%d")
        is_ai = rec.operation_type in {
            UsageOperationType.SCRIPT_GENERATE,
            UsageOperationType.SCRIPT_TRANSFORM,
        }
        if is_ai:
            ai_requests_in_window += 1
            ai_by_lang[rec.language] += 1
            daily_map[day_key]["ai_requests"] += 1
        elif rec.operation_type == UsageOperationType.TTS_GENERATE:
            if rec.status == UsageStatus.SUCCEEDED:
                tts_succeeded += 1
                daily_map[day_key]["tts_jobs"] += 1
                daily_map[day_key]["tts_seconds"] += int(rec.output_units or 0)
            else:
                tts_failed += 1

        pkey = (rec.provider, rec.operation_type.value)
        entry = provider_map.setdefault(
            pkey,
            {
                "provider": rec.provider,
                "operation_type": rec.operation_type.value,
                "calls": 0,
                "failed_calls": 0,
                "total_input_units": 0,
                "total_output_units": 0,
            },
        )
        entry["calls"] += 1
        if rec.status == UsageStatus.FAILED:
            entry["failed_calls"] += 1
        entry["total_input_units"] += int(rec.input_units or 0)
        entry["total_output_units"] += int(rec.output_units or 0)

    ai_month, tts_month = await get_monthly_usage_totals(db, station.id)

    by_language = [
        LanguageBreakdownOut(
            language=lang,
            scripts_count=scripts_by_lang[lang],
            audio_assets_count=audio_count_by_lang[lang],
            audio_duration_seconds=round(audio_dur_by_lang[lang], 2),
            ai_requests=ai_by_lang[lang],
        )
        for lang in (SupportedLanguage.MALAYALAM, SupportedLanguage.ENGLISH)
    ]

    daily_trend = [
        DailyUsagePointOut(
            day=day,
            ai_requests=vals["ai_requests"],
            tts_jobs=vals["tts_jobs"],
            tts_seconds=vals["tts_seconds"],
        )
        for day, vals in sorted(daily_map.items())
    ]

    return StationAnalyticsOut(
        station_id=station.id,
        station_name=station.name,
        window_days=days,
        total_scripts=total_scripts,
        approved_scripts=approved_scripts,
        total_audio_assets=total_audio_assets,
        total_audio_duration_seconds=round(total_audio_duration, 2),
        total_storage_bytes=total_storage_bytes,
        ai_requests_in_window=ai_requests_in_window,
        tts_jobs_succeeded_in_window=tts_succeeded,
        tts_jobs_failed_in_window=tts_failed,
        quota=QuotaStatusOut(
            enforce_quotas=station.enforce_quotas,
            ai_requests_used_month=ai_month,
            monthly_ai_requests_limit=station.monthly_ai_requests_limit,
            tts_seconds_used_month=tts_month,
            monthly_tts_seconds_limit=station.monthly_tts_seconds_limit,
        ),
        by_language=by_language,
        by_provider=[ProviderUsageBreakdownOut(**v) for v in provider_map.values()],
        daily_trend=daily_trend,
    )


@router.get("/stations/{station_id}/usage/export")
async def export_station_usage_csv(
    days: int = Query(default=30, ge=1, le=365),
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> StreamingResponse:
    """Download station AI & TTS usage report as UTF-8 CSV."""
    since = datetime.now(UTC) - timedelta(days=days)
    rows = (
        await db.execute(
            select(UsageRecord, User.email, User.full_name)
            .outerjoin(User, UsageRecord.user_id == User.id)
            .where(UsageRecord.station_id == ctx.station.id, UsageRecord.created_at >= since)
            .order_by(UsageRecord.created_at.desc())
        )
    ).all()

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "timestamp_utc",
            "station_slug",
            "user_name",
            "user_email",
            "operation_type",
            "provider",
            "model",
            "language",
            "input_units",
            "output_units",
            "status",
            "error_message",
        ]
    )
    for rec, user_email, user_name in rows:
        writer.writerow(
            [
                rec.created_at.astimezone(UTC).isoformat(),
                ctx.station.slug,
                user_name or "",
                user_email or "",
                rec.operation_type.value,
                rec.provider,
                rec.model,
                rec.language.value,
                rec.input_units,
                rec.output_units,
                rec.status.value,
                rec.error_message or "",
            ]
        )

    filename = f"{_safe_filename_slug(ctx.station.slug)}_usage_{days}d.csv"
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/stations/{station_id}/audit-events", response_model=list[AuditEventOut])
async def list_station_audit_events(
    action: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    ctx: StationContext = Depends(require_station_role(StationRole.STATION_ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> list[AuditEventOut]:
    """Station Admin: inspect audit log events strictly scoped to the active station."""
    return await _fetch_audit_events(
        db, station_id=ctx.station.id, action=action, limit=limit
    )


@router.get("/admin/analytics", response_model=PlatformAnalyticsOut)
async def get_platform_analytics(
    days: int = Query(default=30, ge=1, le=365),
    _admin: User = Depends(require_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> PlatformAnalyticsOut:
    """Superadmin: aggregate usage, storage, and quota compliance across all stations."""
    since = datetime.now(UTC) - timedelta(days=days)
    month_start = current_month_start_utc()

    stations = (await db.execute(select(Station).order_by(Station.name.asc()))).scalars().all()
    active_users = int(
        (await db.execute(select(func.count(User.id)).where(User.is_active.is_(True)))).scalar()
        or 0
    )

    script_counts = {
        sid: int(cnt)
        for sid, cnt in (
            await db.execute(
                select(Script.station_id, func.count(Script.id))
                .where(Script.is_archived.is_(False))
                .group_by(Script.station_id)
            )
        ).all()
    }

    audio_stats = {
        sid: (int(cnt), float(dur or 0.0), int(size_b or 0))
        for sid, cnt, dur, size_b in (
            await db.execute(
                select(
                    AudioAsset.station_id,
                    func.count(AudioAsset.id),
                    func.coalesce(func.sum(AudioAsset.duration_seconds), 0.0),
                    func.coalesce(func.sum(AudioAsset.file_size_bytes), 0),
                )
                .where(AudioAsset.is_archived.is_(False))
                .group_by(AudioAsset.station_id)
            )
        ).all()
    }

    month_ai = {
        sid: int(cnt)
        for sid, cnt in (
            await db.execute(
                select(UsageRecord.station_id, func.count(UsageRecord.id))
                .where(
                    UsageRecord.status == UsageStatus.SUCCEEDED,
                    UsageRecord.created_at >= month_start,
                    UsageRecord.operation_type.in_(
                        [UsageOperationType.SCRIPT_GENERATE, UsageOperationType.SCRIPT_TRANSFORM]
                    ),
                )
                .group_by(UsageRecord.station_id)
            )
        ).all()
    }

    month_tts_sec = {
        sid: int(secs or 0)
        for sid, secs in (
            await db.execute(
                select(UsageRecord.station_id, func.coalesce(func.sum(UsageRecord.output_units), 0))
                .where(
                    UsageRecord.status == UsageStatus.SUCCEEDED,
                    UsageRecord.created_at >= month_start,
                    UsageRecord.operation_type == UsageOperationType.TTS_GENERATE,
                )
                .group_by(UsageRecord.station_id)
            )
        ).all()
    }

    ai_in_window = int(
        (
            await db.execute(
                select(func.count(UsageRecord.id)).where(
                    UsageRecord.created_at >= since,
                    UsageRecord.operation_type.in_(
                        [UsageOperationType.SCRIPT_GENERATE, UsageOperationType.SCRIPT_TRANSFORM]
                    ),
                )
            )
        ).scalar()
        or 0
    )
    tts_in_window = int(
        (
            await db.execute(
                select(func.count(UsageRecord.id)).where(
                    UsageRecord.created_at >= since,
                    UsageRecord.operation_type == UsageOperationType.TTS_GENERATE,
                )
            )
        ).scalar()
        or 0
    )

    station_rows: list[PlatformStationSummaryOut] = []
    total_scripts = 0
    total_audio_assets = 0
    total_duration = 0.0
    total_storage = 0

    for st in stations:
        sc = script_counts.get(st.id, 0)
        ac, adur, asize = audio_stats.get(st.id, (0, 0.0, 0))
        total_scripts += sc
        total_audio_assets += ac
        total_duration += adur
        total_storage += asize
        station_rows.append(
            PlatformStationSummaryOut(
                station_id=st.id,
                station_name=st.name,
                slug=st.slug,
                default_language=st.default_language,
                is_active=st.is_active,
                scripts_count=sc,
                audio_assets_count=ac,
                total_storage_bytes=asize,
                ai_requests_month=month_ai.get(st.id, 0),
                monthly_ai_requests_limit=st.monthly_ai_requests_limit,
                tts_seconds_month=month_tts_sec.get(st.id, 0),
                monthly_tts_seconds_limit=st.monthly_tts_seconds_limit,
                enforce_quotas=st.enforce_quotas,
            )
        )

    return PlatformAnalyticsOut(
        window_days=days,
        total_stations=len(stations),
        active_users=active_users,
        total_scripts=total_scripts,
        total_audio_assets=total_audio_assets,
        total_audio_duration_seconds=round(total_duration, 2),
        total_storage_bytes=total_storage,
        ai_requests_in_window=ai_in_window,
        tts_jobs_in_window=tts_in_window,
        stations=station_rows,
    )


@router.get("/admin/audit-events", response_model=list[AuditEventOut])
async def list_platform_audit_events(
    station_id: UUID | None = Query(default=None),
    action: str | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=300),
    _admin: User = Depends(require_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> list[AuditEventOut]:
    """Superadmin: inspect audit trail across the platform or filtered by station."""
    return await _fetch_audit_events(db, station_id=station_id, action=action, limit=limit)


@router.patch("/admin/stations/{station_id}/quotas", response_model=PlatformStationSummaryOut)
async def update_station_quotas_as_admin(
    station_id: UUID,
    payload: StationQuotaUpdate,
    admin: User = Depends(require_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> PlatformStationSummaryOut:
    """Superadmin: update monthly AI/TTS quotas and active state for any station."""
    res = await db.execute(select(Station).where(Station.id == station_id))
    station = res.scalar_one_or_none()
    if not station:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Station not found")

    updates = payload.model_dump(exclude_unset=True)
    for field, value in updates.items():
        setattr(station, field, value)

    db.add(
        AuditEvent(
            station_id=station.id,
            actor_user_id=admin.id,
            action="admin.station_quotas_updated",
            resource_type="station",
            resource_id=str(station.id),
            details=updates,
        )
    )
    await db.commit()
    await db.refresh(station)

    ai_month, tts_month = await get_monthly_usage_totals(db, station.id)
    sc = int(
        (
            await db.execute(
                select(func.count(Script.id)).where(
                    Script.station_id == station.id, Script.is_archived.is_(False)
                )
            )
        ).scalar()
        or 0
    )
    ac, adur, asize = (
        await db.execute(
            select(
                func.count(AudioAsset.id),
                func.coalesce(func.sum(AudioAsset.duration_seconds), 0.0),
                func.coalesce(func.sum(AudioAsset.file_size_bytes), 0),
            ).where(AudioAsset.station_id == station.id, AudioAsset.is_archived.is_(False))
        )
    ).one()
    _ = adur
    return PlatformStationSummaryOut(
        station_id=station.id,
        station_name=station.name,
        slug=station.slug,
        default_language=station.default_language,
        is_active=station.is_active,
        scripts_count=sc,
        audio_assets_count=int(ac or 0),
        total_storage_bytes=int(asize or 0),
        ai_requests_month=ai_month,
        monthly_ai_requests_limit=station.monthly_ai_requests_limit,
        tts_seconds_month=tts_month,
        monthly_tts_seconds_limit=station.monthly_tts_seconds_limit,
        enforce_quotas=station.enforce_quotas,
    )
