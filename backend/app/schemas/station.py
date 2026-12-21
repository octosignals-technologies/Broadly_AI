from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, EmailStr, Field

from app.models import StationRole, SupportedLanguage


class StationCreate(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    slug: str = Field(min_length=2, max_length=100, pattern=r"^[a-z0-9-]+$")
    default_language: SupportedLanguage = SupportedLanguage.MALAYALAM
    require_approval_before_audio: bool = True
    allow_self_approval: bool = False


class StationUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=160)
    default_language: SupportedLanguage | None = None
    require_approval_before_audio: bool | None = None
    allow_self_approval: bool | None = None
    monthly_ai_requests_limit: int | None = Field(default=None, ge=10, le=100000)
    monthly_tts_seconds_limit: int | None = Field(default=None, ge=60, le=3600000)
    enforce_quotas: bool | None = None
    is_active: bool | None = None


class StationOut(BaseModel):
    id: UUID
    name: str
    slug: str
    default_language: SupportedLanguage
    require_approval_before_audio: bool
    allow_self_approval: bool
    monthly_ai_requests_limit: int = 500
    monthly_tts_seconds_limit: int = 14400
    enforce_quotas: bool = True
    is_active: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class StationMemberAdd(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=160)
    password: str = Field(min_length=8, max_length=128)
    role: StationRole = StationRole.RJ
    preferred_language: SupportedLanguage = SupportedLanguage.MALAYALAM


class StationMemberUpdate(BaseModel):
    role: StationRole | None = None
    is_active: bool | None = None


class StationMemberOut(BaseModel):
    membership_id: UUID
    user_id: UUID
    email: EmailStr
    full_name: str
    role: StationRole
    is_active: bool
    preferred_language: SupportedLanguage
