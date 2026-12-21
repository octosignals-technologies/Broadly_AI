from fastapi import APIRouter, Cookie, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import get_settings
from app.core.database import get_db
from app.core.deps import get_current_user
from app.core.security import create_session, revoke_session, verify_password
from app.models import AuditEvent, StationMembership, User
from app.schemas.auth import LoginRequest, StationMembershipSummary, UserProfile

router = APIRouter(prefix="/auth", tags=["auth"])
settings = get_settings()


async def _build_user_profile(db: AsyncSession, user: User) -> UserProfile:
    res = await db.execute(
        select(StationMembership)
        .options(selectinload(StationMembership.station))
        .where(StationMembership.user_id == user.id, StationMembership.is_active.is_(True))
    )
    memberships = [m for m in res.scalars().all() if m.station and m.station.is_active]
    stations = [
        StationMembershipSummary(
            station_id=m.station.id,
            station_name=m.station.name,
            station_slug=m.station.slug,
            default_language=m.station.default_language,
            role=m.role,
        )
        for m in memberships
    ]
    return UserProfile(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        is_platform_admin=user.is_platform_admin,
        preferred_language=user.preferred_language,
        stations=stations,
    )


@router.post("/login", response_model=UserProfile)
async def login(
    payload: LoginRequest,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> UserProfile:
    """Authenticate with email + password and issue an HttpOnly session cookie."""
    res = await db.execute(select(User).where(User.email == payload.email.lower().strip()))
    user = res.scalar_one_or_none()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is deactivated")

    token = await create_session(db, user.id)
    response.set_cookie(
        key=settings.SESSION_COOKIE_NAME,
        value=token,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        max_age=settings.SESSION_TTL_SECONDS,
        path="/",
    )

    db.add(
        AuditEvent(
            actor_user_id=user.id,
            action="auth.login",
            resource_type="user",
            resource_id=str(user.id),
            details={"email": user.email},
        )
    )
    await db.commit()
    return await _build_user_profile(db, user)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    response: Response,
    session_token: str | None = Cookie(default=None, alias=settings.SESSION_COOKIE_NAME),
    db: AsyncSession = Depends(get_db),
) -> None:
    """Revoke the current session in PostgreSQL and clear the cookie."""
    if session_token:
        await revoke_session(db, session_token)
    response.delete_cookie(key=settings.SESSION_COOKIE_NAME, path="/")


@router.get("/me", response_model=UserProfile)
async def get_me(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserProfile:
    """Return the authenticated user's profile and active station memberships."""
    return await _build_user_profile(db, user)
