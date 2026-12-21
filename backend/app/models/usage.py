import enum
from datetime import UTC, datetime
from uuid import UUID, uuid4

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy import Enum as SAEnum
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.models.core import SupportedLanguage


def utc_now() -> datetime:
    return datetime.now(UTC)


class UsageOperationType(enum.StrEnum):
    SCRIPT_GENERATE = "script_generate"
    SCRIPT_TRANSFORM = "script_transform"
    TTS_GENERATE = "tts_generate"


class UsageStatus(enum.StrEnum):
    SUCCEEDED = "succeeded"
    FAILED = "failed"


class UsageRecord(Base):
    """Tracks station-scoped AI and TTS provider consumption for quotas and billing."""

    __tablename__ = "usage_records"

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    station_id: Mapped[UUID] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("stations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id: Mapped[UUID | None] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    operation_type: Mapped[UsageOperationType] = mapped_column(
        SAEnum(UsageOperationType, name="usage_operation_type", values_callable=lambda e: [m.value for m in e]),
        nullable=False,
        index=True,
    )
    provider: Mapped[str] = mapped_column(String(80), nullable=False)
    model: Mapped[str] = mapped_column(String(120), nullable=False)
    language: Mapped[SupportedLanguage] = mapped_column(
        SAEnum(SupportedLanguage, name="supported_language", create_type=False, values_callable=lambda e: [m.value for m in e]),
        nullable=False,
    )
    input_units: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    output_units: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    status: Mapped[UsageStatus] = mapped_column(
        SAEnum(UsageStatus, name="usage_status", values_callable=lambda e: [m.value for m in e]),
        default=UsageStatus.SUCCEEDED,
        nullable=False,
    )
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    metadata_json: Mapped[dict] = mapped_column(JSONB, default=dict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, server_default=func.now(), index=True)
