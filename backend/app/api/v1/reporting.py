import csv
import io
from collections import defaultdict
from datetime import UTC, date, datetime, time, timedelta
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
    GenerationJob,
    GenerationJobStatus,
    RevisionSourceType,
    Script,
    ScriptRevision,
    ScriptStatus,
    Station,
    StationRole,
    SupportedLanguage,
    UsageOperationType,
    UsageRecord,
    UsageStatus,
    User,
    VoicePreset,
)
from app.schemas.reporting import (
    AuditEventOut,
    ContentTypeBreakdownOut,
    ContributorBreakdownOut,
    DailyUsagePointOut,
    DeliveryModeBreakdownOut,
    FormatBreakdownOut,
    LanguageBreakdownOut,
    PlatformAnalyticsOut,
    PlatformStationSummaryOut,
    ProviderUsageBreakdownOut,
    QuotaStatusOut,
    StationAnalyticsOut,
    StationQuotaUpdate,
    VoiceUsageBreakdownOut,
)

router = APIRouter(tags=["reporting-analytics"])


def _safe_filename_slug(name: str) -> str:
    cleaned = "".join(ch if ch.isalnum() or ch in "-_" else "_" for ch in name.lower())
    return cleaned.strip("_") or "station"


def _resolve_date_window(
    days: int,
    start_date: date | None,
    end_date: date | None,
) -> tuple[datetime, datetime | None, int]:
    """Resolve UTC window bounds from explicit start/end dates or rolling days."""
    if start_date is not None and end_date is not None:
        if end_date < start_date:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="end_date must be on or after start_date",
            )
        since = datetime.combine(start_date, time.min, tzinfo=UTC)
        until = datetime.combine(end_date + timedelta(days=1), time.min, tzinfo=UTC)
        return since, until, (end_date - start_date).days + 1
    if start_date is not None:
        since = datetime.combine(start_date, time.min, tzinfo=UTC)
        window_days = max(1, (datetime.now(UTC).date() - start_date).days + 1)
        return since, None, window_days
    return datetime.now(UTC) - timedelta(days=days), None, days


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
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> StationAnalyticsOut:
    """Return station-scoped production, storage, quota, and AI/TTS analytics."""
    station = ctx.station
    since, until, window_days = _resolve_date_window(days, start_date, end_date)

    scripts_res = await db.execute(
        select(
            Script.language,
            Script.status,
            Script.content_type,
            ScriptRevision.source_type,
            func.count(Script.id),
        )
        .outerjoin(ScriptRevision, Script.current_revision_id == ScriptRevision.id)
        .where(Script.station_id == station.id, Script.is_archived.is_(False))
        .group_by(Script.language, Script.status, Script.content_type, ScriptRevision.source_type)
    )
    total_scripts = 0
    approved_scripts = 0
    ai_assisted_scripts = 0
    manual_scripts = 0
    scripts_by_lang: dict[SupportedLanguage, int] = defaultdict(int)
    content_type_map: dict[str, dict[str, int]] = defaultdict(lambda: {"scripts": 0, "approved": 0})
    for lang, s_status, c_type, src_type, cnt in scripts_res.all():
        c = int(cnt)
        total_scripts += c
        scripts_by_lang[lang] += c
        is_approved = s_status in {ScriptStatus.APPROVED, ScriptStatus.AUDIO_GENERATED}
        if is_approved:
            approved_scripts += c
        if src_type == RevisionSourceType.AI_DRAFT:
            ai_assisted_scripts += c
        else:
            manual_scripts += c
        ctype_key = c_type.value if hasattr(c_type, "value") else str(c_type)
        content_type_map[ctype_key]["scripts"] += c
        if is_approved:
            content_type_map[ctype_key]["approved"] += c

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

    # Windowed format, delivery mode & voice breakdown
    window_audio_conds = [
        AudioAsset.station_id == station.id,
        AudioAsset.is_archived.is_(False),
        AudioAsset.created_at >= since,
    ]
    if until is not None:
        window_audio_conds.append(AudioAsset.created_at < until)

    window_audio_rows = (
        await db.execute(
            select(AudioAsset, VoicePreset.voice_code, VoicePreset.display_name)
            .outerjoin(VoicePreset, AudioAsset.voice_preset_id == VoicePreset.id)
            .where(*window_audio_conds)
        )
    ).all()

    format_map: dict[str, dict] = defaultdict(lambda: {"count": 0, "dur": 0.0, "bytes": 0})
    delivery_map: dict[str, dict] = defaultdict(lambda: {"count": 0, "dur": 0.0})
    voice_map: dict[str, dict] = {}
    contributor_map: dict[UUID | None, dict] = defaultdict(
        lambda: {"name": "Unknown", "scripts": 0, "ai": 0, "audio": 0, "dur": 0.0}
    )

    for asset, v_code, v_display_name in window_audio_rows:
        fmt_key = (asset.file_format or "mp3").lower()
        format_map[fmt_key]["count"] += 1
        format_map[fmt_key]["dur"] += float(asset.duration_seconds or 0.0)
        format_map[fmt_key]["bytes"] += int(asset.file_size_bytes or 0)

        dmode_key = (
            asset.delivery_mode.value
            if hasattr(asset.delivery_mode, "value")
            else str(asset.delivery_mode)
        )
        delivery_map[dmode_key]["count"] += 1
        delivery_map[dmode_key]["dur"] += float(asset.duration_seconds or 0.0)

        v_key = str(asset.voice_preset_id or f"{asset.provider_key}:{asset.voice_name}")
        ventry = voice_map.setdefault(
            v_key,
            {
                "voice_preset_id": asset.voice_preset_id,
                "voice_code": v_code or asset.voice_name,
                "voice_name": v_display_name or asset.voice_name,
                "provider_key": asset.provider_key,
                "language": asset.language,
                "jobs_succeeded": 0,
                "jobs_failed": 0,
                "audio_assets_count": 0,
                "total_duration_seconds": 0.0,
                "total_storage_bytes": 0,
                "_latencies": [],
            },
        )
        ventry["audio_assets_count"] += 1
        ventry["total_duration_seconds"] += float(asset.duration_seconds or 0.0)
        ventry["total_storage_bytes"] += int(asset.file_size_bytes or 0)

        if asset.created_by_id:
            contributor_map[asset.created_by_id]["audio"] += 1
            contributor_map[asset.created_by_id]["dur"] += float(asset.duration_seconds or 0.0)

    job_conds = [
        GenerationJob.station_id == station.id,
        GenerationJob.created_at >= since,
    ]
    if until is not None:
        job_conds.append(GenerationJob.created_at < until)

    job_rows = (
        await db.execute(
            select(GenerationJob, VoicePreset)
            .join(VoicePreset, GenerationJob.voice_preset_id == VoicePreset.id)
            .where(*job_conds)
        )
    ).all()

    all_latencies: list[float] = []
    for job, vp in job_rows:
        v_key = str(vp.id)
        ventry = voice_map.setdefault(
            v_key,
            {
                "voice_preset_id": vp.id,
                "voice_code": vp.voice_code,
                "voice_name": vp.display_name,
                "provider_key": vp.provider_key,
                "language": vp.language,
                "jobs_succeeded": 0,
                "jobs_failed": 0,
                "audio_assets_count": 0,
                "total_duration_seconds": 0.0,
                "total_storage_bytes": 0,
                "_latencies": [],
            },
        )
        if job.status == GenerationJobStatus.SUCCEEDED:
            ventry["jobs_succeeded"] += 1
            if job.completed_at and job.created_at:
                lat = max(0.0, (job.completed_at - job.created_at).total_seconds())
                ventry["_latencies"].append(lat)
                all_latencies.append(lat)
        elif job.status == GenerationJobStatus.FAILED:
            ventry["jobs_failed"] += 1

    script_window_conds = [
        Script.station_id == station.id,
        Script.is_archived.is_(False),
        Script.created_at >= since,
    ]
    if until is not None:
        script_window_conds.append(Script.created_at < until)
    for uid, cnt in (
        await db.execute(
            select(Script.created_by_id, func.count(Script.id))
            .where(*script_window_conds)
            .group_by(Script.created_by_id)
        )
    ).all():
        if uid:
            contributor_map[uid]["scripts"] += int(cnt)

    usage_conditions = [
        UsageRecord.station_id == station.id,
        UsageRecord.created_at >= since,
    ]
    if until is not None:
        usage_conditions.append(UsageRecord.created_at < until)

    usage_rows = (
        await db.execute(select(UsageRecord).where(*usage_conditions))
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
            if rec.user_id:
                contributor_map[rec.user_id]["ai"] += 1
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
        for lang in (SupportedLanguage.MALAYALAM, SupportedLanguage.TAMIL, SupportedLanguage.ENGLISH)
    ]

    # Fill continuous calendar days when window <= 60 days so trend graphs never collapse to a single bar
    if window_days <= 60:
        end_day = (
            (until - timedelta(days=1)).date()
            if until is not None
            else datetime.now(UTC).date()
        )
        start_day = since.astimezone(UTC).date()
        cur_day = start_day
        daily_trend: list[DailyUsagePointOut] = []
        while cur_day <= end_day:
            dk = cur_day.strftime("%Y-%m-%d")
            vals = daily_map.get(dk, {"ai_requests": 0, "tts_jobs": 0, "tts_seconds": 0})
            daily_trend.append(
                DailyUsagePointOut(
                    day=dk,
                    ai_requests=vals["ai_requests"],
                    tts_jobs=vals["tts_jobs"],
                    tts_seconds=vals["tts_seconds"],
                )
            )
            cur_day += timedelta(days=1)
    else:
        daily_trend = [
            DailyUsagePointOut(
                day=day,
                ai_requests=vals["ai_requests"],
                tts_jobs=vals["tts_jobs"],
                tts_seconds=vals["tts_seconds"],
            )
            for day, vals in sorted(daily_map.items())
        ]

    # Resolve contributor names
    contributor_ids = [uid for uid in contributor_map if uid is not None]
    user_names: dict[UUID, str] = {}
    if contributor_ids:
        for uid, fname in (
            await db.execute(select(User.id, User.full_name).where(User.id.in_(contributor_ids)))
        ).all():
            user_names[uid] = fname

    by_voice = [
        VoiceUsageBreakdownOut(
            voice_preset_id=v["voice_preset_id"],
            voice_code=v["voice_code"],
            voice_name=v["voice_name"],
            provider_key=v["provider_key"],
            language=v["language"],
            jobs_succeeded=v["jobs_succeeded"],
            jobs_failed=v["jobs_failed"],
            audio_assets_count=v["audio_assets_count"],
            total_duration_seconds=round(v["total_duration_seconds"], 2),
            total_storage_bytes=v["total_storage_bytes"],
            avg_generation_seconds=(
                round(sum(v["_latencies"]) / len(v["_latencies"]), 2)
                if v["_latencies"]
                else None
            ),
        )
        for v in sorted(
            voice_map.values(),
            key=lambda x: (x["audio_assets_count"], x["jobs_succeeded"], x["jobs_failed"]),
            reverse=True,
        )
    ]

    by_content_type = [
        ContentTypeBreakdownOut(
            content_type=ctype,
            scripts_count=vals["scripts"],
            approved_count=vals["approved"],
        )
        for ctype, vals in sorted(
            content_type_map.items(), key=lambda kv: kv[1]["scripts"], reverse=True
        )
    ]

    by_format = [
        FormatBreakdownOut(
            file_format=fmt,
            assets_count=vals["count"],
            total_duration_seconds=round(vals["dur"], 2),
            total_storage_bytes=vals["bytes"],
        )
        for fmt, vals in sorted(format_map.items(), key=lambda kv: kv[1]["count"], reverse=True)
    ]

    by_delivery_mode = [
        DeliveryModeBreakdownOut(
            delivery_mode=dmode,
            assets_count=vals["count"],
            total_duration_seconds=round(vals["dur"], 2),
        )
        for dmode, vals in sorted(
            delivery_map.items(), key=lambda kv: kv[1]["count"], reverse=True
        )
    ]

    top_contributors = [
        ContributorBreakdownOut(
            user_id=uid,
            user_name=user_names.get(uid, "Studio Member") if uid else "System",
            scripts_created=vals["scripts"],
            ai_requests=vals["ai"],
            audio_generated=vals["audio"],
            audio_duration_seconds=round(vals["dur"], 2),
        )
        for uid, vals in sorted(
            contributor_map.items(),
            key=lambda kv: (kv[1]["scripts"] + kv[1]["audio"], kv[1]["ai"]),
            reverse=True,
        )
    ][:10]

    total_tts_attempts = tts_succeeded + tts_failed
    tts_success_rate = (
        round((tts_succeeded / total_tts_attempts) * 100.0, 1)
        if total_tts_attempts > 0
        else 100.0
    )
    avg_tts_latency = (
        round(sum(all_latencies) / len(all_latencies), 2) if all_latencies else None
    )

    return StationAnalyticsOut(
        station_id=station.id,
        station_name=station.name,
        window_days=window_days,
        total_scripts=total_scripts,
        approved_scripts=approved_scripts,
        ai_assisted_scripts=ai_assisted_scripts,
        manual_scripts=manual_scripts,
        total_audio_assets=total_audio_assets,
        total_audio_duration_seconds=round(total_audio_duration, 2),
        total_storage_bytes=total_storage_bytes,
        ai_requests_in_window=ai_requests_in_window,
        tts_jobs_succeeded_in_window=tts_succeeded,
        tts_jobs_failed_in_window=tts_failed,
        tts_success_rate=tts_success_rate,
        avg_tts_latency_seconds=avg_tts_latency,
        quota=QuotaStatusOut(
            enforce_quotas=station.enforce_quotas,
            ai_requests_used_month=ai_month,
            monthly_ai_requests_limit=station.monthly_ai_requests_limit,
            tts_seconds_used_month=tts_month,
            monthly_tts_seconds_limit=station.monthly_tts_seconds_limit,
        ),
        by_language=by_language,
        by_provider=[ProviderUsageBreakdownOut(**v) for v in provider_map.values()],
        by_voice=by_voice,
        by_content_type=by_content_type,
        by_format=by_format,
        by_delivery_mode=by_delivery_mode,
        top_contributors=top_contributors,
        daily_trend=daily_trend,
    )


