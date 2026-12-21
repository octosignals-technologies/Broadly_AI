from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field

from app.models import SupportedLanguage


class StationQuotaUpdate(BaseModel):
    monthly_ai_requests_limit: int | None = Field(default=None, ge=10, le=100000)
    monthly_tts_seconds_limit: int | None = Field(default=None, ge=60, le=3600000)
    enforce_quotas: bool | None = None
    is_active: bool | None = None


class QuotaStatusOut(BaseModel):
    enforce_quotas: bool
    ai_requests_used_month: int
    monthly_ai_requests_limit: int
    tts_seconds_used_month: int
    monthly_tts_seconds_limit: int


class LanguageBreakdownOut(BaseModel):
    language: SupportedLanguage
    scripts_count: int
    audio_assets_count: int
    audio_duration_seconds: float
    ai_requests: int


class ProviderUsageBreakdownOut(BaseModel):
    provider: str
    operation_type: str
    calls: int
    failed_calls: int
    total_input_units: int
    total_output_units: int


class DailyUsagePointOut(BaseModel):
    day: str
    ai_requests: int
    tts_jobs: int
    tts_seconds: int


class VoiceUsageBreakdownOut(BaseModel):
    voice_preset_id: UUID | None = None
    voice_code: str
    voice_name: str
    provider_key: str
    language: SupportedLanguage
    jobs_succeeded: int
    jobs_failed: int
    audio_assets_count: int
    total_duration_seconds: float
    total_storage_bytes: int
    avg_generation_seconds: float | None = None


class ContentTypeBreakdownOut(BaseModel):
    content_type: str
    scripts_count: int
    approved_count: int


class FormatBreakdownOut(BaseModel):
    file_format: str
    assets_count: int
    total_duration_seconds: float
    total_storage_bytes: int


class DeliveryModeBreakdownOut(BaseModel):
    delivery_mode: str
    assets_count: int
    total_duration_seconds: float


class ContributorBreakdownOut(BaseModel):
    user_id: UUID | None = None
    user_name: str
    scripts_created: int
    ai_requests: int
    audio_generated: int
    audio_duration_seconds: float


class StationAnalyticsOut(BaseModel):
    station_id: UUID
    station_name: str
    window_days: int
    total_scripts: int
    approved_scripts: int
    ai_assisted_scripts: int = 0
    manual_scripts: int = 0
    total_audio_assets: int
    total_audio_duration_seconds: float
    total_storage_bytes: int
    ai_requests_in_window: int
    tts_jobs_succeeded_in_window: int
    tts_jobs_failed_in_window: int
    tts_success_rate: float = 100.0
    avg_tts_latency_seconds: float | None = None
    quota: QuotaStatusOut
    by_language: list[LanguageBreakdownOut]
    by_provider: list[ProviderUsageBreakdownOut]
    by_voice: list[VoiceUsageBreakdownOut] = []
    by_content_type: list[ContentTypeBreakdownOut] = []
    by_format: list[FormatBreakdownOut] = []
    by_delivery_mode: list[DeliveryModeBreakdownOut] = []
    top_contributors: list[ContributorBreakdownOut] = []
    daily_trend: list[DailyUsagePointOut]


class AuditEventOut(BaseModel):
    id: UUID
    station_id: UUID | None
    station_name: str | None = None
    actor_user_id: UUID | None
    actor_name: str | None = None
    actor_email: str | None = None
    action: str
    resource_type: str
    resource_id: str | None
    details: dict
    created_at: datetime


class PlatformStationSummaryOut(BaseModel):
    station_id: UUID
    station_name: str
    slug: str
    default_language: SupportedLanguage
    is_active: bool
    scripts_count: int
    audio_assets_count: int
    total_storage_bytes: int
    ai_requests_month: int
    monthly_ai_requests_limit: int
    tts_seconds_month: int
    monthly_tts_seconds_limit: int
    enforce_quotas: bool


class PlatformAnalyticsOut(BaseModel):
    window_days: int
    total_stations: int
    active_users: int
    total_scripts: int
    total_audio_assets: int
    total_audio_duration_seconds: float
    total_storage_bytes: int
    ai_requests_in_window: int
    tts_jobs_in_window: int
    stations: list[PlatformStationSummaryOut]
