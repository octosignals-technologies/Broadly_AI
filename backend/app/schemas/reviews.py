from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

from app.models import ReviewDecision, ScriptStatus, SupportedLanguage


class ReviewSubmitRequest(BaseModel):
    note: str | None = Field(default=None, max_length=500)


class ReviewDecisionRequest(BaseModel):
    decision: Literal["approve", "request_changes", "reject"]
    comment: str | None = Field(default=None, max_length=2000)


class ScriptReviewOut(BaseModel):
    id: UUID
    script_id: UUID
    script_revision_id: UUID
    revision_number: int
    actor_user_id: UUID | None
    actor_name: str | None
    decision: ReviewDecision
    comment: str | None
    created_at: datetime


class ReviewQueueItemOut(BaseModel):
    id: UUID
    title: str
    language: SupportedLanguage
    status: ScriptStatus
    current_revision_number: int
    estimated_duration_seconds: int
    author_name: str | None
    updated_at: datetime


class NotificationOut(BaseModel):
    id: UUID
    title: str
    message: str
    link_path: str | None
    is_read: bool
    created_at: datetime

    model_config = {"from_attributes": True}
