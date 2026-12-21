from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.v1.scripts import get_script
from app.core.database import get_db
from app.core.deps import StationContext, get_station_context, require_station_role
from app.models import (
    AuditEvent,
    Notification,
    ReviewDecision,
    RevisionReviewStatus,
    Script,
    ScriptReview,
    ScriptStatus,
    StationMembership,
    StationRole,
    User,
)
from app.schemas.reviews import (
    NotificationOut,
    ReviewDecisionRequest,
    ReviewQueueItemOut,
    ReviewSubmitRequest,
    ScriptReviewOut,
)
from app.schemas.scripts import ScriptDetailOut

router = APIRouter(prefix="/stations/{station_id}", tags=["reviews"])


async def _notify_station_reviewers(
    db: AsyncSession,
    station_id: UUID,
    exclude_user_id: UUID,
    title: str,
    message: str,
    link_path: str,
) -> None:
    res = await db.execute(
        select(StationMembership.user_id).where(
            StationMembership.station_id == station_id,
            StationMembership.is_active.is_(True),
            StationMembership.role.in_([StationRole.STATION_ADMIN, StationRole.REVIEWER]),
        )
    )
    for recipient_id in set(res.scalars().all()):
        if recipient_id != exclude_user_id:
            db.add(
                Notification(
                    station_id=station_id,
                    user_id=recipient_id,
                    title=title,
                    message=message[:400],
                    link_path=link_path,
                )
            )


@router.post("/scripts/{script_id}/submit", response_model=ScriptDetailOut)
async def submit_script_for_review(
    script_id: UUID,
    payload: ReviewSubmitRequest,
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> ScriptDetailOut:
    """Submit a draft or revised script for editorial review."""
    res = await db.execute(
        select(Script)
        .options(selectinload(Script.current_revision))
        .where(Script.id == script_id, Script.station_id == ctx.station.id)
    )
    script = res.scalar_one_or_none()
    if not script or not script.current_revision:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Script not found")
    if script.is_archived:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Archived scripts cannot be submitted")
    if script.status not in {
        ScriptStatus.DRAFT,
        ScriptStatus.CHANGES_REQUESTED,
        ScriptStatus.REJECTED,
    }:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot submit script from status '{script.status.value}'",
        )

    script.status = ScriptStatus.SUBMITTED
    script.current_revision.review_status = RevisionReviewStatus.SUBMITTED

    db.add(
        ScriptReview(
            station_id=ctx.station.id,
            script_id=script.id,
            script_revision_id=script.current_revision.id,
            actor_user_id=ctx.user.id,
            decision=ReviewDecision.SUBMITTED,
            comment=payload.note.strip() if payload.note else None,
        )
    )
    db.add(
        AuditEvent(
            station_id=ctx.station.id,
            actor_user_id=ctx.user.id,
            action="script.submitted_for_review",
            resource_type="script",
            resource_id=str(script.id),
            details={"revision": script.current_revision.revision_number},
        )
    )
    await _notify_station_reviewers(
        db=db,
        station_id=ctx.station.id,
        exclude_user_id=ctx.user.id,
        title="Script submitted for review",
        message=f"{ctx.user.full_name} submitted '{script.title}' (v{script.current_revision.revision_number}).",
        link_path=f"/scripts/{script.id}",
    )
    await db.commit()
    return await get_script(script.id, ctx=ctx, db=db)


@router.post("/scripts/{script_id}/start-review", response_model=ScriptDetailOut)
async def mark_in_review(
    script_id: UUID,
    ctx: StationContext = Depends(require_station_role(StationRole.STATION_ADMIN, StationRole.REVIEWER)),
    db: AsyncSession = Depends(get_db),
) -> ScriptDetailOut:
    """Reviewer: mark a submitted script as actively in review."""
    res = await db.execute(
        select(Script)
        .options(selectinload(Script.current_revision))
        .where(Script.id == script_id, Script.station_id == ctx.station.id)
    )
    script = res.scalar_one_or_none()
    if not script or not script.current_revision:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Script not found")
    if script.status != ScriptStatus.SUBMITTED:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Only submitted scripts can enter review")

    script.status = ScriptStatus.IN_REVIEW
    script.current_revision.review_status = RevisionReviewStatus.IN_REVIEW
    await db.commit()
    return await get_script(script.id, ctx=ctx, db=db)


