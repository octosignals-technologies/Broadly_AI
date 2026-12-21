from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.api.v1.reporting import _safe_filename_slug
from app.api.v1.stations import update_station
from app.core.database import get_db
from app.core.deps import StationContext, get_current_user, get_station_context
from app.core.quotas import enforce_ai_quota, enforce_tts_quota
from app.main import app
from app.models import StationRole, SupportedLanguage
from app.schemas.station import StationUpdate


def _scalar_result(value):
    result = MagicMock()
    result.scalar_one_or_none.return_value = value
    result.scalar.return_value = value
    return result


def test_safe_filename_slug_sanitizes_header_characters() -> None:
    assert _safe_filename_slug('Kochi FM ../../evil"name') == "kochi_fm_______evil_name"
    assert _safe_filename_slug("...") == "station"


@pytest.mark.asyncio
async def test_quota_enforcement_blocks_at_limit_and_respects_soft_mode(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    station = SimpleNamespace(
        id=uuid4(),
        enforce_quotas=True,
        monthly_ai_requests_limit=10,
        monthly_tts_seconds_limit=600,
    )
    monkeypatch.setattr(
        "app.core.quotas.get_monthly_usage_totals",
        AsyncMock(return_value=(10, 600)),
    )

    with pytest.raises(HTTPException) as ai_exc:
        await enforce_ai_quota(AsyncMock(), station)
    assert ai_exc.value.status_code == 429

    with pytest.raises(HTTPException) as tts_exc:
        await enforce_tts_quota(AsyncMock(), station)
    assert tts_exc.value.status_code == 429

    station.enforce_quotas = False
    await enforce_ai_quota(AsyncMock(), station)
    await enforce_tts_quota(AsyncMock(), station)


@pytest.mark.asyncio
async def test_station_admin_cannot_modify_quota_fields() -> None:
    station = SimpleNamespace(
        id=uuid4(),
        name="Kochi FM",
        slug="kochi-fm",
        default_language=SupportedLanguage.MALAYALAM,
        require_approval_before_audio=True,
        allow_self_approval=False,
        monthly_ai_requests_limit=500,
        monthly_tts_seconds_limit=14400,
        enforce_quotas=True,
        is_active=True,
    )
    user = SimpleNamespace(id=uuid4(), is_platform_admin=False)
    membership = SimpleNamespace(role=StationRole.STATION_ADMIN, is_active=True)
    ctx = StationContext(user=user, station=station, membership=membership)

    with pytest.raises(HTTPException) as exc:
        await update_station(
            payload=StationUpdate(monthly_ai_requests_limit=9999),
            ctx=ctx,
            db=AsyncMock(),
        )
    assert exc.value.status_code == 403


def test_cross_station_and_role_boundaries() -> None:
    station_b_id = uuid4()
    station_b = SimpleNamespace(id=station_b_id, is_active=True)
    rj_user = SimpleNamespace(
        id=uuid4(),
        email="rj@broadly.ai",
        full_name="Test RJ",
        is_active=True,
        is_platform_admin=False,
        preferred_language=SupportedLanguage.MALAYALAM,
    )

    fake_db = AsyncMock()
    # 1st query in get_station_context loads Station, 2nd loads StationMembership -> None (no access)
    fake_db.execute = AsyncMock(
        side_effect=[_scalar_result(station_b), _scalar_result(None)]
    )

    async def _override_db():
        yield fake_db

    app.dependency_overrides[get_current_user] = lambda: rj_user
    app.dependency_overrides[get_db] = _override_db

    try:
        client = TestClient(app)
        # Cross-tenant access attempt must return 403
        resp = client.get(f"/api/v1/stations/{station_b_id}/analytics")
        assert resp.status_code == 403
        assert "membership" in resp.json()["detail"].lower()

        # Platform-admin-only routes must reject non-platform-admin
        admin_resp = client.get("/api/v1/admin/analytics")
        assert admin_resp.status_code == 403

        # RJ attempting station-admin audit log must get 403 even with valid station context
        rj_ctx = StationContext(
            user=rj_user,
            station=station_b,
            membership=SimpleNamespace(role=StationRole.RJ, is_active=True),
        )
        app.dependency_overrides[get_station_context] = lambda: rj_ctx
        audit_resp = client.get(f"/api/v1/stations/{station_b_id}/audit-events")
        assert audit_resp.status_code == 403
    finally:
        app.dependency_overrides.clear()
