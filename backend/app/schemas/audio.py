from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

from app.models import DeliveryMode, GenerationJobStatus, SupportedLanguage


class VoicePresetOut(BaseModel):
    id: UUID
    provider_key: str
    voice_code: str
    display_name: str
    language: SupportedLanguage
    gender: str | None
    description: str | None
    delivery_modes: list[str]
    capabilities: dict
    is_configured: bool


class VoicePreviewRequest(BaseModel):
    language: SupportedLanguage | None = None
    delivery_mode: DeliveryMode = DeliveryMode.RJ_EXPRESSIVE
    speed: float = Field(default=1.0, ge=0.5, le=2.0)
    pitch: float = Field(default=0.0, ge=-10.0, le=10.0)


class VoiceGenerateRequest(BaseModel):
    script_id: UUID
    voice_preset_id: UUID
    delivery_mode: DeliveryMode = DeliveryMode.RJ_EXPRESSIVE
    output_format: Literal["mp3", "wav"] = "wav"
    speed: float = Field(default=1.0, ge=0.5, le=2.0)
    pitch: float = Field(default=0.0, ge=-10.0, le=10.0)
    style: str | None = Field(default=None, max_length=60)
    broadcast_normalize: bool = True
    fade_ms: int = Field(default=150, ge=0, le=1000)
    idempotency_key: str | None = Field(default=None, max_length=160)


class AudioAssetOut(BaseModel):
    id: UUID
    station_id: UUID
    script_id: UUID
    script_revision_id: UUID
    revision_number: int
    generation_job_id: UUID | None
    title: str
    voice_name: str
    provider_key: str
    language: SupportedLanguage
    delivery_mode: DeliveryMode
    voice_config: dict
    file_format: str
    file_size_bytes: int
    duration_seconds: float
    is_archived: bool
    created_at: datetime


class GenerationJobOut(BaseModel):
    id: UUID
    station_id: UUID
    script_id: UUID
    script_revision_id: UUID
    voice_preset_id: UUID
    voice_name: str
    provider_key: str
    delivery_mode: DeliveryMode
    voice_config: dict
    output_format: str
    status: GenerationJobStatus
    error_message: str | None
    audio_asset_id: UUID | None
    audio_asset: AudioAssetOut | None = None
    created_at: datetime
    completed_at: datetime | None
