from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.database import get_db
from app.core.deps import StationContext, get_station_context
from app.core.malayalam import estimate_reading_duration_seconds, normalize_script_text
from app.models import (
    AuditEvent,
    Program,
    RevisionReviewStatus,
    Script,
    ScriptRevision,
    ScriptStatus,
    SupportedLanguage,
)
from app.schemas.scripts import (
    ScriptCreate,
    ScriptDetailOut,
    ScriptRevisionOut,
    ScriptSummaryOut,
    ScriptUpdate,
)

router = APIRouter(prefix="/stations/{station_id}/scripts", tags=["scripts"])


async def _validate_station_program(
    db: AsyncSession, station_id: UUID, program_id: UUID | None
) -> Program | None:
    if program_id is None:
        return None
    res = await db.execute(
        select(Program).where(Program.id == program_id, Program.station_id == station_id)
    )
    program = res.scalar_one_or_none()
    if not program:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Program not found in this station",
        )
    return program


def _to_summary(script: Script) -> ScriptSummaryOut:
    rev = script.current_revision
    return ScriptSummaryOut(
        id=script.id,
        station_id=script.station_id,
        program_id=script.program_id,
        program_name=script.program.name if script.program else None,
        title=script.title,
        language=script.language,
        content_type=script.content_type,
        topic=script.topic,
        target_duration_seconds=script.target_duration_seconds,
        status=script.status,
        is_archived=script.is_archived,
        current_revision_id=script.current_revision_id,
        current_revision_number=rev.revision_number if rev else 1,
        estimated_duration_seconds=rev.estimated_duration_seconds if rev else 0,
        created_by_id=script.created_by_id,
        created_at=script.created_at,
        updated_at=script.updated_at,
    )


def _to_detail(script: Script) -> ScriptDetailOut:
    summary = _to_summary(script)
    revisions = sorted(script.revisions, key=lambda r: r.revision_number, reverse=True)
    current_content = (
        script.current_revision.content
        if script.current_revision
        else (revisions[0].content if revisions else "")
    )
    return ScriptDetailOut(
        **summary.model_dump(),
        current_content=current_content,
        revisions=[ScriptRevisionOut.model_validate(r) for r in revisions],
    )


