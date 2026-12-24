import sys
from types import SimpleNamespace

import pytest

from app.services.tts import TTSSynthesisInput
from app.services.tts.providers import (
    EdgeTTSProvider,
    LaresTTSProvider,
    LocalStudioTTSProvider,
)


@pytest.mark.asyncio
async def test_local_studio_tts_synthesizes_playable_mp3() -> None:
    provider = LocalStudioTTSProvider()
    res = await provider.synthesize(
        TTSSynthesisInput(
            text="നമസ്കാരം കൊച്ചി!",
            language="ml",
            voice_code="ml-studio-preview",
            delivery_mode="rj_expressive",
            output_format="mp3",
            estimated_duration_seconds=3,
        )
    )
    assert res.provider_key == "local_studio"
    assert res.file_format == "mp3"
    assert len(res.audio_bytes) > 500


@pytest.mark.asyncio
async def test_edge_tts_provider_streams_audio_chunks(monkeypatch: pytest.MonkeyPatch) -> None:
    captured = {}

    class _FakeCommunicate:
        def __init__(self, text: str, voice: str, rate: str, pitch: str) -> None:
            captured["args"] = (text, voice, rate, pitch)

        async def stream(self):
            yield {"type": "audio", "data": b"ID3-fake-mp3-chunk-1"}
            yield {"type": "WordBoundary", "offset": 0}
            yield {"type": "audio", "data": b"-chunk-2"}

    monkeypatch.setitem(sys.modules, "edge_tts", SimpleNamespace(Communicate=_FakeCommunicate))

    provider = EdgeTTSProvider()
    res = await provider.synthesize(
        TTSSynthesisInput(
            text="നമസ്കാരം കൊച്ചി!",
            language="ml",
            voice_code="ml-IN-SobhanaNeural",
            delivery_mode="rj_expressive",
            output_format="mp3",
            speed=1.1,
            pitch=2.0,
            estimated_duration_seconds=3,
        )
    )
    assert res.provider_key == "edge_tts"
    assert res.file_format == "mp3"
    assert res.audio_bytes == b"ID3-fake-mp3-chunk-1-chunk-2"
    assert captured["args"] == ("നമസ്കാരം കൊച്ചി!", "ml-IN-SobhanaNeural", "+18%", "+18Hz")

    await provider.synthesize(
        TTSSynthesisInput(
            text="നമസ്കാരം കൊച്ചി!",
            language="ml",
            voice_code="ml-IN-SobhanaNeural",
            delivery_mode="standard_announcement",
            output_format="mp3",
            speed=1.0,
            pitch=0.0,
            estimated_duration_seconds=3,
        )
    )
    assert captured["args"] == ("നമസ്കാരം കൊച്ചി!", "ml-IN-SobhanaNeural", "-6%", "-5Hz")


@pytest.mark.asyncio
async def test_lares_tts_provider_sends_api_key_and_payload(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls = []

    class _FakeClient:
        def __init__(self, timeout: float, follow_redirects: bool = False) -> None:
            self.timeout = timeout
            self.follow_redirects = follow_redirects

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url: str, headers: dict, json: dict):
            calls.append((url, headers, json))
            return SimpleNamespace(status_code=200, content=b"RIFF-lares-wav-bytes", text="")

    monkeypatch.setattr("app.services.tts.providers.httpx.AsyncClient", _FakeClient)

    provider = LaresTTSProvider(
        api_key="Bearer lrs_test_key", base_url="https://34-93-197-121.sslip.io/"
    )
    res = await provider.synthesize(
        TTSSynthesisInput(
            text="Hello Kochi!",
            language="en",
            voice_code="c49ff855-c112-4eef-b524-9547bc3fcc9f",
            delivery_mode="rj_expressive",
            output_format="wav",
            speed=1.15,
            estimated_duration_seconds=3,
        )
    )
    assert res.provider_key == "lares"
    assert res.file_format == "wav"
    assert res.audio_bytes == b"RIFF-lares-wav-bytes"
    assert calls[0][0] == "https://34-93-197-121.sslip.io/tts"
    assert calls[0][1]["X-API-Key"] == "lrs_test_key"
    assert calls[0][1]["Authorization"] == "Bearer lrs_test_key"
    assert calls[0][2]["voice_id"] == "c49ff855-c112-4eef-b524-9547bc3fcc9f"
    assert calls[0][2]["speed"] == 1.23

    # Default voice omits voice_id override and standard announcement lowers effective speed
    await provider.synthesize(
        TTSSynthesisInput(
            text="നമസ്കാരം",
            language="ml",
            voice_code="default",
            delivery_mode="standard_announcement",
            output_format="mp3",
            speed=1.0,
            estimated_duration_seconds=2,
        )
    )
    assert "voice_id" not in calls[1][2]
    assert calls[1][2]["language"] == "ml"
    assert calls[1][2]["speed"] == 0.94


def test_bcp47_lang_mapping_includes_tamil() -> None:
    from app.services.tts.providers import _bcp47_lang

    assert _bcp47_lang("ml") == "ml-IN"
    assert _bcp47_lang("ta") == "ta-IN"
    assert _bcp47_lang("en") == "en-IN"


