from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from uuid import UUID, uuid4

import structlog
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import AsyncSessionLocal
from app.core.malayalam import apply_pronunciation_dictionary
from app.core.storage import LocalDiskStorage
from app.models import (
    AudioAsset,
    AuditEvent,
    BackgroundJob,
    GenerationJob,
    GenerationJobStatus,
    Notification,
    PronunciationEntry,
    Script,
    ScriptRevision,
    ScriptStatus,
    UsageOperationType,
    UsageRecord,
    UsageStatus,
    VoicePreset,
)
from app.services.tts import TTSSynthesisInput, resolve_tts_provider_from_db
from app.services.tts.audio_tools import postprocess_broadcast_audio, probe_audio_duration

logger = structlog.get_logger(__name__)

TaskHandler = Callable[[dict], Awaitable[dict]]


def _build_tts_notification(
    gen_job: GenerationJob,
    script: Script,
    voice: VoicePreset,
    *,
    succeeded: bool,
    revision_number: int = 1,
    error_detail: str = "",
) -> Notification | None:
    """Create a station-scoped workflow notification for completed or failed TTS jobs."""
    if not gen_job.requested_by_id:
        return None
    if succeeded:
        return Notification(
            station_id=gen_job.station_id,
            user_id=gen_job.requested_by_id,
            title="Audio ready",
            message=(
                f"Voice audio for '{script.title}' (v{revision_number}) "
                f"is ready ({voice.display_name})."
            )[:400],
            link_path=f"/scripts/{script.id}",
        )
    return Notification(
        station_id=gen_job.station_id,
        user_id=gen_job.requested_by_id,
        title="Audio generation failed",
        message=(
            f"Could not generate audio for '{script.title}' "
            f"({voice.display_name}): {error_detail}"
        )[:400],
        link_path="/voice-studio",
    )


async def handle_ping(payload: dict) -> dict:
    """Verify worker execution health."""
    logger.info("worker.ping", payload=payload)
    return {"status": "pong"}