@router.get("", response_model=list[ScriptSummaryOut])
async def list_scripts(
    q: str | None = Query(default=None),
    program_id: UUID | None = Query(default=None),
    language: SupportedLanguage | None = Query(default=None),
    status_filter: ScriptStatus | None = Query(default=None, alias="status"),
    include_archived: bool = Query(default=False),
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> list[ScriptSummaryOut]:
    """List and filter station scripts (strictly scoped to station_id)."""
    stmt = (
        select(Script)
        .options(selectinload(Script.program), selectinload(Script.current_revision))
        .where(Script.station_id == ctx.station.id)
    )
    if not include_archived:
        stmt = stmt.where(Script.is_archived.is_(False))
    if program_id is not None:
        stmt = stmt.where(Script.program_id == program_id)
    if language is not None:
        stmt = stmt.where(Script.language == language)
    if status_filter is not None:
        stmt = stmt.where(Script.status == status_filter)
    if q and q.strip():
        pattern = f"%{normalize_script_text(q.strip())}%"
        stmt = stmt.where(or_(Script.title.ilike(pattern), Script.topic.ilike(pattern)))

    stmt = stmt.order_by(Script.updated_at.desc())
    res = await db.execute(stmt)
    return [_to_summary(s) for s in res.scalars().all()]


@router.post("", response_model=ScriptDetailOut, status_code=status.HTTP_201_CREATED)
async def create_script(
    payload: ScriptCreate,
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> ScriptDetailOut:
    """Create a manual or pasted script with immutable Revision v1."""
    await _validate_station_program(db, ctx.station.id, payload.program_id)

    normalized_content = normalize_script_text(payload.content).strip()
    if not normalized_content:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Script content cannot be empty")

    est_seconds = estimate_reading_duration_seconds(normalized_content, payload.language)

    script = Script(
        station_id=ctx.station.id,
        program_id=payload.program_id,
        title=normalize_script_text(payload.title).strip(),
        language=payload.language,
        content_type=payload.content_type,
        topic=normalize_script_text(payload.topic).strip() if payload.topic else None,
        target_duration_seconds=payload.target_duration_seconds,
        status=ScriptStatus.DRAFT,
        created_by_id=ctx.user.id,
    )
    db.add(script)
    await db.flush()

    rev = ScriptRevision(
        station_id=ctx.station.id,
        script_id=script.id,
        revision_number=1,
        content=normalized_content,
        estimated_duration_seconds=est_seconds,
        source_type=payload.source_type,
        ai_model_used=payload.ai_model_used,
        review_status=RevisionReviewStatus.DRAFT,
        change_note="AI-assisted initial draft" if payload.source_type.value == "ai_draft" else "Initial draft",
        created_by_id=ctx.user.id,
    )
    db.add(rev)
    await db.flush()

    script.current_revision_id = rev.id
    db.add(
        AuditEvent(
            station_id=ctx.station.id,
            actor_user_id=ctx.user.id,
            action="script.created",
            resource_type="script",
            resource_id=str(script.id),
            details={"title": script.title, "language": script.language.value, "revision": 1},
        )
    )
    await db.commit()

    return await get_script(script.id, ctx=ctx, db=db)


@router.get("/{script_id}", response_model=ScriptDetailOut)
async def get_script(
    script_id: UUID,
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> ScriptDetailOut:
    """Fetch full script details and immutable revision history."""
    res = await db.execute(
        select(Script)
        .options(
            selectinload(Script.program),
            selectinload(Script.current_revision),
            selectinload(Script.revisions),
        )
        .where(Script.id == script_id, Script.station_id == ctx.station.id)
    )
    script = res.scalar_one_or_none()
    if not script:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Script not found")
    return _to_detail(script)


@router.patch("/{script_id}", response_model=ScriptDetailOut)
async def update_script(
    script_id: UUID,
    payload: ScriptUpdate,
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> ScriptDetailOut:
    """
    Update script metadata and/or create a new immutable ScriptRevision when content changes.
    Editing an approved/submitted script resets status to draft (Workflow C).
    """
    res = await db.execute(
        select(Script)
        .options(selectinload(Script.current_revision))
        .where(Script.id == script_id, Script.station_id == ctx.station.id)
    )
    script = res.scalar_one_or_none()
    if not script:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Script not found")
    if script.is_archived:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Archived scripts cannot be edited")

    data = payload.model_dump(exclude_unset=True)
    if "program_id" in data:
        await _validate_station_program(db, ctx.station.id, data["program_id"])

    if "title" in data and data["title"] is not None:
        script.title = normalize_script_text(data["title"]).strip()
    if "program_id" in data:
        script.program_id = data["program_id"]
    if "language" in data and data["language"] is not None:
        script.language = data["language"]
    if "content_type" in data and data["content_type"] is not None:
        script.content_type = data["content_type"]
    if "topic" in data:
        script.topic = normalize_script_text(data["topic"]).strip() if data["topic"] else None
    if "target_duration_seconds" in data:
        script.target_duration_seconds = data["target_duration_seconds"]

    new_rev_created: int | None = None
    if "content" in data and data["content"] is not None:
        normalized_content = normalize_script_text(data["content"]).strip()
        if not normalized_content:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Script content cannot be empty")

        current_text = script.current_revision.content if script.current_revision else ""
        if normalized_content != current_text or "language" in data:
            max_rev_res = await db.execute(
                select(func.coalesce(func.max(ScriptRevision.revision_number), 0)).where(
                    ScriptRevision.script_id == script.id
                )
            )
            next_num = int(max_rev_res.scalar_one()) + 1
            est_seconds = estimate_reading_duration_seconds(normalized_content, script.language)
            new_rev = ScriptRevision(
                station_id=ctx.station.id,
                script_id=script.id,
                revision_number=next_num,
                content=normalized_content,
                estimated_duration_seconds=est_seconds,
                source_type=payload.source_type
                or (script.current_revision.source_type if script.current_revision else "manual"),
                ai_model_used=payload.ai_model_used,
                review_status=RevisionReviewStatus.DRAFT,
                change_note=payload.change_note or f"Edited revision v{next_num}",
                created_by_id=ctx.user.id,
            )
            db.add(new_rev)
            await db.flush()
            script.current_revision_id = new_rev.id
            script.status = ScriptStatus.DRAFT
            new_rev_created = next_num

    db.add(
        AuditEvent(
            station_id=ctx.station.id,
            actor_user_id=ctx.user.id,
            action="script.updated",
            resource_type="script",
            resource_id=str(script.id),
            details={"new_revision": new_rev_created},
        )
    )
    await db.commit()
    return await get_script(script.id, ctx=ctx, db=db)


@router.post("/{script_id}/duplicate", response_model=ScriptDetailOut, status_code=status.HTTP_201_CREATED)
async def duplicate_script(
    script_id: UUID,
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> ScriptDetailOut:
    """Duplicate an existing station script into a fresh draft with Revision v1."""
    res = await db.execute(
        select(Script)
        .options(selectinload(Script.current_revision))
        .where(Script.id == script_id, Script.station_id == ctx.station.id)
    )
    source = res.scalar_one_or_none()
    if not source:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Script not found")

    content = source.current_revision.content if source.current_revision else ""
    est_seconds = estimate_reading_duration_seconds(content, source.language)

    copy_script = Script(
        station_id=ctx.station.id,
        program_id=source.program_id,
        title=f"{source.title} (Copy)"[:220],
        language=source.language,
        content_type=source.content_type,
        topic=source.topic,
        target_duration_seconds=source.target_duration_seconds,
        status=ScriptStatus.DRAFT,
        created_by_id=ctx.user.id,
    )
    db.add(copy_script)
    await db.flush()

    rev = ScriptRevision(
        station_id=ctx.station.id,
        script_id=copy_script.id,
        revision_number=1,
        content=content,
        estimated_duration_seconds=est_seconds,
        source_type=source.current_revision.source_type if source.current_revision else "manual",
        review_status=RevisionReviewStatus.DRAFT,
        change_note=f"Duplicated from '{source.title}'",
        created_by_id=ctx.user.id,
    )
    db.add(rev)
    await db.flush()
    copy_script.current_revision_id = rev.id

    db.add(
        AuditEvent(
            station_id=ctx.station.id,
            actor_user_id=ctx.user.id,
            action="script.duplicated",
            resource_type="script",
            resource_id=str(copy_script.id),
            details={"source_script_id": str(source.id)},
        )
    )
    await db.commit()
    return await get_script(copy_script.id, ctx=ctx, db=db)


@router.post("/{script_id}/archive", response_model=ScriptSummaryOut)
async def archive_script(
    script_id: UUID,
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> ScriptSummaryOut:
    """Soft-archive a station script while preserving its revision history."""
    res = await db.execute(
        select(Script)
        .options(selectinload(Script.program), selectinload(Script.current_revision))
        .where(Script.id == script_id, Script.station_id == ctx.station.id)
    )
    script = res.scalar_one_or_none()
    if not script:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Script not found")

    script.is_archived = True
    script.status = ScriptStatus.ARCHIVED
    db.add(
        AuditEvent(
            station_id=ctx.station.id,
            actor_user_id=ctx.user.id,
            action="script.archived",
            resource_type="script",
            resource_id=str(script.id),
            details={"title": script.title},
        )
    )
    await db.commit()
    await db.refresh(script)
    return _to_summary(script)
