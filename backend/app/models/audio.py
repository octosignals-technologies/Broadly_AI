import enum
from datetime import UTC, datetime
from uuid import UUID, uuid4

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy import Enum as SAEnum
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.core import SupportedLanguage


def utc_now() -> datetime:
    return datetime.now(UTC)


class DeliveryMode(enum.StrEnum):
    RJ_EXPRESSIVE = "rj_expressive"
    STANDARD_ANNOUNCEMENT = "standard_announcement"


class GenerationJobStatus(enum.StrEnum):
    QUEUED = "queued"
    PROCESSING = "processing"
    SUCCEEDED = "succeeded"
    FAILED = "failed"


class VoicePreset(Base):
    """Global or station-scoped preset AI voice with explicit provider capabilities."""

    __tablename__ = "voice_presets"
    __table_args__ = (UniqueConstraint("provider_key", "voice_code", name="uq_voice_provider_code"),)

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    station_id: Mapped[UUID | None] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("stations.id", ondelete="CASCADE"), nullable=True, index=True
    )
    provider_key: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    voice_code: Mapped[str] = mapped_column(String(120), nullable=False)
    display_name: Mapped[str] = mapped_column(String(160), nullable=False)
    language: Mapped[SupportedLanguage] = mapped_column(
        SAEnum(SupportedLanguage, name="supported_language", create_type=False, values_callable=lambda e: [m.value for m in e]),
        nullable=False,
        index=True,
    )
    gender: Mapped[str | None] = mapped_column(String(32), nullable=True)
    description: Mapped[str | None] = mapped_column(String(280), nullable=True)
    delivery_modes: Mapped[list] = mapped_column(JSONB, default=list, nullable=False)
    capabilities: Mapped[dict] = mapped_column(JSONB, default=dict, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, server_default=func.now())


class GenerationJob(Base):
    """Tracks asynchronous TTS audio-generation attempts and idempotent retries."""

    __tablename__ = "generation_jobs"

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    station_id: Mapped[UUID] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("stations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    script_id: Mapped[UUID] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("scripts.id", ondelete="CASCADE"), nullable=False, index=True
    )
    script_revision_id: Mapped[UUID] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("script_revisions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    voice_preset_id: Mapped[UUID] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("voice_presets.id", ondelete="RESTRICT"), nullable=False
    )
    requested_by_id: Mapped[UUID | None] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    idempotency_key: Mapped[str | None] = mapped_column(String(160), unique=True, nullable=True)
    provider_key: Mapped[str] = mapped_column(String(64), nullable=False)
    delivery_mode: Mapped[DeliveryMode] = mapped_column(
        SAEnum(DeliveryMode, name="delivery_mode", values_callable=lambda e: [m.value for m in e]),
        default=DeliveryMode.RJ_EXPRESSIVE,
        nullable=False,
    )
    voice_config: Mapped[dict] = mapped_column(JSONB, default=dict, nullable=False)
    output_format: Mapped[str] = mapped_column(String(16), default="mp3", nullable=False)
    status: Mapped[GenerationJobStatus] = mapped_column(
        SAEnum(GenerationJobStatus, name="generation_job_status", values_callable=lambda e: [m.value for m in e]),
        default=GenerationJobStatus.QUEUED,
        nullable=False,
        index=True,
    )
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    background_job_id: Mapped[UUID | None] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("background_jobs.id", ondelete="SET NULL"), nullable=True
    )
    audio_asset_id: Mapped[UUID | None] = mapped_column(
        PGUUID(as_uuid=True),
        ForeignKey("audio_assets.id", ondelete="SET NULL", use_alter=True, name="fk_gen_job_audio_asset"),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, server_default=func.now())
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    voice_preset: Mapped["VoicePreset"] = relationship(foreign_keys=[voice_preset_id])
    audio_asset: Mapped["AudioAsset | None"] = relationship(foreign_keys=[audio_asset_id], post_update=True)


class AudioAsset(Base):
    """Generated audio file stored on local volume and pinned to exact script revision & voice config."""

    __tablename__ = "audio_assets"

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    station_id: Mapped[UUID] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("stations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    script_id: Mapped[UUID] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("scripts.id", ondelete="CASCADE"), nullable=False, index=True
    )
    script_revision_id: Mapped[UUID] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("script_revisions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    generation_job_id: Mapped[UUID | None] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("generation_jobs.id", ondelete="SET NULL"), nullable=True
    )
    voice_preset_id: Mapped[UUID | None] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("voice_presets.id", ondelete="SET NULL"), nullable=True
    )
    title: Mapped[str] = mapped_column(String(220), nullable=False)
    voice_name: Mapped[str] = mapped_column(String(160), nullable=False)
    provider_key: Mapped[str] = mapped_column(String(64), nullable=False)
    language: Mapped[SupportedLanguage] = mapped_column(
        SAEnum(SupportedLanguage, name="supported_language", create_type=False, values_callable=lambda e: [m.value for m in e]),
        nullable=False,
        index=True,
    )
    delivery_mode: Mapped[DeliveryMode] = mapped_column(
        SAEnum(DeliveryMode, name="delivery_mode", create_type=False, values_callable=lambda e: [m.value for m in e]),
        nullable=False,
    )
    voice_config: Mapped[dict] = mapped_column(JSONB, default=dict, nullable=False)
    storage_key: Mapped[str] = mapped_column(String(320), nullable=False)
    file_format: Mapped[str] = mapped_column(String(16), default="mp3", nullable=False)
    file_size_bytes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    duration_seconds: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    is_archived: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, index=True)
    created_by_id: Mapped[UUID | None] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, server_default=func.now(), index=True)

    script_revision = relationship("ScriptRevision", foreign_keys=[script_revision_id])
