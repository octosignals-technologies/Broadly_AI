from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.crypto import decrypt_secret
from app.models import AIProviderConfig, ProviderCategory
from app.services.llm.base import LLMProvider
from app.services.llm.providers import (
    AnthropicLLMProvider,
    GeminiLLMProvider,
    MockLLMProvider,
    OpenAICompatibleLLMProvider,
)


def _build_provider(provider_key: str, api_key: str, model: str, base_url: str | None, timeout: float) -> LLMProvider | None:
    if provider_key == "gemini" and api_key:
        return GeminiLLMProvider(api_key=api_key, model=model, timeout=timeout)
    if provider_key == "anthropic" and api_key:
        return AnthropicLLMProvider(api_key=api_key, model=model, timeout=timeout)
    if provider_key == "openai" and (api_key or (base_url and base_url != "https://api.openai.com/v1")):
        return OpenAICompatibleLLMProvider(
            api_key=api_key,
            base_url=base_url or "https://api.openai.com/v1",
            model=model,
            timeout=timeout,
        )
    return None


def resolve_llm_provider() -> LLMProvider:
    """Resolve active LLM provider from static env Settings (sync fallback)."""
    settings = get_settings()
    choice = settings.LLM_PROVIDER.lower().strip()

    if choice == "gemini" or (choice == "auto" and settings.GEMINI_API_KEY):
        built = _build_provider("gemini", settings.GEMINI_API_KEY, settings.GEMINI_MODEL, None, settings.LLM_TIMEOUT_SECONDS)
        if built:
            return built

    if choice == "anthropic" or (choice == "auto" and settings.ANTHROPIC_API_KEY):
        built = _build_provider("anthropic", settings.ANTHROPIC_API_KEY, settings.ANTHROPIC_MODEL, None, settings.LLM_TIMEOUT_SECONDS)
        if built:
            return built

    if choice == "openai" or (choice == "auto" and settings.OPENAI_API_KEY):
        built = _build_provider("openai", settings.OPENAI_API_KEY, settings.OPENAI_MODEL, settings.OPENAI_BASE_URL, settings.LLM_TIMEOUT_SECONDS)
        if built:
            return built

    return MockLLMProvider()


async def resolve_llm_provider_from_db(db: AsyncSession) -> LLMProvider:
    """Resolve active LLM provider from Superadmin DB config first, then .env Settings, then Mock."""
    settings = get_settings()
    res = await db.execute(
        select(AIProviderConfig)
        .where(
            AIProviderConfig.category == ProviderCategory.LLM,
            AIProviderConfig.is_enabled.is_(True),
        )
        .order_by(AIProviderConfig.is_default.desc(), AIProviderConfig.updated_at.desc())
    )
    for cfg in res.scalars().all():
        secret = decrypt_secret(cfg.encrypted_api_key)
        built = _build_provider(
            cfg.provider_key,
            secret,
            cfg.model_name,
            cfg.base_url,
            settings.LLM_TIMEOUT_SECONDS,
        )
        if built:
            return built

    return resolve_llm_provider()
