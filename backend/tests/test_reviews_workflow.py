from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

import pytest
from fastapi import HTTPException

from app.api.v1.reviews import review_script
from app.core.deps import StationContext
from app.models import ReviewDecision, ScriptStatus, StationRole
from app.schemas.reviews import ReviewDecisionRequest


def test_review_decision_enum_values() -> None:
    assert {d.value for d in ReviewDecision} == {
        "submitted",
        "approved",
        "changes_requested",
        "rejected",
    }
    assert ScriptStatus.REJECTED.value == "rejected"


@pytest.mark.asyncio
async def test_reviewer_can_approve_directly_from_draft(monkeypatch: pytest.MonkeyPatch) -> None:
    rev = SimpleNamespace(id=uuid4(), revision_number=1, created_by_id=uuid4(), review_status=None)
    script = SimpleNamespace(
        id=uuid4(),
        station_id=uuid4(),
        title="Morning News",
        is_archived=False,
        status=ScriptStatus.DRAFT,
        created_by_id=rev.created_by_id,
        current_revision=rev,
    )
    reviewer = SimpleNamespace(id=uuid4(), full_name="Station Reviewer", is_platform_admin=False)
    station = SimpleNamespace(id=script.station_id, allow_self_approval=False)
    ctx = StationContext(
        user=reviewer,
        station=station,
        membership=SimpleNamespace(role=StationRole.STATION_ADMIN, is_active=True),
    )

    res_mock = MagicMock()
    res_mock.scalar_one_or_none.return_value = script
    db = AsyncMock()
    db.execute = AsyncMock(return_value=res_mock)
    db.add = MagicMock()
    monkeypatch.setattr("app.api.v1.reviews.get_script", AsyncMock(return_value={"status": "approved"}))

    result = await review_script(
        script_id=script.id,
        payload=ReviewDecisionRequest(decision="approve"),
        ctx=ctx,
        db=db,
    )
    assert script.status == ScriptStatus.APPROVED
    assert result == {"status": "approved"}


@pytest.mark.asyncio
async def test_admin_can_self_approve_while_non_admin_is_restricted(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    author_id = uuid4()
    rev = SimpleNamespace(id=uuid4(), revision_number=1, created_by_id=author_id, review_status=None)
    script = SimpleNamespace(
        id=uuid4(),
        station_id=uuid4(),
        title="Admin Draft",
        is_archived=False,
        status=ScriptStatus.SUBMITTED,
        created_by_id=author_id,
        current_revision=rev,
    )
    station = SimpleNamespace(id=script.station_id, allow_self_approval=False)

    # Non-admin reviewer cannot approve their own script when allow_self_approval is False
    non_admin_ctx = StationContext(
        user=SimpleNamespace(id=author_id, full_name="RJ Reviewer", is_platform_admin=False),
        station=station,
        membership=SimpleNamespace(role=StationRole.REVIEWER, is_active=True),
    )
    res_mock = MagicMock()
    res_mock.scalar_one_or_none.return_value = script
    db = AsyncMock()
    db.execute = AsyncMock(return_value=res_mock)
    db.add = MagicMock()

    with pytest.raises(HTTPException) as exc:
        await review_script(
            script_id=script.id,
            payload=ReviewDecisionRequest(decision="approve"),
            ctx=non_admin_ctx,
            db=db,
        )
    assert exc.value.status_code == 403

    # Station Admin CAN approve their own script even when allow_self_approval is False
    admin_ctx = StationContext(
        user=SimpleNamespace(id=author_id, full_name="Station Admin", is_platform_admin=False),
        station=station,
        membership=SimpleNamespace(role=StationRole.STATION_ADMIN, is_active=True),
    )
    monkeypatch.setattr("app.api.v1.reviews.get_script", AsyncMock(return_value={"status": "approved"}))
    res = await review_script(
        script_id=script.id,
        payload=ReviewDecisionRequest(decision="approve"),
        ctx=admin_ctx,
        db=db,
    )
    assert script.status == ScriptStatus.APPROVED
    assert res == {"status": "approved"}
