from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

import pytest
from fastapi import HTTPException

from app.api.v1.admin import create_voice_preset_as_superadmin
from app.core.malayalam import apply_pronunciation_dictionary
from app.models import SupportedLanguage
from app.schemas.admin import AdminVoicePresetCreate
from app.services.tts.audio_tools import (
    postprocess_broadcast_audio,
    synthesize_studio_fallback_audio,
)


def test_pronunciation_dictionary_applies_longest_term_and_word_boundaries() -> None:
    rules = [
        ("Kochi", "കൊച്ചി"),
        ("Kochi Metro", "കൊച്ചി മെട്രോ"),
        ("Vyttila", "വൈറ്റില"),
    ]
    sample = "Welcome to kochi metro near Vyttila Hub! Non-word kochie stays untouched."
    spoken = apply_pronunciation_dictionary(sample, rules)
    assert "കൊച്ചി മെട്രോ" in spoken
    assert "വൈറ്റില" in spoken
    assert "kochie" in spoken


@pytest.mark.asyncio
async def test_broadcast_audio_postprocessing_preserves_valid_mp3() -> None:
    raw = await synthesize_studio_fallback_audio(duration_seconds=3, target_format="mp3")
    polished, duration = await postprocess_broadcast_audio(
        raw, "mp3", loudness_normalize=True, fade_ms=150
    )
    assert len(polished) > 500
    assert duration >= 2.5


@pytest.mark.asyncio
async def test_admin_duplicate_voice_preset_returns_conflict() -> None:
    existing_res = MagicMock()
    existing_res.scalar_one_or_none.return_value = uuid4()
    db = AsyncMock()
    db.execute = AsyncMock(return_value=existing_res)
    admin = SimpleNamespace(id=uuid4())

    with pytest.raises(HTTPException) as exc:
        await create_voice_preset_as_superadmin(
            payload=AdminVoicePresetCreate(
                provider_key="sarvam",
                voice_code="meera",
                display_name="Meera Copy",
                language=SupportedLanguage.MALAYALAM,
            ),
            admin=admin,
            db=db,
        )
    assert exc.value.status_code == 409


@pytest.mark.asyncio
async def test_latest_audio_map_picks_most_recent_asset_per_script() -> None:
    from datetime import UTC, datetime

    from app.api.v1.scripts import _latest_audio_map

    sid_with_audio = uuid4()
    sid_without = uuid4()
    station_id = uuid4()
    newest_id = uuid4()

    newest = SimpleNamespace(
        id=newest_id,
        script_id=sid_with_audio,
        script_revision=SimpleNamespace(revision_number=2),
        voice_name="Lares Studio",
        file_format="mp3",
        file_size_bytes=42000,
        duration_seconds=14.5,
        created_at=datetime.now(UTC),
    )
    older = SimpleNamespace(
        id=uuid4(),
        script_id=sid_with_audio,
        script_revision=SimpleNamespace(revision_number=1),
        voice_name="Old Voice",
        file_format="wav",
        file_size_bytes=99000,
        duration_seconds=12.0,
        created_at=datetime.now(UTC),
    )

    scalars = MagicMock()
    scalars.all.return_value = [newest, older]
    exec_res = MagicMock()
    exec_res.scalars.return_value = scalars

    db = AsyncMock()
    db.execute = AsyncMock(return_value=exec_res)

    result = await _latest_audio_map(db, station_id, [sid_with_audio, sid_without])
    assert sid_without not in result
    assert result[sid_with_audio].id == newest_id
    assert result[sid_with_audio].revision_number == 2
    assert result[sid_with_audio].voice_name == "Lares Studio"


def test_restored_status_for_script_prefers_audio_then_revision_state() -> None:
    from app.api.v1.scripts import _restored_status_for_script
    from app.models import RevisionReviewStatus, ScriptStatus

    script_approved = SimpleNamespace(
        current_revision=SimpleNamespace(review_status=RevisionReviewStatus.APPROVED)
    )
    script_submitted = SimpleNamespace(
        current_revision=SimpleNamespace(review_status=RevisionReviewStatus.SUBMITTED)
    )
    script_draft = SimpleNamespace(
        current_revision=SimpleNamespace(review_status=RevisionReviewStatus.DRAFT)
    )

    assert _restored_status_for_script(script_approved, has_audio=True) == ScriptStatus.AUDIO_GENERATED
    assert _restored_status_for_script(script_approved, has_audio=False) == ScriptStatus.APPROVED
    assert _restored_status_for_script(script_submitted, has_audio=False) == ScriptStatus.SUBMITTED
    assert _restored_status_for_script(script_draft, has_audio=False) == ScriptStatus.DRAFT


@pytest.mark.asyncio
async def test_admin_update_voice_preset_rejects_duplicate_code() -> None:
    from datetime import UTC, datetime

    from app.api.v1.admin import update_voice_preset_as_superadmin
    from app.schemas.admin import AdminVoicePresetUpdate

    voice_id = uuid4()
    preset = SimpleNamespace(
        id=voice_id,
        provider_key="lares",
        voice_code="default",
        display_name="Lares Studio",
        language=SupportedLanguage.MALAYALAM,
        gender="Female",
        description=None,
        capabilities={"supports_speed": True, "supports_pitch": False},
        is_active=True,
        created_at=datetime.now(UTC),
    )

    preset_res = MagicMock()
    preset_res.scalar_one_or_none.return_value = preset
    dup_res = MagicMock()
    dup_res.scalar_one_or_none.return_value = uuid4()

    db = AsyncMock()
    db.execute = AsyncMock(side_effect=[preset_res, dup_res])
    admin = SimpleNamespace(id=uuid4())

    with pytest.raises(HTTPException) as exc:
        await update_voice_preset_as_superadmin(
            voice_id=voice_id,
            payload=AdminVoicePresetUpdate(voice_code="taken-code"),
            admin=admin,
            db=db,
        )
    assert exc.value.status_code == 409