def test_build_tts_notification_handles_success_and_failure() -> None:
    from uuid import uuid4

    from app.worker.tasks import _build_tts_notification

    station_id = uuid4()
    user_id = uuid4()
    script_id = uuid4()
    job = SimpleNamespace(station_id=station_id, requested_by_id=user_id)
    script = SimpleNamespace(id=script_id, title="Morning Drive")
    voice = SimpleNamespace(display_name="Lares Studio")

    ok = _build_tts_notification(job, script, voice, succeeded=True, revision_number=2)
    assert ok is not None
    assert ok.title == "Audio ready"
    assert ok.link_path == f"/scripts/{script_id}"
    assert "v2" in ok.message

    fail = _build_tts_notification(job, script, voice, succeeded=False, error_detail="timeout")
    assert fail is not None
    assert fail.title == "Audio generation failed"
    assert fail.link_path == "/voice-studio"
    assert "timeout" in fail.message

    none_user = SimpleNamespace(station_id=station_id, requested_by_id=None)
    assert _build_tts_notification(none_user, script, voice, succeeded=True) is None


@pytest.mark.asyncio
async def test_sync_elevenlabs_voices_imports_new_account_voices(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from unittest.mock import AsyncMock, MagicMock

    import httpx

    from app.api.v1.admin import _sync_elevenlabs_voices
    from app.models import SupportedLanguage

    class FakeResp:
        def raise_for_status(self) -> None:
            return None

        def json(self) -> dict:
            return {
                "voices": [
                    {
                        "voice_id": "21m00Tcm4TlvDq8ikWAM",
                        "name": "Rachel",
                        "labels": {"gender": "female"},
                    },
                    {
                        "voice_id": "custom_el_voice_1",
                        "name": "Aria",
                        "labels": {"gender": "female", "accent": "indian", "use case": "narration"},
                    },
                ]
            }

    class FakeClient:
        async def __aenter__(self) -> "FakeClient":
            return self

        async def __aexit__(self, *args: object) -> None:
            return None

        async def get(self, url: str, **kwargs: object) -> FakeResp:
            assert url == "https://api.elevenlabs.io/v1/voices"
            assert kwargs["headers"]["xi-api-key"] == "sk_test"
            return FakeResp()

    monkeypatch.setattr(httpx, "AsyncClient", lambda timeout=15.0: FakeClient())

    existing_rachel = SimpleNamespace(
        voice_code="21m00Tcm4TlvDq8ikWAM",
        language=SupportedLanguage.ENGLISH,
        capabilities={},
    )
    scalars = MagicMock()
    scalars.all.return_value = [existing_rachel]
    res = MagicMock()
    res.scalars.return_value = scalars

    db = AsyncMock()
    db.execute = AsyncMock(return_value=res)
    db.add = MagicMock()

    added = await _sync_elevenlabs_voices(db, "sk_test")
    assert added == 1
    db.add.assert_called_once()
    preset = db.add.call_args[0][0]
    assert preset.provider_key == "elevenlabs"
    assert preset.voice_code == "custom_el_voice_1"
    assert preset.display_name == "Aria — ElevenLabs"


@pytest.mark.asyncio
async def test_synthesize_voice_preview_uses_cache_and_style(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from unittest.mock import AsyncMock
    from uuid import uuid4

    from app.models import SupportedLanguage
    from app.services.tts import preview as preview_mod
    from app.services.tts.base import TTSSynthesisResult

    calls = 0

    class FakeProvider:
        async def synthesize(self, req: TTSSynthesisInput) -> TTSSynthesisResult:
            nonlocal calls
            calls += 1
            assert req.output_format == "mp3"
            assert req.delivery_mode == "rj_expressive"
            return TTSSynthesisResult(
                audio_bytes=b"ID3-sample",
                file_format="mp3",
                provider_key="edge_tts",
                characters_billed=len(req.text),
            )

    async def fake_resolve(_db: object, _key: str) -> FakeProvider:
        return FakeProvider()

    async def fake_post(raw: bytes, fmt: str, **_kwargs: object) -> tuple[bytes, float]:
        assert fmt == "mp3"
        return raw + b"-polished", 2.0

    preview_mod._PREVIEW_CACHE.clear()
    monkeypatch.setattr(preview_mod, "resolve_tts_provider_from_db", fake_resolve)
    monkeypatch.setattr(preview_mod, "postprocess_broadcast_audio", fake_post)

    voice = SimpleNamespace(
        id=uuid4(),
        provider_key="edge_tts",
        voice_code="ml-IN-SobhanaNeural",
        language=SupportedLanguage.MALAYALAM,
        capabilities={"supports_speed": True, "supports_pitch": True},
    )
    db = AsyncMock()

    audio1, mime1 = await preview_mod.synthesize_voice_preview(db, voice, language="ml")
    audio2, mime2 = await preview_mod.synthesize_voice_preview(db, voice, language="ml")
    assert mime1 == "audio/mpeg" and mime2 == "audio/mpeg"
    assert audio1 == b"ID3-sample-polished"
    assert audio2 == audio1
    assert calls == 1
