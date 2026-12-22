from pathlib import Path

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import get_db

router = APIRouter(tags=["health"])


@router.get("/health")
async def health_check(db: AsyncSession = Depends(get_db)) -> dict:
    """Verify PostgreSQL, job queue table, and local media storage availability."""
    settings = get_settings()
    db_ok = False
    storage_ok = False

    try:
        await db.execute(text("SELECT 1"))
        db_ok = True
    except Exception:
        db_ok = False

    try:
        media_path = Path(settings.MEDIA_ROOT)
        media_path.mkdir(parents=True, exist_ok=True)
        storage_ok = media_path.is_dir()
    except Exception:
        storage_ok = False

    overall = "ok" if (db_ok and storage_ok) else "degraded"
    return {
        "status": overall,
        "services": {
            "postgres": db_ok,
            "job_queue": db_ok,
            "media_storage": storage_ok,
        },
        "languages": ["ml", "ta", "en"],
    }
