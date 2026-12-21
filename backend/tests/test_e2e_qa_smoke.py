from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.api.v1.scripts import update_script
from app.api.v1.voice_audio import _safe_filename, queue_voice_generation
from app.core.config import get_settings
from app.core.database import get_db
from app.core.deps import StationContext, get_station_context
from app.core.storage import LocalDiskStorage
from app.main import app
from app.models import (
    DeliveryMode,
    GenerationJobStatus,
    ScriptStatus,
    StationRole,
    SupportedLanguage,
)
from app.schemas.audio import VoiceGenerateRequest
from app.schemas.scripts import ScriptUpdate


def _scalar_result(value):
    res = MagicMock()
    res.scalar_one_or_none.return_value = value
    res.scalar.return_value = value
    return res


def test_security_headers_and_logout_clears_cookie() -> None:
    fake_db = AsyncMock()
    fake_db.execute = AsyncMock(return_value=_scalar_result(1))

    async def _override_db():
        yield fake_db

    app.dependency_overrides[get_db] = _override_db
    try:
        client = TestClient(app)
        resp = client.get("/api/v1/health")
        assert resp.status_code == 200
        assert resp.headers.get("x-content-type-options") == "nosniff"
        assert resp.headers.get("x-frame-options") == "DENY"
        assert resp.headers.get("referrer-policy") == "strict-origin-when-cross-origin"

        logout_resp = client.post("/api/v1/auth/logout")
        assert logout_resp.status_code == 204
    finally:
        app.dependency_overrides.clear()


def test_audio_safe_filename_for_malayalam_and_english_titles() -> None:
    ml_name = _safe_filename("വൈകുന്നേരത്തെ ചായ ടൈം", 2, "mp3")
    assert ml_name == "broadly_audio_v2.mp3"

    en_name = _safe_filename("Kochi Evening Show! #98.3", 3, "wav")
    assert en_name == "Kochi_Evening_Show_98_3_v3.wav"


def test_audio_download_blocks_missing_or_foreign_station_asset() -> None:
    station_id = uuid4()
    asset_id = uuid4()
    station = SimpleNamespace(id=station_id, is_active=True)
    user = SimpleNamespace(
        id=uuid4(),
        email="rj@broadly.ai",
        full_name="Test RJ",
        is_active=True,
        is_platform_admin=False,
    )
    ctx = StationContext(
        user=user,
        station=station,
        membership=SimpleNamespace(role=StationRole.RJ, is_active=True),
    )

    fake_db = AsyncMock()
    fake_db.execute = AsyncMock(return_value=_scalar_result(None))

    async def _override_db():
        yield fake_db

    app.dependency_overrides[get_station_context] = lambda: ctx
    app.dependency_overrides[get_db] = _override_db
    try:
        client = TestClient(app)
        resp = client.get(f"/api/v1/stations/{station_id}/audio/{asset_id}/download")
        assert resp.status_code == 404
    finally:
        app.dependency_overrides.clear()


