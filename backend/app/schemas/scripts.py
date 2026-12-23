from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field

from app.models import (
    RevisionReviewStatus,
    RevisionSourceType,
    ScriptContentType,
    ScriptStatus,
    SupportedLanguage,
)


class ProgramCreate(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    slug: str = Field(min_length=2, max_length=120, pattern=r"^[a-z0-9-]+$")
    description: str | None = None
    schedule_info: str | None = Field(default=None, max_length=160)
    default_language: SupportedLanguage = SupportedLanguage.MALAYALAM


class ProgramUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=160)
    description: str | None = None
    schedule_info: str | None = Field(default=None, max_length=160)
    default_language: SupportedLanguage | None = None
    is_active: bool | None = None


class ProgramOut(BaseModel):
    id: UUID
    station_id: UUID
    name: str
    slug: str
    description: str | None
    schedule_info: str | None
    default_language: SupportedLanguage
    is_active: bool
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class ScriptRevisionOut(BaseModel):
    id: UUID
    script_id: UUID
    revision_number: int
    content: str
    estimated_duration_seconds: int
    source_type: RevisionSourceType
    ai_model_used: str | None
    review_status: RevisionReviewStatus
    change_note: str | None
    created_by_id: UUID | None
    created_at: datetime

    model_config = {"from_attributes": True}


class ScriptCreate(BaseModel):
    title: str = Field(min_length=2, max_length=220)
    program_id: UUID | None = None
    language: SupportedLanguage = SupportedLanguage.MALAYALAM
    content_type: ScriptContentType = ScriptContentType.RJ_LINK
    topic: str | None = Field(default=None, max_length=240)
    target_duration_seconds: int | None = Field(default=None, ge=5, le=7200)
    content: str = Field(min_length=1)
    source_type: RevisionSourceType = RevisionSourceType.MANUAL
    ai_model_used: str | None = Field(default=None, max_length=120)


class ScriptUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=220)
    program_id: UUID | None = None
    language: SupportedLanguage | None = None
    content_type: ScriptContentType | None = None
    topic: str | None = Field(default=None, max_length=240)
    target_duration_seconds: int | None = Field(default=None, ge=5, le=7200)
    content: str | None = Field(default=None, min_length=1)
    source_type: RevisionSourceType | None = None
    ai_model_used: str | None = Field(default=None, max_length=120)
    change_note: str | None = Field(default=None, max_length=280)


class ScriptLatestAudioOut(BaseModel):
    id: UUID
    revision_number: int
    voice_name: str
    file_format: str
    file_size_bytes: int
    duration_seconds: float


class ScriptSummaryOut(BaseModel):
    id: UUID
    station_id: UUID
    program_id: UUID | None
    program_name: str | None
    title: str
    language: SupportedLanguage
    content_type: ScriptContentType
    topic: str | None
    target_duration_seconds: int | None
    status: ScriptStatus
    is_archived: bool
    current_revision_id: UUID | None
    current_revision_number: int
    estimated_duration_seconds: int
    created_by_id: UUID | None
    created_at: datetime
    updated_at: datetime
    latest_audio: ScriptLatestAudioOut | None = None


class ScriptDetailOut(ScriptSummaryOut):
    current_content: str
    revisions: list[ScriptRevisionOut]
