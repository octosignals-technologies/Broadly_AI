from datetime import UTC, datetime
from uuid import UUID, uuid4

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy import Enum as SAEnum
from sqlalchemy.dialects.postgresql import UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.models.core import SupportedLanguage
from app.models.scripts import ScriptContentType


def utc_now() -> datetime:
    return datetime.now(UTC)


class PronunciationEntry(Base):
    """Station-scoped pronunciation override applied cleanly before TTS synthesis."""

    __tablename__ = "pronunciation_entries"
    __table_args__ = (
        UniqueConstraint("station_id", "source_term", "language", name="uq_station_pronunciation_term"),
    )

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    station_id: Mapped[UUID] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("stations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    source_term: Mapped[str] = mapped_column(String(160), nullable=False)
    spoken_replacement: Mapped[str] = mapped_column(String(220), nullable=False)
    language: Mapped[SupportedLanguage] = mapped_column(
        SAEnum(SupportedLanguage, name="supported_language", create_type=False, values_callable=lambda e: [m.value for m in e]),
        default=SupportedLanguage.MALAYALAM,
        nullable=False,
    )
    notes: Mapped[str | None] = mapped_column(String(280), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_by_id: Mapped[UUID | None] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, server_default=func.now())


class ScriptTemplate(Base):
    """Reusable radio script template scoped to a station."""

    __tablename__ = "script_templates"

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    station_id: Mapped[UUID] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("stations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    language: Mapped[SupportedLanguage] = mapped_column(
        SAEnum(SupportedLanguage, name="supported_language", create_type=False, values_callable=lambda e: [m.value for m in e]),
        default=SupportedLanguage.MALAYALAM,
        nullable=False,
    )
    content_type: Mapped[ScriptContentType] = mapped_column(
        SAEnum(ScriptContentType, name="script_content_type", create_type=False, values_callable=lambda e: [m.value for m in e]),
        default=ScriptContentType.RJ_LINK,
        nullable=False,
    )
    default_duration_seconds: Mapped[int] = mapped_column(Integer, default=30, nullable=False)
    topic_hint: Mapped[str | None] = mapped_column(String(220), nullable=True)
    template_text: Mapped[str] = mapped_column(Text, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_by_id: Mapped[UUID | None] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, server_default=func.now())
