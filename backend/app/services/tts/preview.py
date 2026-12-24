from collections import OrderedDict

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import VoicePreset
from app.services.tts.audio_tools import postprocess_broadcast_audio
from app.services.tts.base import TTSSynthesisInput
from app.services.tts.factory import resolve_tts_provider_from_db

SAMPLE_PREVIEW_TEXT: dict[str, str] = {
    "ml": "നമസ്കാരം! ഇത് ബ്രോഡ്‌ലി എഐ സ്റ്റുഡിയോയിലെ ശബ്ദ സാമ്പിൾ പ്രിവ്യൂ ആണ്.",
    "ta": "வணக்கம்! இது பிராட்லி ஏஐ ஸ்டுடியோவின் குரல் மாதிரி ஒலி முன்னோட்டம்.",
    "en": "Hello! You're listening to a live studio voice preview on Broadly AI.",
}

_PREVIEW_CACHE_MAX = 40
_PREVIEW_CACHE: OrderedDict[tuple[str, str, str, float, float], tuple[bytes, str]] = OrderedDict()


async def _fetch_elevenlabs_cdn_preview(voice: VoicePreset, api_key: str) -> bytes | None:
    """Use ElevenLabs' zero-credit voice preview_url (works even for free-tier library voices)."""
    caps = voice.capabilities or {}
    preview_url = str(caps.get("preview_url") or "").strip()

    async with httpx.AsyncClient(timeout=15.0) as client:
        if not preview_url and api_key:
            meta_res = await client.get(
                f"https://api.elevenlabs.io/v1/voices/{voice.voice_code}",
                headers={"xi-api-key": api_key},
            )
            if meta_res.is_success:
                preview_url = str(meta_res.json().get("preview_url") or "").strip()
        if not preview_url:
            return None
        audio_res = await client.get(preview_url)
        if audio_res.is_success and audio_res.content:
            return audio_res.content
    return None


async def synthesize_voice_preview(
    db: AsyncSession,
    voice: VoicePreset,
    *,
    language: str | None = None,
    delivery_mode: str = "rj_expressive",
    speed: float = 1.0,
    pitch: float = 0.0,
) -> tuple[bytes, str]:
    """Synthesize a short, cached sample greeting to audition a VoicePreset before generating."""
    target_lang = language if language in SAMPLE_PREVIEW_TEXT else voice.language.value
    if target_lang not in SAMPLE_PREVIEW_TEXT:
        target_lang = "en"

    caps = voice.capabilities or {}
    eff_speed = float(speed) if caps.get("supports_speed") else 1.0
    eff_pitch = float(pitch) if caps.get("supports_pitch") else 0.0
    cache_key = (
        str(voice.id),
        target_lang,
        delivery_mode,
        round(eff_speed, 2),
        round(eff_pitch, 1),
    )

    if cache_key in _PREVIEW_CACHE:
        _PREVIEW_CACHE.move_to_end(cache_key)
        return _PREVIEW_CACHE[cache_key]

    provider = await resolve_tts_provider_from_db(db, voice.provider_key)

    if voice.provider_key == "elevenlabs":
        cdn_bytes = await _fetch_elevenlabs_cdn_preview(voice, getattr(provider, "api_key", ""))
        if cdn_bytes:
            result = (cdn_bytes, "audio/mpeg")
            _PREVIEW_CACHE[cache_key] = result
            if len(_PREVIEW_CACHE) > _PREVIEW_CACHE_MAX:
                _PREVIEW_CACHE.popitem(last=False)
            return result

    tts_res = await provider.synthesize(
        TTSSynthesisInput(
            text=SAMPLE_PREVIEW_TEXT[target_lang],
            language=target_lang,
            voice_code=voice.voice_code,
            delivery_mode=delivery_mode,
            output_format="mp3",
            speed=eff_speed,
            pitch=eff_pitch,
            estimated_duration_seconds=4,
        )
    )
    polished_bytes, _ = await postprocess_broadcast_audio(
        tts_res.audio_bytes,
        tts_res.file_format,
        loudness_normalize=True,
        fade_ms=80,
        delivery_mode=delivery_mode,
    )
    media_type = "audio/wav" if tts_res.file_format == "wav" else "audio/mpeg"
    result = (polished_bytes, media_type)

    _PREVIEW_CACHE[cache_key] = result
    if len(_PREVIEW_CACHE) > _PREVIEW_CACHE_MAX:
        _PREVIEW_CACHE.popitem(last=False)
    return result