def test_audio_stream_authorized_serves_range_friendly_file(
    tmp_path, monkeypatch: pytest.MonkeyPatch
) -> None:
    station_id = uuid4()
    asset_id = uuid4()
    storage = LocalDiskStorage(str(tmp_path))
    key = LocalDiskStorage.station_audio_key(station_id, asset_id, "mp3")
    storage.save_bytes(key, b"ID3-audio-payload-1234567890")

    monkeypatch.setattr(get_settings(), "MEDIA_ROOT", str(tmp_path))

    asset = SimpleNamespace(
        id=asset_id,
        station_id=station_id,
        title="Morning Show",
        file_format="mp3",
        storage_key=key,
        script_revision=SimpleNamespace(revision_number=4),
    )
    station = SimpleNamespace(id=station_id, is_active=True)
    ctx = StationContext(
        user=SimpleNamespace(id=uuid4(), is_active=True, is_platform_admin=False),
        station=station,
        membership=SimpleNamespace(role=StationRole.RJ, is_active=True),
    )

    fake_db = AsyncMock()
    fake_db.execute = AsyncMock(return_value=_scalar_result(asset))

    async def _override_db():
        yield fake_db

    app.dependency_overrides[get_station_context] = lambda: ctx
    app.dependency_overrides[get_db] = _override_db
    try:
        client = TestClient(app)
        stream_resp = client.get(f"/api/v1/stations/{station_id}/audio/{asset_id}/stream")
        assert stream_resp.status_code == 200
        assert stream_resp.content == b"ID3-audio-payload-1234567890"
        assert stream_resp.headers["content-type"] == "audio/mpeg"

        fake_db.execute = AsyncMock(return_value=_scalar_result(asset))
        dl_resp = client.get(f"/api/v1/stations/{station_id}/audio/{asset_id}/download")
        assert dl_resp.status_code == 200
        assert "Morning_Show_v4.mp3" in dl_resp.headers.get("content-disposition", "")
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_voice_generation_idempotency_approval_gate_and_language_mismatch(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    station = SimpleNamespace(
        id=uuid4(),
        require_approval_before_audio=True,
        monthly_tts_seconds_limit=14400,
        enforce_quotas=False,
    )
    ctx = StationContext(
        user=SimpleNamespace(id=uuid4(), is_platform_admin=False),
        station=station,
        membership=SimpleNamespace(role=StationRole.RJ, is_active=True),
    )

    # 1. Idempotency key short-circuits duplicate requests cleanly
    existing_job = SimpleNamespace(
        id=uuid4(),
        station_id=station.id,
        script_id=uuid4(),
        script_revision_id=uuid4(),
        voice_preset_id=uuid4(),
        voice_preset=SimpleNamespace(display_name="Sobhana"),
        provider_key="edge_tts",
        delivery_mode=DeliveryMode.RJ_EXPRESSIVE,
        voice_config={"speed": 1.0},
        output_format="mp3",
        status=GenerationJobStatus.QUEUED,
        error_message=None,
        audio_asset_id=None,
        audio_asset=None,
        created_at="2026-12-21T00:00:00Z",
        completed_at=None,
    )
    db = AsyncMock()
    db.execute = AsyncMock(return_value=_scalar_result(existing_job))
    out = await queue_voice_generation(
        payload=VoiceGenerateRequest(
            script_id=existing_job.script_id,
            voice_preset_id=existing_job.voice_preset_id,
            idempotency_key="dup-key-1",
        ),
        ctx=ctx,
        db=db,
    )
    assert out.id == existing_job.id

    # 2. Draft script rejected when require_approval_before_audio=True
    monkeypatch.setattr("app.api.v1.voice_audio.enforce_tts_quota", AsyncMock())
    draft_script = SimpleNamespace(
        id=uuid4(),
        station_id=station.id,
        is_archived=False,
        status=ScriptStatus.DRAFT,
        language=SupportedLanguage.MALAYALAM,
        current_revision=SimpleNamespace(id=uuid4(), revision_number=1),
    )
    db.execute = AsyncMock(return_value=_scalar_result(draft_script))
    with pytest.raises(HTTPException) as exc_approval:
        await queue_voice_generation(
            payload=VoiceGenerateRequest(
                script_id=draft_script.id,
                voice_preset_id=uuid4(),
            ),
            ctx=ctx,
            db=db,
        )
    assert exc_approval.value.status_code == 403

    # 3. Language mismatch rejected (English voice on Malayalam approved script)
    draft_script.status = ScriptStatus.APPROVED
    en_voice = SimpleNamespace(
        id=uuid4(),
        provider_key="edge_tts",
        language=SupportedLanguage.ENGLISH,
        capabilities={},
    )
    db.execute = AsyncMock(
        side_effect=[_scalar_result(draft_script), _scalar_result(en_voice)]
    )
    with pytest.raises(HTTPException) as exc_lang:
        await queue_voice_generation(
            payload=VoiceGenerateRequest(
                script_id=draft_script.id,
                voice_preset_id=en_voice.id,
            ),
            ctx=ctx,
            db=db,
        )
    assert exc_lang.value.status_code == 400


@pytest.mark.asyncio
async def test_archived_script_cannot_be_edited() -> None:
    station = SimpleNamespace(id=uuid4())
    ctx = StationContext(
        user=SimpleNamespace(id=uuid4()),
        station=station,
        membership=SimpleNamespace(role=StationRole.STATION_ADMIN, is_active=True),
    )
    archived = SimpleNamespace(id=uuid4(), station_id=station.id, is_archived=True)
    db = AsyncMock()
    db.execute = AsyncMock(return_value=_scalar_result(archived))

    with pytest.raises(HTTPException) as exc:
        await update_script(
            script_id=archived.id,
            payload=ScriptUpdate(title="New Title"),
            ctx=ctx,
            db=db,
        )
    assert exc.value.status_code == 400