async def handle_tts_generate(payload: dict) -> dict:
    """Execute an asynchronous TTS generation job and store the resulting AudioAsset."""
    gen_job_id = UUID(str(payload["generation_job_id"]))
    settings = get_settings()
    storage = LocalDiskStorage(settings.MEDIA_ROOT)

    async with AsyncSessionLocal() as db:
        job_res = await db.execute(select(GenerationJob).where(GenerationJob.id == gen_job_id))
        gen_job = job_res.scalar_one_or_none()
        if not gen_job:
            return {"status": "missing_job"}

        gen_job.status = GenerationJobStatus.PROCESSING
        gen_job.error_message = None
        await db.commit()

        script_res = await db.execute(select(Script).where(Script.id == gen_job.script_id))
        script = script_res.scalar_one()
        rev_res = await db.execute(
            select(ScriptRevision).where(ScriptRevision.id == gen_job.script_revision_id)
        )
        revision = rev_res.scalar_one()
        voice_res = await db.execute(
            select(VoicePreset).where(VoicePreset.id == gen_job.voice_preset_id)
        )
        voice = voice_res.scalar_one()

        try:
            provider = await resolve_tts_provider_from_db(db, gen_job.provider_key)
            cfg = gen_job.voice_config or {}
            pron_rows = (
                await db.execute(
                    select(PronunciationEntry.source_term, PronunciationEntry.spoken_replacement).where(
                        PronunciationEntry.station_id == gen_job.station_id,
                        PronunciationEntry.language == script.language,
                        PronunciationEntry.is_active.is_(True),
                    )
                )
            ).all()
            spoken_text = apply_pronunciation_dictionary(
                revision.content, [(src, dst) for src, dst in pron_rows]
            )
            tts_res = await provider.synthesize(
                TTSSynthesisInput(
                    text=spoken_text,
                    language=script.language.value,
                    voice_code=voice.voice_code,
                    delivery_mode=gen_job.delivery_mode.value,
                    output_format=gen_job.output_format,
                    speed=float(cfg.get("speed", 1.0)),
                    pitch=float(cfg.get("pitch", 0.0)),
                    style=cfg.get("style"),
                    estimated_duration_seconds=revision.estimated_duration_seconds,
                )
            )

            broadcast_normalize = bool(cfg.get("broadcast_normalize", True))
            fade_ms = int(cfg.get("fade_ms", 150))
            final_audio_bytes, duration_sec = await postprocess_broadcast_audio(
                tts_res.audio_bytes,
                tts_res.file_format,
                loudness_normalize=broadcast_normalize,
                fade_ms=fade_ms,
                delivery_mode=gen_job.delivery_mode.value,
            )

            asset_id = uuid4()
            storage_key = LocalDiskStorage.station_audio_key(
                station_id=gen_job.station_id,
                asset_id=asset_id,
                ext=tts_res.file_format,
            )
            storage.save_bytes(storage_key, final_audio_bytes)
            if duration_sec <= 0:
                duration_sec = await probe_audio_duration(storage.resolve_path(storage_key))

            asset = AudioAsset(
                id=asset_id,
                station_id=gen_job.station_id,
                script_id=script.id,
                script_revision_id=revision.id,
                generation_job_id=gen_job.id,
                voice_preset_id=voice.id,
                title=script.title,
                voice_name=voice.display_name,
                provider_key=tts_res.provider_key,
                language=script.language,
                delivery_mode=gen_job.delivery_mode,
                voice_config=gen_job.voice_config,
                storage_key=storage_key,
                file_format=tts_res.file_format,
                file_size_bytes=len(final_audio_bytes),
                duration_seconds=duration_sec,
                created_by_id=gen_job.requested_by_id,
            )
            db.add(asset)
            await db.flush()

            gen_job.status = GenerationJobStatus.SUCCEEDED
            gen_job.audio_asset_id = asset.id
            gen_job.completed_at = datetime.now(UTC)
            if script.status != ScriptStatus.ARCHIVED:
                script.status = ScriptStatus.AUDIO_GENERATED

            db.add(
                UsageRecord(
                    station_id=gen_job.station_id,
                    user_id=gen_job.requested_by_id,
                    operation_type=UsageOperationType.TTS_GENERATE,
                    provider=tts_res.provider_key,
                    model=voice.voice_code,
                    language=script.language,
                    input_units=tts_res.characters_billed,
                    output_units=max(1, round(duration_sec)),
                    status=UsageStatus.SUCCEEDED,
                    metadata_json={
                        "script_id": str(script.id),
                        "script_revision_id": str(revision.id),
                        "audio_asset_id": str(asset.id),
                    },
                )
            )
            db.add(
                AuditEvent(
                    station_id=gen_job.station_id,
                    actor_user_id=gen_job.requested_by_id,
                    action="audio.generated",
                    resource_type="audio_asset",
                    resource_id=str(asset.id),
                    details={
                        "script_id": str(script.id),
                        "revision": revision.revision_number,
                        "provider": tts_res.provider_key,
                    },
                )
            )
            notif = _build_tts_notification(
                gen_job,
                script,
                voice,
                succeeded=True,
                revision_number=revision.revision_number,
            )
            if notif:
                db.add(notif)
            await db.commit()
            return {"status": "succeeded", "audio_asset_id": str(asset.id)}

        except Exception as exc:
            logger.exception("tts.generation_failed", generation_job_id=str(gen_job.id))
            gen_job.status = GenerationJobStatus.FAILED
            gen_job.error_message = str(exc)[:600]
            gen_job.completed_at = datetime.now(UTC)
            db.add(
                UsageRecord(
                    station_id=gen_job.station_id,
                    user_id=gen_job.requested_by_id,
                    operation_type=UsageOperationType.TTS_GENERATE,
                    provider=gen_job.provider_key,
                    model=voice.voice_code,
                    language=script.language,
                    status=UsageStatus.FAILED,
                    error_message=str(exc)[:500],
                    metadata_json={"generation_job_id": str(gen_job.id)},
                )
            )
            notif = _build_tts_notification(
                gen_job,
                script,
                voice,
                succeeded=False,
                error_detail=str(exc),
            )
            if notif:
                db.add(notif)
            await db.commit()
            return {"status": "failed", "error": str(exc)[:300]}


TASK_REGISTRY: dict[str, TaskHandler] = {
    "broadly.ping": handle_ping,
    "broadly.tts_generate": handle_tts_generate,
}


async def enqueue_job(
    db: AsyncSession,
    task_name: str,
    payload: dict | None = None,
    station_id: UUID | None = None,
    idempotency_key: str | None = None,
) -> BackgroundJob:
    """Enqueue a background job in PostgreSQL (idempotent when idempotency_key is provided)."""
    if idempotency_key:
        existing = await db.execute(
            select(BackgroundJob).where(BackgroundJob.idempotency_key == idempotency_key)
        )
        found = existing.scalar_one_or_none()
        if found:
            return found

    job = BackgroundJob(
        station_id=station_id,
        task_name=task_name,
        payload=payload or {},
        idempotency_key=idempotency_key,
    )
    db.add(job)
    await db.flush()
    return job
