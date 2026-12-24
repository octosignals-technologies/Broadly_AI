from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.crypto import decrypt_secret
from app.models import AIProviderConfig, ProviderCategory
from app.services.tts.base import TTSProvider
from app.services.tts.providers import (
    AzureSpeechTTSProvider,
    EdgeTTSProvider,
    ElevenLabsTTSProvider,
    GoogleCloudTTSProvider,
    LaresTTSProvider,
    LocalStudioTTSProvider,
    SarvamTTSProvider,
)


async def resolve_tts_provider_from_db(db: AsyncSession, provider_key: str) -> TTSProvider:
    """Resolve the requested TTS provider adapter using server-side decrypted credentials."""
    if provider_key == "local_studio":
        return LocalStudioTTSProvider()
    if provider_key == "edge_tts":
        return EdgeTTSProvider()

    settings = get_settings()
    res = await db.execute(
        select(AIProviderConfig).where(
            AIProviderConfig.provider_key == provider_key,
            AIProviderConfig.category == ProviderCategory.TTS,
        )
    )
    cfg = res.scalar_one_or_none()
    api_key = decrypt_secret(cfg.encrypted_api_key) if cfg else ""
    if (
        provider_key == "lares"
        and not api_key
        and settings.LARES_API_KEY.strip()
        and (cfg is None or cfg.is_enabled)
    ):
        api_key = settings.LARES_API_KEY.strip()
        base_url = cfg.base_url if cfg and cfg.base_url else settings.LARES_BASE_URL
        return LaresTTSProvider(api_key=api_key, base_url=base_url)

    if not cfg or not cfg.is_enabled:
        raise RuntimeError(
            f"TTS provider '{provider_key}' is not enabled in Superadmin Configurations."
        )
    if not api_key:
        raise RuntimeError(
            f"TTS provider '{provider_key}' does not have an API key configured."
        )

    if provider_key == "lares":
        return LaresTTSProvider(api_key=api_key, base_url=cfg.base_url)
    if provider_key == "sarvam":
        return SarvamTTSProvider(api_key=api_key, model=cfg.model_name, base_url=cfg.base_url)
    if provider_key == "elevenlabs":
        return ElevenLabsTTSProvider(api_key=api_key, model=cfg.model_name)
    if provider_key == "google_tts":
        return GoogleCloudTTSProvider(api_key=api_key)
    if provider_key == "azure_speech":
        return AzureSpeechTTSProvider(api_key=api_key, base_url=cfg.base_url)

    raise RuntimeError(f"Unsupported TTS provider: {provider_key}")
