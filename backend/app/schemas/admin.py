from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, EmailStr, Field

from app.models import ProviderCategory, StationRole, SupportedLanguage


class ProviderConfigOut(BaseModel):
    id: UUID
    provider_key: str
    display_name: str
    category: ProviderCategory
    model_name: str
    base_url: str | None
    has_api_key: bool
    masked_api_key: str | None
    is_enabled: bool
    is_default: bool
    updated_at: datetime


class ProviderConfigUpdate(BaseModel):
    model_name: str | None = Field(default=None, min_length=1, max_length=120)
    base_url: str | None = Field(default=None, max_length=300)
    api_key: str | None = Field(default=None, max_length=500)
    clear_api_key: bool = False
    is_enabled: bool | None = None
    is_default: bool | None = None


class AdminMembershipOut(BaseModel):
    membership_id: UUID
    station_id: UUID
    station_name: str
    role: StationRole
    is_active: bool


class AdminUserOut(BaseModel):
    id: UUID
    email: EmailStr
    full_name: str
    is_active: bool
    is_platform_admin: bool
    preferred_language: SupportedLanguage
    created_at: datetime
    memberships: list[AdminMembershipOut]


class AdminUserCreate(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=160)
    password: str = Field(min_length=8, max_length=128)
    preferred_language: SupportedLanguage = SupportedLanguage.MALAYALAM
    is_platform_admin: bool = False
    station_id: UUID | None = None
    role: StationRole = StationRole.RJ


class AdminUserUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=160)
    is_active: bool | None = None
    is_platform_admin: bool | None = None
    preferred_language: SupportedLanguage | None = None
    password: str | None = Field(default=None, min_length=8, max_length=128)


class AdminAssignStationRequest(BaseModel):
    station_id: UUID
    role: StationRole


class AdminVoicePresetOut(BaseModel):
    id: UUID
    provider_key: str
    voice_code: str
    display_name: str
    language: SupportedLanguage
    gender: str | None
    description: str | None
    capabilities: dict
    is_active: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class AdminVoicePresetCreate(BaseModel):
    provider_key: str = Field(min_length=2, max_length=64)
    voice_code: str = Field(min_length=1, max_length=120)
    display_name: str = Field(min_length=2, max_length=160)
    language: SupportedLanguage = SupportedLanguage.MALAYALAM
    gender: str | None = Field(default=None, max_length=32)
    description: str | None = Field(default=None, max_length=280)
    supports_speed: bool = True
    supports_pitch: bool = False


class AdminVoicePresetUpdate(BaseModel):
    provider_key: str | None = Field(default=None, min_length=2, max_length=64)
    voice_code: str | None = Field(default=None, min_length=1, max_length=120)
    display_name: str | None = Field(default=None, min_length=2, max_length=160)
    language: SupportedLanguage | None = None
    gender: str | None = Field(default=None, max_length=32)
    description: str | None = Field(default=None, max_length=280)
    supports_speed: bool | None = None
    supports_pitch: bool | None = None
    is_active: bool | None = None
