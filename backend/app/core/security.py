import hashlib
import secrets
from datetime import UTC, datetime, timedelta
from uuid import UUID

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models import UserSession

_ph = PasswordHasher()


def hash_password(password: str) -> str:
    """Hash a plain-text password using Argon2id."""
    return _ph.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    """Verify a plain-text password against an Argon2id hash."""
    try:
        return _ph.verify(password_hash, password)
    except VerifyMismatchError:
        return False


def hash_session_token(token: str) -> str:
    """Hash opaque session token with SHA-256 before storing in PostgreSQL."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


async def create_session(db: AsyncSession, user_id: UUID) -> str:
    """Create a stateful session in PostgreSQL and return the opaque cookie token."""
    settings = get_settings()
    token = secrets.token_urlsafe(32)
    expires_at = datetime.now(UTC) + timedelta(seconds=settings.SESSION_TTL_SECONDS)

    db.add(
        UserSession(
            user_id=user_id,
            token_hash=hash_session_token(token),
            expires_at=expires_at,
        )
    )
    await db.flush()
    return token


async def get_session_user_id(db: AsyncSession, token: str) -> UUID | None:
    """Look up an active, unrevoked, unexpired session in PostgreSQL."""
    if not token:
        return None
    now = datetime.now(UTC)
    res = await db.execute(
        select(UserSession.user_id).where(
            UserSession.token_hash == hash_session_token(token),
            UserSession.revoked_at.is_(None),
            UserSession.expires_at > now,
        )
    )
    return res.scalar_one_or_none()


async def revoke_session(db: AsyncSession, token: str) -> None:
    """Invalidate a single session token immediately."""
    if not token:
        return
    await db.execute(
        update(UserSession)
        .where(
            UserSession.token_hash == hash_session_token(token),
            UserSession.revoked_at.is_(None),
        )
        .values(revoked_at=datetime.now(UTC))
    )
    await db.commit()


async def revoke_all_user_sessions(db: AsyncSession, user_id: UUID) -> int:
    """Immediately revoke every active session for a deactivated or updated user."""
    res = await db.execute(
        update(UserSession)
        .where(
            UserSession.user_id == user_id,
            UserSession.revoked_at.is_(None),
        )
        .values(revoked_at=datetime.now(UTC))
    )
    return int(res.rowcount or 0)