@router.get("/stations/{station_id}/usage/export")
async def export_station_usage_csv(
    days: int = Query(default=30, ge=1, le=365),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> StreamingResponse:
    """Download station AI & TTS usage report as UTF-8 CSV."""
    since, until, window_days = _resolve_date_window(days, start_date, end_date)
    export_conditions = [
        UsageRecord.station_id == ctx.station.id,
        UsageRecord.created_at >= since,
    ]
    if until is not None:
        export_conditions.append(UsageRecord.created_at < until)
    rows = (
        await db.execute(
            select(UsageRecord, User.email, User.full_name)
            .outerjoin(User, UsageRecord.user_id == User.id)
            .where(*export_conditions)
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

    filename = f"{_safe_filename_slug(ctx.station.slug)}_usage_{window_days}d.csv"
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
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    _admin: User = Depends(require_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> PlatformAnalyticsOut:
    """Superadmin: aggregate usage, storage, and quota compliance across all stations."""
    since, until, window_days = _resolve_date_window(days, start_date, end_date)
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

    window_bounds = [UsageRecord.created_at >= since]
    if until is not None:
        window_bounds.append(UsageRecord.created_at < until)

    ai_in_window = int(
        (
            await db.execute(
                select(func.count(UsageRecord.id)).where(
                    *window_bounds,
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
                    *window_bounds,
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
        window_days=window_days,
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
