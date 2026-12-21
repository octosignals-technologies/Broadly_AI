import enum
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
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.core import SupportedLanguage


def utc_now() -> datetime:
    return datetime.now(UTC)


class ScriptContentType(enum.StrEnum):
    RJ_LINK = "rj_link"
    MORNING_EVENING_SHOW = "morning_evening_show"
    NEWS_SUMMARY = "news_summary"
    TRAFFIC_WEATHER = "traffic_weather"
    EVENT_ANNOUNCEMENT = "event_announcement"
    PROMO_AD = "promo_ad"
    STATION_ID_INTRO = "station_id_intro"
    INTERVIEW_PROMPT = "interview_prompt"
    PSA = "psa"


class ScriptStatus(enum.StrEnum):
    DRAFT = "draft"
    SUBMITTED = "submitted"
    IN_REVIEW = "in_review"
    CHANGES_REQUESTED = "changes_requested"
    APPROVED = "approved"
    REJECTED = "rejected"
    AUDIO_GENERATED = "audio_generated"
    ARCHIVED = "archived"


class RevisionSourceType(enum.StrEnum):
    MANUAL = "manual"
    PASTED = "pasted"
    AI_DRAFT = "ai_draft"


class RevisionReviewStatus(enum.StrEnum):
    DRAFT = "draft"
    SUBMITTED = "submitted"
    IN_REVIEW = "in_review"
    CHANGES_REQUESTED = "changes_requested"
    APPROVED = "approved"
    REJECTED = "rejected"


class Program(Base):
    __tablename__ = "programs"
    __table_args__ = (UniqueConstraint("station_id", "slug", name="uq_program_station_slug"),)

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    station_id: Mapped[UUID] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("stations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    slug: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    schedule_info: Mapped[str | None] = mapped_column(String(160), nullable=True)
    default_language: Mapped[SupportedLanguage] = mapped_column(
        SAEnum(SupportedLanguage, name="supported_language", create_type=False, values_callable=lambda e: [m.value for m in e]),
        default=SupportedLanguage.MALAYALAM,
        nullable=False,
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_by_id: Mapped[UUID | None] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, onupdate=utc_now, server_default=func.now()
    )

    scripts: Mapped[list["Script"]] = relationship(back_populates="program")


class Script(Base):
    __tablename__ = "scripts"

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    station_id: Mapped[UUID] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("stations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    program_id: Mapped[UUID | None] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("programs.id", ondelete="SET NULL"), nullable=True, index=True
    )
    title: Mapped[str] = mapped_column(String(220), nullable=False)
    language: Mapped[SupportedLanguage] = mapped_column(
        SAEnum(SupportedLanguage, name="supported_language", create_type=False, values_callable=lambda e: [m.value for m in e]),
        default=SupportedLanguage.MALAYALAM,
        nullable=False,
        index=True,
    )
    content_type: Mapped[ScriptContentType] = mapped_column(
        SAEnum(ScriptContentType, name="script_content_type", values_callable=lambda e: [m.value for m in e]),
        default=ScriptContentType.RJ_LINK,
        nullable=False,
    )
    topic: Mapped[str | None] = mapped_column(String(240), nullable=True)
    target_duration_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    status: Mapped[ScriptStatus] = mapped_column(
        SAEnum(ScriptStatus, name="script_status", values_callable=lambda e: [m.value for m in e]),
        default=ScriptStatus.DRAFT,
        nullable=False,
        index=True,
    )
    is_archived: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, index=True)
    current_revision_id: Mapped[UUID | None] = mapped_column(
        PGUUID(as_uuid=True),
        ForeignKey("script_revisions.id", ondelete="SET NULL", use_alter=True, name="fk_scripts_current_revision"),
        nullable=True,
    )
    created_by_id: Mapped[UUID | None] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, onupdate=utc_now, server_default=func.now()
    )

    program: Mapped["Program | None"] = relationship(back_populates="scripts")
    revisions: Mapped[list["ScriptRevision"]] = relationship(
        back_populates="script",
        foreign_keys="ScriptRevision.script_id",
        order_by="ScriptRevision.revision_number.desc()",
        cascade="all, delete-orphan",
    )
    current_revision: Mapped["ScriptRevision | None"] = relationship(
        foreign_keys=[current_revision_id],
        post_update=True,
    )


class ScriptRevision(Base):
    """Immutable snapshot of script content; audio assets pin to a specific revision."""

    __tablename__ = "script_revisions"
    __table_args__ = (UniqueConstraint("script_id", "revision_number", name="uq_script_revision_num"),)

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    station_id: Mapped[UUID] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("stations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    script_id: Mapped[UUID] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("scripts.id", ondelete="CASCADE"), nullable=False, index=True
    )
    revision_number: Mapped[int] = mapped_column(Integer, nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    estimated_duration_seconds: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    source_type: Mapped[RevisionSourceType] = mapped_column(
        SAEnum(RevisionSourceType, name="revision_source_type", values_callable=lambda e: [m.value for m in e]),
        default=RevisionSourceType.MANUAL,
        nullable=False,
    )
    ai_model_used: Mapped[str | None] = mapped_column(String(120), nullable=True)
    review_status: Mapped[RevisionReviewStatus] = mapped_column(
        SAEnum(RevisionReviewStatus, name="revision_review_status", values_callable=lambda e: [m.value for m in e]),
        default=RevisionReviewStatus.DRAFT,
        nullable=False,
    )
    change_note: Mapped[str | None] = mapped_column(String(280), nullable=True)
    created_by_id: Mapped[UUID | None] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, server_default=func.now())

    script: Mapped["Script"] = relationship(
        back_populates="revisions",
        foreign_keys=[script_id],
    )
