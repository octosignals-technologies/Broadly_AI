import json
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application configuration loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "Broadly AI API"
    ENVIRONMENT: str = "development"
    DEBUG: bool = True
    API_V1_PREFIX: str = "/api/v1"

    SECRET_KEY: str = "change-me-in-production-use-long-random-string"
    SESSION_COOKIE_NAME: str = "broadly_session"
    SESSION_TTL_SECONDS: int = 60 * 60 * 24 * 7  # 7 days
    COOKIE_SECURE: bool = False
    COOKIE_SAMESITE: str = "lax"

    DATABASE_URL: str = "postgresql+asyncpg://broadly:broadly@postgres:5432/broadly"
    WORKER_POLL_INTERVAL_SECONDS: float = 1.5

    MEDIA_ROOT: str = "/data/media"
    CORS_ORIGINS: str = "http://localhost:5173,http://localhost:3000"

    # LLM Provider Configuration (server-side secrets only; never exposed to browser)
    # Supported: "auto" (uses configured key or mock), "gemini", "openai", "anthropic", "mock"
    LLM_PROVIDER: str = "auto"
    LLM_TIMEOUT_SECONDS: float = 45.0
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-2.5-flash"
    OPENAI_API_KEY: str = ""
    OPENAI_BASE_URL: str = "https://api.openai.com/v1"
    OPENAI_MODEL: str = "gpt-4o-mini"
    ANTHROPIC_API_KEY: str = ""
    ANTHROPIC_MODEL: str = "claude-3-5-sonnet-latest"
    LARES_API_KEY: str = ""
    LARES_BASE_URL: str = "https://34-93-197-121.sslip.io"

    SEED_DEMO_DATA: bool = True
    ADMIN_EMAIL: str = "admin@broadly.ai"
    ADMIN_PASSWORD: str = "BroadlyAdmin!2026"

    @property
    def cors_origins_list(self) -> list[str]:
        raw = self.CORS_ORIGINS.strip()
        if not raw:
            return ["http://localhost:5173"]
        if raw.startswith("["):
            parsed = json.loads(raw)
            return [str(v).strip() for v in parsed if str(v).strip()]
        return [origin.strip() for origin in raw.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
