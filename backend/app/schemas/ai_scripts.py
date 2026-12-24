from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

from app.models import ScriptContentType, SupportedLanguage, UsageOperationType, UsageStatus


class AIProviderInfoOut(BaseModel):
    configured: bool
    is_mock_fallback: bool
    supported_languages: list[str]


class AIScriptGenerateRequest(BaseModel):
    program_id: UUID | None = None
    language: SupportedLanguage = SupportedLanguage.MALAYALAM
    content_type: ScriptContentType = ScriptContentType.RJ_LINK
    topic: str = Field(min_length=3, max_length=240)
    target_duration_seconds: int = Field(default=30, ge=10, le=600)
    tone: str = Field(default="warm_conversational", min_length=2, max_length=80)
    audience: str | None = Field(default=None, max_length=160)
    key_points: str | None = Field(default=None, max_length=2000)
    preserve_phrases: str | None = Field(default=None, max_length=600)
    reference_material: str | None = Field(default=None, max_length=4000)
    variations: int = Field(default=1, ge=1, le=5)
    generation_mode: Literal["variations", "continuous"] = "variations"


class AIDraftOption(BaseModel):
    index: int
    content: str
    estimated_duration_seconds: int


class AIScriptGenerateResponse(BaseModel):
    is_draft: bool = True
    is_mock_fallback: bool = False
    requires_factual_verification: bool
    generation_mode: Literal["variations", "continuous"] = "variations"
    drafts: list[AIDraftOption]


TransformAction = Literal[
    "rewrite",
    "conversational",
    "simplify",
    "shorten",
    "expand",
    "translate",
    "alt_openings_closings",
]


class AIScriptTransformRequest(BaseModel):
    action: TransformAction
    source_text: str | None = None
    target_language: SupportedLanguage | None = None
    target_duration_seconds: int | None = Field(default=None, ge=10, le=600)
    instructions: str | None = Field(default=None, max_length=500)


class AIScriptTransformResponse(BaseModel):
    action: TransformAction
    is_draft: bool = True
    is_mock_fallback: bool = False
    content: str
    estimated_duration_seconds: int


class UsageRecordOut(BaseModel):
    id: UUID
    operation_type: UsageOperationType
    provider: str
    model: str
    language: SupportedLanguage
    input_units: int
    output_units: int
    status: UsageStatus
    error_message: str | None
    created_at: datetime

    model_config = {"from_attributes": True}
