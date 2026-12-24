import re
from contextlib import suppress
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from fastapi.responses import FileResponse
from sqlalchemy import delete, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import get_settings
from app.core.crypto import decrypt_secret
from app.core.database import get_db
from app.core.deps import StationContext, get_station_context
from app.core.quotas import enforce_tts_quota
from app.core.storage import LocalDiskStorage
from app.models import (
    AIProviderConfig,
    AudioAsset,
    AuditEvent,
    GenerationJob,
    GenerationJobStatus,
    ProviderCategory,
    Script,
    ScriptStatus,
    SupportedLanguage,
    VoicePreset,
)
from app.schemas.audio import (
    AudioAssetOut,
    GenerationJobOut,
    VoiceGenerateRequest,
    VoicePresetOut,
    VoicePreviewRequest,
)
from app.services.tts.preview import synthesize_voice_preview
from app.worker.tasks import enqueue_job

router = APIRouter(prefix="/stations/{station_id}", tags=["voice-audio"])


def _safe_filename(title: str, rev_num: int, ext: str) -> str:
    slug = re.sub(r"[^a-zA-Z0-9_-]+", "_", title).strip("_") or "broadly_audio"
    return f"{slug[:60]}_v{rev_num}.{ext}"


def _asset_to_out(asset: AudioAsset) -> AudioAssetOut:
    rev_num = asset.script_revision.revision_number if asset.script_revision else 1
    return AudioAssetOut(
        id=asset.id,
        station_id=asset.station_id,
        script_id=asset.script_id,
        script_revision_id=asset.script_revision_id,
        revision_number=rev_num,
        generation_job_id=asset.generation_job_id,
        title=asset.title,
        voice_name=asset.voice_name,
        provider_key=asset.provider_key,
        language=asset.language,
        delivery_mode=asset.delivery_mode,
        voice_config=asset.voice_config,
        file_format=asset.file_format,
        file_size_bytes=asset.file_size_bytes,
        duration_seconds=asset.duration_seconds,
        is_archived=asset.is_archived,
        created_at=asset.created_at,
    )


def _job_to_out(job: GenerationJob) -> GenerationJobOut:
    return GenerationJobOut(
        id=job.id,
        station_id=job.station_id,
        script_id=job.script_id,
        script_revision_id=job.script_revision_id,
        voice_preset_id=job.voice_preset_id,
        voice_name=job.voice_preset.display_name if job.voice_preset else "Voice",
        provider_key=job.provider_key,
        delivery_mode=job.delivery_mode,
        voice_config=job.voice_config,
        output_format=job.output_format,
        status=job.status,
        error_message=job.error_message,
        audio_asset_id=job.audio_asset_id,
        audio_asset=_asset_to_out(job.audio_asset) if job.audio_asset else None,
        created_at=job.created_at,
        completed_at=job.completed_at,
    )