@router.post("/scripts/{script_id}/review", response_model=ScriptDetailOut)
async def review_script(
    script_id: UUID,
    payload: ReviewDecisionRequest,
    ctx: StationContext = Depends(require_station_role(StationRole.STATION_ADMIN, StationRole.REVIEWER)),
    db: AsyncSession = Depends(get_db),
) -> ScriptDetailOut:
    """Reviewer / Station Admin: approve, request changes, or reject the current revision."""
    res = await db.execute(
        select(Script)
        .options(selectinload(Script.current_revision))
        .where(Script.id == script_id, Script.station_id == ctx.station.id)
    )
    script = res.scalar_one_or_none()
    if not script or not script.current_revision:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Script not found")
    if script.is_archived:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Archived scripts cannot be reviewed")

    if script.status not in {
        ScriptStatus.DRAFT,
        ScriptStatus.SUBMITTED,
        ScriptStatus.IN_REVIEW,
        ScriptStatus.CHANGES_REQUESTED,
        ScriptStatus.REJECTED,
    }:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Script cannot be reviewed from status '{script.status.value}'",
        )

    author_id = script.current_revision.created_by_id or script.created_by_id
    is_admin_actor = (
        getattr(ctx.user, "is_platform_admin", False)
        or ctx.membership.role == StationRole.STATION_ADMIN
    )
    if (
        payload.decision == "approve"
        and not ctx.station.allow_self_approval
        and not is_admin_actor
        and author_id == ctx.user.id
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Station policy prohibits approving your own script",
        )

    comment = payload.comment.strip() if payload.comment else None
    if payload.decision in {"request_changes", "reject"} and not comment:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Feedback comment is required when requesting changes or rejecting",
        )

    if payload.decision == "approve":
        script.status = ScriptStatus.APPROVED
        script.current_revision.review_status = RevisionReviewStatus.APPROVED
        decision_enum = ReviewDecision.APPROVED
        notif_title = "Script approved"
        notif_msg = f"'{script.title}' (v{script.current_revision.revision_number}) was approved by {ctx.user.full_name}."
    elif payload.decision == "request_changes":
        script.status = ScriptStatus.CHANGES_REQUESTED
        script.current_revision.review_status = RevisionReviewStatus.CHANGES_REQUESTED
        decision_enum = ReviewDecision.CHANGES_REQUESTED
        notif_title = "Changes requested on script"
        notif_msg = f"{ctx.user.full_name} requested changes on '{script.title}': {comment}"
    else:
        script.status = ScriptStatus.REJECTED
        script.current_revision.review_status = RevisionReviewStatus.REJECTED
        decision_enum = ReviewDecision.REJECTED
        notif_title = "Script rejected"
        notif_msg = f"{ctx.user.full_name} rejected '{script.title}': {comment}"

    db.add(
        ScriptReview(
            station_id=ctx.station.id,
            script_id=script.id,
            script_revision_id=script.current_revision.id,
            actor_user_id=ctx.user.id,
            decision=decision_enum,
            comment=comment,
        )
    )
    db.add(
        AuditEvent(
            station_id=ctx.station.id,
            actor_user_id=ctx.user.id,
            action=f"script.{decision_enum.value}",
            resource_type="script",
            resource_id=str(script.id),
            details={"revision": script.current_revision.revision_number, "comment": comment},
        )
    )
    if author_id and author_id != ctx.user.id:
        db.add(
            Notification(
                station_id=ctx.station.id,
                user_id=author_id,
                title=notif_title,
                message=notif_msg[:400],
                link_path=f"/scripts/{script.id}",
            )
        )

    await db.commit()
    return await get_script(script.id, ctx=ctx, db=db)


