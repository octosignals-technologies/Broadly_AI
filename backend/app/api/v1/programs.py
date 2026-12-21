from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.deps import StationContext, get_station_context, require_station_role
from app.models import AuditEvent, Program, StationRole
from app.schemas.scripts import ProgramCreate, ProgramOut, ProgramUpdate

router = APIRouter(prefix="/stations/{station_id}/programs", tags=["programs"])


@router.get("", response_model=list[ProgramOut])
async def list_programs(
    active_only: bool = Query(default=False),
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> list[ProgramOut]:
    """List programs belonging to the current station."""
    stmt = select(Program).where(Program.station_id == ctx.station.id)
    if active_only:
        stmt = stmt.where(Program.is_active.is_(True))
    stmt = stmt.order_by(Program.name.asc())
    res = await db.execute(stmt)
    return [ProgramOut.model_validate(p) for p in res.scalars().all()]


@router.post("", response_model=ProgramOut, status_code=status.HTTP_201_CREATED)
async def create_program(
    payload: ProgramCreate,
    ctx: StationContext = Depends(require_station_role(StationRole.STATION_ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> ProgramOut:
    """Station Admin: create a new radio program or show for this station."""
    existing = await db.execute(
        select(Program).where(Program.station_id == ctx.station.id, Program.slug == payload.slug)
    )
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Program slug already exists")

    program = Program(
        station_id=ctx.station.id,
        name=payload.name.strip(),
        slug=payload.slug.strip().lower(),
        description=payload.description,
        schedule_info=payload.schedule_info,
        default_language=payload.default_language,
        created_by_id=ctx.user.id,
    )
    db.add(program)
    await db.flush()
    db.add(
        AuditEvent(
            station_id=ctx.station.id,
            actor_user_id=ctx.user.id,
            action="program.created",
            resource_type="program",
            resource_id=str(program.id),
            details={"name": program.name, "slug": program.slug},
        )
    )
    await db.commit()
    await db.refresh(program)
    return ProgramOut.model_validate(program)


@router.patch("/{program_id}", response_model=ProgramOut)
async def update_program(
    program_id: UUID,
    payload: ProgramUpdate,
    ctx: StationContext = Depends(require_station_role(StationRole.STATION_ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> ProgramOut:
    """Station Admin: update program metadata or active status."""
    res = await db.execute(
        select(Program).where(Program.id == program_id, Program.station_id == ctx.station.id)
    )
    program = res.scalar_one_or_none()
    if not program:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Program not found")

    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(program, field, value)

    db.add(
        AuditEvent(
            station_id=ctx.station.id,
            actor_user_id=ctx.user.id,
            action="program.updated",
            resource_type="program",
            resource_id=str(program.id),
            details=payload.model_dump(exclude_unset=True, mode="json"),
        )
    )
    await db.commit()
    await db.refresh(program)
    return ProgramOut.model_validate(program)