@router.get("/voice/catalog", response_model=list[VoicePresetOut])
async def list_voice_catalog(
    language: SupportedLanguage | None = Query(default=None),
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> list[VoicePresetOut]:
    """List compatible preset AI voices and whether their provider credentials are active."""
    stmt = select(VoicePreset).where(
        VoicePreset.is_active.is_(True),
        or_(VoicePreset.station_id.is_(None), VoicePreset.station_id == ctx.station.id),
    )
    if language is not None:
        stmt = stmt.where(
            or_(VoicePreset.language == language, VoicePreset.provider_key == "elevenlabs")
        )
    stmt = stmt.order_by(VoicePreset.provider_key.asc(), VoicePreset.display_name.asc())
    voices = (await db.execute(stmt)).scalars().all()

    cfg_res = await db.execute(
        select(AIProviderConfig).where(AIProviderConfig.category == ProviderCategory.TTS)
    )
    settings = get_settings()
    configured_keys: set[str] = {"local_studio", "edge_tts"}
    lares_cfg: AIProviderConfig | None = None
    default_provider_key: str | None = None
    for cfg in cfg_res.scalars().all():
        if cfg.provider_key == "lares":
            lares_cfg = cfg
        if cfg.is_enabled and decrypt_secret(cfg.encrypted_api_key):
            configured_keys.add(cfg.provider_key)
            if cfg.is_default:
                default_provider_key = cfg.provider_key
    if settings.LARES_API_KEY.strip() and (lares_cfg is None or lares_cfg.is_enabled):
        configured_keys.add("lares")
        if lares_cfg and lares_cfg.is_default:
            default_provider_key = "lares"

    items = [
        VoicePresetOut(
            id=v.id,
            provider_key=v.provider_key,
            voice_code=v.voice_code,
            display_name=v.display_name,
            language=v.language,
            gender=v.gender,
            description=v.description,
            delivery_modes=v.delivery_modes,
            capabilities=v.capabilities,
            is_configured=(v.provider_key in configured_keys),
        )
        for v in voices
    ]
    items.sort(
        key=lambda item: (
            not item.is_configured,
            item.provider_key != default_provider_key,
            item.provider_key == "local_studio",
            item.provider_key == "edge_tts",
            item.display_name.lower(),
        )
    )
    return items


@router.post("/voice/catalog/{voice_id}/preview")
async def preview_station_voice(
    voice_id: UUID,
    payload: VoicePreviewRequest | None = None,
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> Response:
    """Synthesize or serve a short cached audio preview for a station-visible VoicePreset."""
    res = await db.execute(
        select(VoicePreset).where(
            VoicePreset.id == voice_id,
            VoicePreset.is_active.is_(True),
            or_(VoicePreset.station_id.is_(None), VoicePreset.station_id == ctx.station.id),
        )
    )
    voice = res.scalar_one_or_none()
    if not voice:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Voice preset not found")

    req = payload or VoicePreviewRequest()
    target_lang = req.language or voice.language
    if target_lang != voice.language and voice.provider_key != "elevenlabs":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Selected voice supports '{voice.language.value}', not '{target_lang.value}'",
        )

    try:
        audio_bytes, media_type = await synthesize_voice_preview(
            db,
            voice,
            language=target_lang.value,
            delivery_mode=req.delivery_mode.value,
            speed=req.speed,
            pitch=req.pitch,
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Voice sample preview failed: {exc}",
        ) from exc

    return Response(content=audio_bytes, media_type=media_type)


@router.post("/voice/generate", response_model=GenerationJobOut, status_code=status.HTTP_202_ACCEPTED)
async def queue_voice_generation(
    payload: VoiceGenerateRequest,
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> GenerationJobOut:
    """Validate script eligibility & voice compatibility, then enqueue an async TTS job."""
    if payload.idempotency_key:
        existing_res = await db.execute(
            select(GenerationJob)
            .options(
                selectinload(GenerationJob.voice_preset),
                selectinload(GenerationJob.audio_asset).selectinload(AudioAsset.script_revision),
            )
            .where(
                GenerationJob.idempotency_key == payload.idempotency_key,
                GenerationJob.station_id == ctx.station.id,
            )
        )
        existing_job = existing_res.scalar_one_or_none()
        if existing_job:
            return _job_to_out(existing_job)

    await enforce_tts_quota(db, ctx.station)

    script_res = await db.execute(
        select(Script)
        .options(selectinload(Script.current_revision))
        .where(Script.id == payload.script_id, Script.station_id == ctx.station.id)
    )
    script = script_res.scalar_one_or_none()
    if not script or not script.current_revision:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Script not found")
    if script.is_archived:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Archived scripts cannot generate audio")

    if ctx.station.require_approval_before_audio and script.status not in {
        ScriptStatus.APPROVED,
        ScriptStatus.AUDIO_GENERATED,
    }:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Station policy requires script approval before generating audio",
        )

    voice_res = await db.execute(
        select(VoicePreset).where(
            VoicePreset.id == payload.voice_preset_id,
            VoicePreset.is_active.is_(True),
            or_(VoicePreset.station_id.is_(None), VoicePreset.station_id == ctx.station.id),
        )
    )
    voice = voice_res.scalar_one_or_none()
    if not voice:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Voice preset not found")
    if voice.language != script.language and voice.provider_key != "elevenlabs":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Selected voice supports '{voice.language.value}', but script is '{script.language.value}'",
        )

    # Filter voice_config strictly by capabilities supported by the selected voice
    caps = voice.capabilities or {}
    sanitized_config: dict = {}
    if caps.get("supports_speed"):
        min_s = float(caps.get("min_speed", 0.5))
        max_s = float(caps.get("max_speed", 2.0))
        sanitized_config["speed"] = max(min_s, min(max_s, payload.speed))
    if caps.get("supports_pitch"):
        min_p = float(caps.get("min_pitch", -10.0))
        max_p = float(caps.get("max_pitch", 10.0))
        sanitized_config["pitch"] = max(min_p, min(max_p, payload.pitch))
    if caps.get("supports_style") and payload.style:
        sanitized_config["style"] = payload.style
    sanitized_config["broadcast_normalize"] = payload.broadcast_normalize
    sanitized_config["fade_ms"] = payload.fade_ms

    gen_job = GenerationJob(
        station_id=ctx.station.id,
        script_id=script.id,
        script_revision_id=script.current_revision.id,
        voice_preset_id=voice.id,
        requested_by_id=ctx.user.id,
        idempotency_key=payload.idempotency_key,
        provider_key=voice.provider_key,
        delivery_mode=payload.delivery_mode,
        voice_config=sanitized_config,
        output_format=payload.output_format,
        status=GenerationJobStatus.QUEUED,
    )
    db.add(gen_job)
    await db.flush()

    bg_job = await enqueue_job(
        db=db,
        task_name="broadly.tts_generate",
        payload={"generation_job_id": str(gen_job.id)},
        station_id=ctx.station.id,
        idempotency_key=f"tts:{gen_job.id}",
    )
    gen_job.background_job_id = bg_job.id

    db.add(
        AuditEvent(
            station_id=ctx.station.id,
            actor_user_id=ctx.user.id,
            action="voice.job_queued",
            resource_type="generation_job",
            resource_id=str(gen_job.id),
            details={"script_id": str(script.id), "revision": script.current_revision.revision_number, "voice": voice.display_name},
        )
    )
    await db.commit()
    return await get_generation_job(gen_job.id, ctx=ctx, db=db)


