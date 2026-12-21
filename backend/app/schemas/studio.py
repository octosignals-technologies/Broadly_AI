from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field

from app.models import ScriptContentType, SupportedLanguage


class PronunciationCreate(BaseModel):
    source_term: str = Field(min_length=1, max_length=160)
    spoken_replacement: str = Field(min_length=1, max_length=220)
    language: SupportedLanguage = SupportedLanguage.MALAYALAM
    notes: str | None = Field(default=None, max_length=280)


class PronunciationUpdate(BaseModel):
    spoken_replacement: str | None = Field(default=None, min_length=1, max_length=220)
    notes: str | None = Field(default=None, max_length=280)
    is_active: bool | None = None


class PronunciationOut(BaseModel):
    id: UUID
    station_id: UUID
    source_term: str
    spoken_replacement: str
    language: SupportedLanguage
    notes: str | None
    is_active: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class PronunciationPreviewRequest(BaseModel):
    language: SupportedLanguage = SupportedLanguage.MALAYALAM
    text: str = Field(min_length=1, max_length=8000)


class PronunciationPreviewResponse(BaseModel):
    original_text: str
    spoken_text: str
    replacements_applied: int


class ScriptTemplateCreate(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    language: SupportedLanguage = SupportedLanguage.MALAYALAM
    content_type: ScriptContentType = ScriptContentType.RJ_LINK
    default_duration_seconds: int = Field(default=30, ge=5, le=600)
    topic_hint: str | None = Field(default=None, max_length=220)
    template_text: str = Field(min_length=5, max_length=10000)


class ScriptTemplateOut(BaseModel):
    id: UUID
    station_id: UUID
    name: str
    language: SupportedLanguage
    content_type: ScriptContentType
    default_duration_seconds: int
    topic_hint: str | None
    template_text: str
    is_active: bool
    created_at: datetime

    model_config = {"from_attributes": True}
