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
