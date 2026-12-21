from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.database import get_db
from app.core.deps import (
    StationContext,
    get_station_context,
    require_platform_admin,
    require_station_role,
)
from app.core.security import hash_password, revoke_all_user_sessions
from app.models import AuditEvent, Station, StationMembership, StationRole, User
from app.schemas.station import (
    StationCreate,
    StationMemberAdd,
    StationMemberOut,
    StationMemberUpdate,
    StationOut,
    StationUpdate,
)

router = APIRouter(prefix="/stations", tags=["stations"])


@router.get("", response_model=list[StationOut])
async def list_all_stations(
    _admin: User = Depends(require_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> list[StationOut]:
    """Platform Admin: list all radio stations."""
    res = await db.execute(select(Station).order_by(Station.created_at.desc()))
    return [StationOut.model_validate(s) for s in res.scalars().all()]


@router.post("", response_model=StationOut, status_code=status.HTTP_201_CREATED)
async def create_station(
    payload: StationCreate,
    admin: User = Depends(require_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> StationOut:
    """Platform Admin: create a new isolated radio station tenant."""
    existing = await db.execute(select(Station).where(Station.slug == payload.slug))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Station slug already exists")

    station = Station(
        name=payload.name,
        slug=payload.slug,
        default_language=payload.default_language,
        require_approval_before_audio=payload.require_approval_before_audio,
        allow_self_approval=payload.allow_self_approval,
    )
    db.add(station)
    await db.flush()
    db.add(
        AuditEvent(
            station_id=station.id,
            actor_user_id=admin.id,
            action="station.created",
            resource_type="station",
            resource_id=str(station.id),
            details={"name": station.name, "slug": station.slug},
        )
    )
    await db.commit()
    await db.refresh(station)
    return StationOut.model_validate(station)


@router.get("/{station_id}", response_model=StationOut)
async def get_station(ctx: StationContext = Depends(get_station_context)) -> StationOut:
    """Station member: inspect current station details."""
    return StationOut.model_validate(ctx.station)


@router.patch("/{station_id}", response_model=StationOut)
async def update_station(
    payload: StationUpdate,
    ctx: StationContext = Depends(require_station_role(StationRole.STATION_ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> StationOut:
    """Station Admin: update station preferences and approval policy (quotas restricted to Platform Admin)."""
    admin_only_fields = {
        "monthly_ai_requests_limit",
        "monthly_tts_seconds_limit",
        "enforce_quotas",
        "is_active",
    }
    updates = payload.model_dump(exclude_unset=True)
    if any(k in admin_only_fields for k in updates) and not ctx.user.is_platform_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only a Platform Admin can modify station quotas or active status",
        )

    for field, value in updates.items():
        setattr(ctx.station, field, value)

    db.add(
        AuditEvent(
            station_id=ctx.station.id,
            actor_user_id=ctx.user.id,
            action="station.updated",
            resource_type="station",
            resource_id=str(ctx.station.id),
            details=payload.model_dump(exclude_unset=True, mode="json"),
        )
    )
    await db.commit()
    await db.refresh(ctx.station)
    return StationOut.model_validate(ctx.station)


@router.get("/{station_id}/members", response_model=list[StationMemberOut])
async def list_station_members(
    ctx: StationContext = Depends(require_station_role(StationRole.STATION_ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> list[StationMemberOut]:
    """Station Admin: list all members assigned to this station."""
    res = await db.execute(
        select(StationMembership)
        .options(selectinload(StationMembership.user))
        .where(StationMembership.station_id == ctx.station.id)
    )
    members = res.scalars().all()
    return [
        StationMemberOut(
            membership_id=m.id,
            user_id=m.user.id,
            email=m.user.email,
            full_name=m.user.full_name,
            role=m.role,
            is_active=m.is_active and m.user.is_active,
            preferred_language=m.user.preferred_language,
        )
        for m in members
    ]


@router.post("/{station_id}/members", response_model=StationMemberOut, status_code=status.HTTP_201_CREATED)
async def add_station_member(
    payload: StationMemberAdd,
    ctx: StationContext = Depends(require_station_role(StationRole.STATION_ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> StationMemberOut:
    """Station Admin: add a non-admin user (RJ or Reviewer) to their own station."""
    if payload.role == StationRole.STATION_ADMIN and not ctx.user.is_platform_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Platform Admins can create or assign Station Admins",
        )

    email = payload.email.lower().strip()
    user_res = await db.execute(select(User).where(User.email == email))
    user = user_res.scalar_one_or_none()
    if not user:
        user = User(
            email=email,
            full_name=payload.full_name.strip(),
            password_hash=hash_password(payload.password),
            preferred_language=payload.preferred_language,
        )
        db.add(user)
        await db.flush()

    existing_mem = await db.execute(
        select(StationMembership).where(
            StationMembership.station_id == ctx.station.id,
            StationMembership.user_id == user.id,
        )
    )
    existing = existing_mem.scalar_one_or_none()
    if existing:
        if existing.is_active:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="User is already a station member")
        existing.is_active = True
        existing.role = payload.role
        membership = existing
    else:
        membership = StationMembership(user_id=user.id, station_id=ctx.station.id, role=payload.role)
        db.add(membership)
        await db.flush()

    db.add(
        AuditEvent(
            station_id=ctx.station.id,
            actor_user_id=ctx.user.id,
            action="station.member_added",
            resource_type="station_membership",
            resource_id=str(membership.id),
            details={"email": email, "role": payload.role.value},
        )
    )
    await db.commit()
    return StationMemberOut(
        membership_id=membership.id,
        user_id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=membership.role,
        is_active=membership.is_active,
        preferred_language=user.preferred_language,
    )


@router.patch("/{station_id}/members/{membership_id}", response_model=StationMemberOut)
async def update_station_member(
    membership_id: UUID,
    payload: StationMemberUpdate,
    ctx: StationContext = Depends(require_station_role(StationRole.STATION_ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> StationMemberOut:
    """Station Admin: update role or active status for non-admin users in their own station."""
    res = await db.execute(
        select(StationMembership)
        .options(selectinload(StationMembership.user))
        .where(
            StationMembership.id == membership_id,
            StationMembership.station_id == ctx.station.id,
        )
    )
    membership = res.scalar_one_or_none()
    if not membership:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Membership not found")

    if (
        membership.role == StationRole.STATION_ADMIN or payload.role == StationRole.STATION_ADMIN
    ) and not ctx.user.is_platform_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Platform Admins can modify Station Admin memberships",
        )

    if payload.role is not None:
        membership.role = payload.role
    if payload.is_active is not None:
        membership.is_active = payload.is_active
        if not payload.is_active:
            await revoke_all_user_sessions(db, membership.user_id)

    db.add(
        AuditEvent(
            station_id=ctx.station.id,
            actor_user_id=ctx.user.id,
            action="station.member_updated",
            resource_type="station_membership",
            resource_id=str(membership.id),
            details={"role": membership.role.value, "is_active": membership.is_active},
        )
    )
    await db.commit()
    return StationMemberOut(
        membership_id=membership.id,
        user_id=membership.user.id,
        email=membership.user.email,
        full_name=membership.user.full_name,
        role=membership.role,
        is_active=membership.is_active and membership.user.is_active,
        preferred_language=membership.user.preferred_language,
    )


@router.delete("/{station_id}/members/{membership_id}", status_code=status.HTTP_204_NO_CONTENT)
async def deactivate_station_member(
    membership_id: UUID,
    ctx: StationContext = Depends(require_station_role(StationRole.STATION_ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> None:
    """Station Admin: deactivate a non-admin station membership and revoke user sessions."""
    res = await db.execute(
        select(StationMembership).where(
            StationMembership.id == membership_id,
            StationMembership.station_id == ctx.station.id,
        )
    )
    membership = res.scalar_one_or_none()
    if not membership:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Membership not found")
    if membership.role == StationRole.STATION_ADMIN and not ctx.user.is_platform_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Platform Admins can deactivate Station Admins",
        )

    membership.is_active = False
    await revoke_all_user_sessions(db, membership.user_id)
    db.add(
        AuditEvent(
            station_id=ctx.station.id,
            actor_user_id=ctx.user.id,
            action="station.member_deactivated",
            resource_type="station_membership",
            resource_id=str(membership.id),
            details={"user_id": str(membership.user_id)},
        )
    )
    await db.commit()
