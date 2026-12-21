import asyncio
import signal
from datetime import UTC, datetime, timedelta

import structlog
from sqlalchemy import select

from app.core.config import get_settings
from app.core.database import AsyncSessionLocal
from app.models import BackgroundJob, JobStatus
from app.worker.tasks import TASK_REGISTRY

logger = structlog.get_logger(__name__)


async def process_next_job() -> bool:
    """Claim one due pending job using FOR UPDATE SKIP LOCKED and execute it."""
    now = datetime.now(UTC)
    async with AsyncSessionLocal() as db:
        stmt = (
            select(BackgroundJob)
            .where(
                BackgroundJob.status == JobStatus.PENDING,
                BackgroundJob.run_after <= now,
            )
            .order_by(BackgroundJob.created_at.asc())
            .with_for_update(skip_locked=True)
            .limit(1)
        )
        res = await db.execute(stmt)
        job = res.scalar_one_or_none()
        if not job:
            return False

        job.status = JobStatus.RUNNING
        job.attempts += 1
        job.started_at = now
        await db.commit()

        handler = TASK_REGISTRY.get(job.task_name)
        if handler is None:
            job.status = JobStatus.FAILED
            job.error_message = f"Unknown task: {job.task_name}"
            job.finished_at = datetime.now(UTC)
            await db.commit()
            return True

        try:
            result = await handler(job.payload or {})
            job.status = JobStatus.SUCCEEDED
            job.result = result
            job.error_message = None
            job.finished_at = datetime.now(UTC)
        except Exception as exc:
            logger.exception("worker.job_failed", job_id=str(job.id), task_name=job.task_name)
            job.error_message = str(exc)[:1000]
            if job.attempts < job.max_attempts:
                backoff_seconds = 5 * (2 ** (job.attempts - 1))
                job.status = JobStatus.PENDING
                job.run_after = datetime.now(UTC) + timedelta(seconds=backoff_seconds)
            else:
                job.status = JobStatus.FAILED
                job.finished_at = datetime.now(UTC)

        await db.commit()
        return True


async def run_worker() -> None:
    """Continuously poll PostgreSQL background_jobs until shutdown signal."""
    settings = get_settings()
    stop_event = asyncio.Event()
    loop = asyncio.get_running_loop()

    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, stop_event.set)
        except NotImplementedError:
            pass

    logger.info("worker.started", poll_interval=settings.WORKER_POLL_INTERVAL_SECONDS)
    while not stop_event.is_set():
        processed = False
        try:
            processed = await process_next_job()
        except Exception:
            logger.exception("worker.poll_error")

        if not processed:
            try:
                await asyncio.wait_for(stop_event.wait(), timeout=settings.WORKER_POLL_INTERVAL_SECONDS)
            except TimeoutError:
                pass

    logger.info("worker.stopped")


if __name__ == "__main__":
    asyncio.run(run_worker())