@router.get("/scripts/{script_id}/reviews", response_model=list[ScriptReviewOut])
async def list_script_reviews(
    script_id: UUID,
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> list[ScriptReviewOut]:
    """List editorial review events and feedback for a station script."""
    res = await db.execute(
        select(ScriptReview)
        .options(selectinload(ScriptReview.actor), selectinload(ScriptReview.revision))
        .where(ScriptReview.script_id == script_id, ScriptReview.station_id == ctx.station.id)
        .order_by(ScriptReview.created_at.desc())
    )
    rows = res.scalars().all()
    return [
        ScriptReviewOut(
            id=r.id,
            script_id=r.script_id,
            script_revision_id=r.script_revision_id,
            revision_number=r.revision.revision_number if r.revision else 1,
            actor_user_id=r.actor_user_id,
            actor_name=r.actor.full_name if r.actor else None,
            decision=r.decision,
            comment=r.comment,
            created_at=r.created_at,
        )
        for r in rows
    ]


@router.get("/reviews/queue", response_model=list[ReviewQueueItemOut])
async def get_review_queue(
    ctx: StationContext = Depends(require_station_role(StationRole.STATION_ADMIN, StationRole.REVIEWER)),
    db: AsyncSession = Depends(get_db),
) -> list[ReviewQueueItemOut]:
    """List scripts awaiting or undergoing editorial review for this station."""
    res = await db.execute(
        select(Script)
        .options(selectinload(Script.current_revision))
        .where(
            Script.station_id == ctx.station.id,
            Script.is_archived.is_(False),
            Script.status.in_([ScriptStatus.SUBMITTED, ScriptStatus.IN_REVIEW]),
        )
        .order_by(Script.updated_at.asc())
    )
    scripts = res.scalars().all()
    author_ids = {s.created_by_id for s in scripts if s.created_by_id}
    authors: dict[UUID, str] = {}
    if author_ids:
        u_res = await db.execute(select(User.id, User.full_name).where(User.id.in_(author_ids)))
        authors = {uid: name for uid, name in u_res.all()}

    return [
        ReviewQueueItemOut(
            id=s.id,
            title=s.title,
            language=s.language,
            status=s.status,
            current_revision_number=s.current_revision.revision_number if s.current_revision else 1,
            estimated_duration_seconds=s.current_revision.estimated_duration_seconds if s.current_revision else 0,
            author_name=authors.get(s.created_by_id) if s.created_by_id else None,
            updated_at=s.updated_at,
        )
        for s in scripts
    ]


@router.get("/notifications", response_model=list[NotificationOut])
async def list_notifications(
    unread_only: bool = Query(default=False),
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> list[NotificationOut]:
    """List workflow notifications for the current user within the active station."""
    stmt = select(Notification).where(
        Notification.station_id == ctx.station.id,
        Notification.user_id == ctx.user.id,
    )
    if unread_only:
        stmt = stmt.where(Notification.is_read.is_(False))
    stmt = stmt.order_by(Notification.created_at.desc()).limit(30)
    res = await db.execute(stmt)
    return [NotificationOut.model_validate(n) for n in res.scalars().all()]


@router.post("/notifications/{notification_id}/read", status_code=status.HTTP_204_NO_CONTENT)
async def mark_notification_read(
    notification_id: UUID,
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> None:
    """Mark one station notification as read."""
    await db.execute(
        update(Notification)
        .where(
            Notification.id == notification_id,
            Notification.station_id == ctx.station.id,
            Notification.user_id == ctx.user.id,
        )
        .values(is_read=True)
    )
    await db.commit()


@router.post("/notifications/read-all", status_code=status.HTTP_204_NO_CONTENT)
async def mark_all_notifications_read(
    ctx: StationContext = Depends(get_station_context),
    db: AsyncSession = Depends(get_db),
) -> None:
    """Mark all station notifications for the current user as read."""
    await db.execute(
        update(Notification)
        .where(
            Notification.station_id == ctx.station.id,
            Notification.user_id == ctx.user.id,
            Notification.is_read.is_(False),
        )
        .values(is_read=True)
    )
    await db.commit()
