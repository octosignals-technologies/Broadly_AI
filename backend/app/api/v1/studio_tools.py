from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.deps import StationContext, get_station_context
from app.core.malayalam import apply_pronunciation_dictionary, normalize_script_text
from app.models import AuditEvent, PronunciationEntry, ScriptTemplate, SupportedLanguage
from app.schemas.studio import (
    PronunciationCreate,
    PronunciationOut,
    PronunciationPreviewRequest,
    PronunciationPreviewResponse,
    PronunciationUpdate,
    ScriptTemplateCreate,
    ScriptTemplateOut,
)

router = APIRouter(prefix="/stations/{station_id}", tags=["studio-tools"])


@router.get("/pronunciations", response_model=list[PronunciationOut])
async def list_pronunciations(
    language: SupportedLanguage | None = Query(default=None),
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> list[PronunciationOut]:
    """List station-scoped pronunciation dictionary entries."""
    stmt = select(PronunciationEntry).where(PronunciationEntry.station_id == ctx.station.id)
    if language is not None:
        stmt = stmt.where(PronunciationEntry.language == language)
    stmt = stmt.order_by(PronunciationEntry.language.asc(), PronunciationEntry.source_term.asc())
    rows = (await db.execute(stmt)).scalars().all()
    return [PronunciationOut.model_validate(r) for r in rows]


@router.post("/pronunciations", response_model=PronunciationOut, status_code=status.HTTP_201_CREATED)
async def create_pronunciation(
    payload: PronunciationCreate,
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> PronunciationOut:
    """Add a station pronunciation override rule applied automatically at TTS synthesis."""
    src = normalize_script_text(payload.source_term).strip()
    dst = normalize_script_text(payload.spoken_replacement).strip()
    existing = await db.execute(
        select(PronunciationEntry).where(
            PronunciationEntry.station_id == ctx.station.id,
            PronunciationEntry.source_term == src,
            PronunciationEntry.language == payload.language,
        )
    )
    if existing.scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"A rule for '{src}' ({payload.language.value}) already exists",
        )

    entry = PronunciationEntry(
        station_id=ctx.station.id,
        source_term=src,
        spoken_replacement=dst,
        language=payload.language,
        notes=payload.notes.strip() if payload.notes else None,
        created_by_id=ctx.user.id,
    )
    db.add(entry)
    await db.flush()
    db.add(
        AuditEvent(
            station_id=ctx.station.id,
            actor_user_id=ctx.user.id,
            action="studio.pronunciation_added",
            resource_type="pronunciation_entry",
            resource_id=str(entry.id),
            details={"source": src, "replacement": dst, "language": payload.language.value},
        )
    )
    await db.commit()
    await db.refresh(entry)
    return PronunciationOut.model_validate(entry)


@router.patch("/pronunciations/{entry_id}", response_model=PronunciationOut)
async def update_pronunciation(
    entry_id: UUID,
    payload: PronunciationUpdate,
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> PronunciationOut:
    """Update or toggle a pronunciation rule inside this station."""
    res = await db.execute(
        select(PronunciationEntry).where(
            PronunciationEntry.id == entry_id,
            PronunciationEntry.station_id == ctx.station.id,
        )
    )
    entry = res.scalar_one_or_none()
    if not entry:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pronunciation rule not found")

    if payload.spoken_replacement is not None:
        entry.spoken_replacement = normalize_script_text(payload.spoken_replacement).strip()
    if payload.notes is not None:
        entry.notes = payload.notes.strip() or None
    if payload.is_active is not None:
        entry.is_active = payload.is_active

    await db.commit()
    await db.refresh(entry)
    return PronunciationOut.model_validate(entry)


@router.delete("/pronunciations/{entry_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_pronunciation(
    entry_id: UUID,
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> None:
    """Delete a station pronunciation dictionary entry."""
    res = await db.execute(
        select(PronunciationEntry).where(
            PronunciationEntry.id == entry_id,
            PronunciationEntry.station_id == ctx.station.id,
        )
    )
    entry = res.scalar_one_or_none()
    if not entry:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pronunciation rule not found")
    await db.delete(entry)
    await db.commit()


@router.post("/pronunciations/preview", response_model=PronunciationPreviewResponse)
async def preview_pronunciation_transform(
    payload: PronunciationPreviewRequest,
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> PronunciationPreviewResponse:
    """Preview how active station pronunciation rules rewrite text before TTS."""
    rows = (
        await db.execute(
            select(PronunciationEntry.source_term, PronunciationEntry.spoken_replacement).where(
                PronunciationEntry.station_id == ctx.station.id,
                PronunciationEntry.language == payload.language,
                PronunciationEntry.is_active.is_(True),
            )
        )
    ).all()
    original = normalize_script_text(payload.text)
    spoken = apply_pronunciation_dictionary(original, [(src, dst) for src, dst in rows])
    applied_count = sum(1 for src, dst in rows if src != dst and src.lower() in original.lower() and spoken != original)
    return PronunciationPreviewResponse(
        original_text=original,
        spoken_text=spoken,
        replacements_applied=applied_count,
    )


@router.get("/templates", response_model=list[ScriptTemplateOut])
async def list_script_templates(
    language: SupportedLanguage | None = Query(default=None),
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> list[ScriptTemplateOut]:
    """List reusable script templates for this station."""
    stmt = select(ScriptTemplate).where(
        ScriptTemplate.station_id == ctx.station.id,
        ScriptTemplate.is_active.is_(True),
    )
    if language is not None:
        stmt = stmt.where(ScriptTemplate.language == language)
    stmt = stmt.order_by(ScriptTemplate.created_at.desc())
    rows = (await db.execute(stmt)).scalars().all()
    return [ScriptTemplateOut.model_validate(r) for r in rows]


@router.post("/templates", response_model=ScriptTemplateOut, status_code=status.HTTP_201_CREATED)
async def create_script_template(
    payload: ScriptTemplateCreate,
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> ScriptTemplateOut:
    """Create a reusable station script template."""
    tpl = ScriptTemplate(
        station_id=ctx.station.id,
        name=normalize_script_text(payload.name).strip(),
        language=payload.language,
        content_type=payload.content_type,
        default_duration_seconds=payload.default_duration_seconds,
        topic_hint=normalize_script_text(payload.topic_hint).strip() if payload.topic_hint else None,
        template_text=normalize_script_text(payload.template_text).strip(),
        created_by_id=ctx.user.id,
    )
    db.add(tpl)
    await db.flush()
    db.add(
        AuditEvent(
            station_id=ctx.station.id,
            actor_user_id=ctx.user.id,
            action="studio.template_created",
            resource_type="script_template",
            resource_id=str(tpl.id),
            details={"name": tpl.name, "language": payload.language.value},
        )
    )
    await db.commit()
    await db.refresh(tpl)
    return ScriptTemplateOut.model_validate(tpl)


@router.delete("/templates/{template_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_script_template(
    template_id: UUID,
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> None:
    """Archive/delete a script template within this station."""
    res = await db.execute(
        select(ScriptTemplate).where(
            ScriptTemplate.id == template_id,
            ScriptTemplate.station_id == ctx.station.id,
        )
    )
    tpl = res.scalar_one_or_none()
    if not tpl:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Script template not found")
    await db.delete(tpl)
    await db.commit()
