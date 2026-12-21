from collections.abc import Callable
from dataclasses import dataclass
from uuid import UUID

from fastapi import Cookie, Depends, Header, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import get_session_user_id
from app.models import Station, StationMembership, StationRole, User

settings = get_settings()


@dataclass(frozen=True)
class StationContext:
    user: User
    station: Station
    membership: StationMembership


async def get_current_user(
    session_token: str | None = Cookie(default=None, alias=settings.SESSION_COOKIE_NAME),
    db: AsyncSession = Depends(get_db),
) -> User:
    """Resolve authenticated, active user from the PostgreSQL-backed session cookie."""
    if not session_token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")

    user_id = await get_session_user_id(db, session_token)
    if not user_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired session")

    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Account is inactive")
    return user


async def require_platform_admin(user: User = Depends(get_current_user)) -> User:
    """Ensure the authenticated user has platform administrator privileges."""
    if not user.is_platform_admin:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Platform admin access required")
    return user


async def get_station_context(
    station_id: UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> StationContext:
    """Enforce active station + active station membership on every tenant-scoped endpoint."""
    station_res = await db.execute(select(Station).where(Station.id == station_id, Station.is_active.is_(True)))
    station = station_res.scalar_one_or_none()
    if not station:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Station not found or inactive")

    mem_res = await db.execute(
        select(StationMembership).where(
            StationMembership.station_id == station_id,
            StationMembership.user_id == user.id,
            StationMembership.is_active.is_(True),
        )
    )
    membership = mem_res.scalar_one_or_none()
    if not membership:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Station membership required")

    return StationContext(user=user, station=station, membership=membership)


def require_station_role(*allowed_roles: StationRole) -> Callable[..., StationContext]:
    """Dependency factory requiring one of the permitted station roles."""

    async def _guard(ctx: StationContext = Depends(get_station_context)) -> StationContext:
        if ctx.membership.role not in allowed_roles:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient station role permissions")
        return ctx

    return _guard


async def get_optional_active_station_header(
    x_station_id: UUID | None = Header(default=None, alias="X-Station-Id"),
) -> UUID | None:
    return x_station_id