@router.get("/voice/jobs", response_model=list[GenerationJobOut])
async def list_generation_jobs(
    script_id: UUID | None = Query(default=None),
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> list[GenerationJobOut]:
    """List recent TTS generation jobs for this station."""
    stmt = (
        select(GenerationJob)
        .options(
            selectinload(GenerationJob.voice_preset),
            selectinload(GenerationJob.audio_asset).selectinload(AudioAsset.script_revision),
        )
        .where(GenerationJob.station_id == ctx.station.id)
    )
    if script_id is not None:
        stmt = stmt.where(GenerationJob.script_id == script_id)
    stmt = stmt.order_by(GenerationJob.created_at.desc()).limit(30)
    jobs = (await db.execute(stmt)).scalars().all()
    return [_job_to_out(j) for j in jobs]


@router.get("/voice/jobs/{job_id}", response_model=GenerationJobOut)
async def get_generation_job(
    job_id: UUID,
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> GenerationJobOut:
    """Poll status of a specific station TTS generation job."""
    res = await db.execute(
        select(GenerationJob)
        .options(
            selectinload(GenerationJob.voice_preset),
            selectinload(GenerationJob.audio_asset).selectinload(AudioAsset.script_revision),
        )
        .where(GenerationJob.id == job_id, GenerationJob.station_id == ctx.station.id)
    )
    job = res.scalar_one_or_none()
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Generation job not found")
    return _job_to_out(job)


@router.post("/voice/jobs/{job_id}/retry", response_model=GenerationJobOut)
async def retry_failed_job(
    job_id: UUID,
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> GenerationJobOut:
    """Retry a failed TTS job without creating duplicate generation records."""
    res = await db.execute(
        select(GenerationJob).where(
            GenerationJob.id == job_id,
            GenerationJob.station_id == ctx.station.id,
        )
    )
    job = res.scalar_one_or_none()
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Generation job not found")
    if job.status != GenerationJobStatus.FAILED:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only failed jobs can be retried",
        )

    job.status = GenerationJobStatus.QUEUED
    job.error_message = None
    job.completed_at = None
    bg_job = await enqueue_job(
        db=db,
        task_name="broadly.tts_generate",
        payload={"generation_job_id": str(job.id)},
        station_id=ctx.station.id,
    )
    job.background_job_id = bg_job.id
    await db.commit()
    return await get_generation_job(job.id, ctx=ctx, db=db)


@router.get("/audio", response_model=list[AudioAssetOut])
async def list_audio_assets(
    q: str | None = Query(default=None),
    language: SupportedLanguage | None = Query(default=None),
    file_format: str | None = Query(default=None),
    script_id: UUID | None = Query(default=None),
    include_archived: bool = Query(default=False),
    archived_only: bool = Query(default=False),
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> list[AudioAssetOut]:
    """List and filter generated audio assets scoped to the active station."""
    stmt = (
        select(AudioAsset)
        .options(selectinload(AudioAsset.script_revision))
        .where(AudioAsset.station_id == ctx.station.id)
    )
    if archived_only:
        stmt = stmt.where(AudioAsset.is_archived.is_(True))
    elif not include_archived:
        stmt = stmt.where(AudioAsset.is_archived.is_(False))
    if language is not None:
        stmt = stmt.where(AudioAsset.language == language)
    if file_format and file_format.strip():
        stmt = stmt.where(AudioAsset.file_format == file_format.strip().lower())
    if script_id is not None:
        stmt = stmt.where(AudioAsset.script_id == script_id)
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(or_(AudioAsset.title.ilike(pattern), AudioAsset.voice_name.ilike(pattern)))

    stmt = stmt.order_by(AudioAsset.created_at.desc())
    assets = (await db.execute(stmt)).scalars().all()
    return [_asset_to_out(a) for a in assets]


async def _resolve_authorized_audio_file(
    asset_id: UUID, ctx: StationContext, db: AsyncSession
) -> tuple[AudioAsset, str]:
    res = await db.execute(
        select(AudioAsset)
        .options(selectinload(AudioAsset.script_revision))
        .where(AudioAsset.id == asset_id, AudioAsset.station_id == ctx.station.id)
    )
    asset = res.scalar_one_or_none()
    if not asset:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Audio asset not found")

    storage = LocalDiskStorage(get_settings().MEDIA_ROOT)
    file_path = storage.resolve_path(asset.storage_key)
    if not file_path.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Audio file missing from storage")
    return asset, str(file_path)


@router.get("/audio/{asset_id}/stream")
async def stream_audio_asset(
    asset_id: UUID,
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> FileResponse:
    """Authorized browser playback endpoint (supports HTTP Range scrubbing via FileResponse)."""
    asset, file_path = await _resolve_authorized_audio_file(asset_id, ctx, db)
    media_type = "audio/wav" if asset.file_format == "wav" else "audio/mpeg"
    return FileResponse(path=file_path, media_type=media_type)


@router.get("/audio/{asset_id}/download")
async def download_audio_asset(
    asset_id: UUID,
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> FileResponse:
    """Authorized audio download with safe filename."""
    asset, file_path = await _resolve_authorized_audio_file(asset_id, ctx, db)
    rev_num = asset.script_revision.revision_number if asset.script_revision else 1
    media_type = "audio/wav" if asset.file_format == "wav" else "audio/mpeg"
    filename = _safe_filename(asset.title, rev_num, asset.file_format)
    return FileResponse(path=file_path, media_type=media_type, filename=filename)


@router.post("/audio/{asset_id}/archive", response_model=AudioAssetOut)
async def archive_audio_asset(
    asset_id: UUID,
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> AudioAssetOut:
    """Soft-archive a generated audio asset."""
    res = await db.execute(
        select(AudioAsset)
        .options(selectinload(AudioAsset.script_revision))
        .where(AudioAsset.id == asset_id, AudioAsset.station_id == ctx.station.id)
    )
    asset = res.scalar_one_or_none()
    if not asset:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Audio asset not found")

    asset.is_archived = True
    db.add(
        AuditEvent(
            station_id=ctx.station.id,
            actor_user_id=ctx.user.id,
            action="audio.archived",
            resource_type="audio_asset",
            resource_id=str(asset.id),
            details={"title": asset.title},
        )
    )
    await db.commit()
    await db.refresh(asset)
    return _asset_to_out(asset)


@router.post("/audio/{asset_id}/unarchive", response_model=AudioAssetOut)
async def unarchive_audio_asset(
    asset_id: UUID,
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> AudioAssetOut:
    """Restore an archived audio asset back to the active Audio Library."""
    res = await db.execute(
        select(AudioAsset)
        .options(selectinload(AudioAsset.script_revision))
        .where(AudioAsset.id == asset_id, AudioAsset.station_id == ctx.station.id)
    )
    asset = res.scalar_one_or_none()
    if not asset:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Audio asset not found")

    if asset.is_archived:
        asset.is_archived = False
        db.add(
            AuditEvent(
                station_id=ctx.station.id,
                actor_user_id=ctx.user.id,
                action="audio.unarchived",
                resource_type="audio_asset",
                resource_id=str(asset.id),
                details={"title": asset.title},
            )
        )
        await db.commit()
        await db.refresh(asset)
    return _asset_to_out(asset)


@router.delete("/audio/{asset_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_audio_asset(
    asset_id: UUID,
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> Response:
    """Permanently delete a generated audio asset and its media file from storage."""
    res = await db.execute(
        select(AudioAsset).where(
            AudioAsset.id == asset_id, AudioAsset.station_id == ctx.station.id
        )
    )
    asset = res.scalar_one_or_none()
    if not asset:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Audio asset not found")

    storage_key = asset.storage_key
    script_id = asset.script_id
    title = asset.title

    await db.execute(
        update(GenerationJob)
        .where(GenerationJob.audio_asset_id == asset.id, GenerationJob.station_id == ctx.station.id)
        .values(audio_asset_id=None)
    )
    await db.execute(
        delete(AudioAsset).where(AudioAsset.id == asset.id, AudioAsset.station_id == ctx.station.id)
    )

    remaining_res = await db.execute(
        select(AudioAsset.id)
        .where(
            AudioAsset.script_id == script_id,
            AudioAsset.station_id == ctx.station.id,
            AudioAsset.is_archived.is_(False),
        )
        .limit(1)
    )
    if remaining_res.scalar_one_or_none() is None:
        script = (
            await db.execute(
                select(Script).where(Script.id == script_id, Script.station_id == ctx.station.id)
            )
        ).scalar_one_or_none()
        if script and not script.is_archived and script.status == ScriptStatus.AUDIO_GENERATED:
            script.status = ScriptStatus.APPROVED

    db.add(
        AuditEvent(
            station_id=ctx.station.id,
            actor_user_id=ctx.user.id,
            action="audio.deleted",
            resource_type="audio_asset",
            resource_id=str(asset_id),
            details={"title": title},
        )
    )
    await db.commit()

    storage = LocalDiskStorage(get_settings().MEDIA_ROOT)
    with suppress(Exception):
        storage.delete(storage_key)

    return Response(status_code=status.HTTP_204_NO_CONTENT)
