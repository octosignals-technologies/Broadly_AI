"""voice presets generation jobs and audio assets

Revision ID: 0006_voice_audio
Revises: 0005_provider_configs
Create Date: 2026-12-17
"""
from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0006_voice_audio"
down_revision: str | None = "0005_provider_configs"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    supported_language = postgresql.ENUM("ml", "en", name="supported_language", create_type=False)
    delivery_mode = postgresql.ENUM(
        "rj_expressive", "standard_announcement", name="delivery_mode", create_type=False
    )
    generation_job_status = postgresql.ENUM(
        "queued", "processing", "succeeded", "failed", name="generation_job_status", create_type=False
    )
    delivery_mode.create(bind, checkfirst=True)
    generation_job_status.create(bind, checkfirst=True)

    op.create_table(
        "voice_presets",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("station_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("stations.id", ondelete="CASCADE"), nullable=True),
        sa.Column("provider_key", sa.String(length=64), nullable=False),
        sa.Column("voice_code", sa.String(length=120), nullable=False),
        sa.Column("display_name", sa.String(length=160), nullable=False),
        sa.Column("language", supported_language, nullable=False),
        sa.Column("gender", sa.String(length=32), nullable=True),
        sa.Column("description", sa.String(length=280), nullable=True),
        sa.Column("delivery_modes", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column("capabilities", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("provider_key", "voice_code", name="uq_voice_provider_code"),
    )
    op.create_index("ix_voice_presets_station_id", "voice_presets", ["station_id"])
    op.create_index("ix_voice_presets_provider_key", "voice_presets", ["provider_key"])
    op.create_index("ix_voice_presets_language", "voice_presets", ["language"])

    op.create_table(
        "generation_jobs",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("station_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("stations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("script_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("scripts.id", ondelete="CASCADE"), nullable=False),
        sa.Column("script_revision_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("script_revisions.id", ondelete="CASCADE"), nullable=False),
        sa.Column("voice_preset_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("voice_presets.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("requested_by_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("idempotency_key", sa.String(length=160), nullable=True),
        sa.Column("provider_key", sa.String(length=64), nullable=False),
        sa.Column("delivery_mode", delivery_mode, nullable=False, server_default="rj_expressive"),
        sa.Column("voice_config", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column("output_format", sa.String(length=16), nullable=False, server_default="mp3"),
        sa.Column("status", generation_job_status, nullable=False, server_default="queued"),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("background_job_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("background_jobs.id", ondelete="SET NULL"), nullable=True),
        sa.Column("audio_asset_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_generation_jobs_station_id", "generation_jobs", ["station_id"])
    op.create_index("ix_generation_jobs_script_id", "generation_jobs", ["script_id"])
    op.create_index("ix_generation_jobs_script_revision_id", "generation_jobs", ["script_revision_id"])
    op.create_index("ix_generation_jobs_idempotency_key", "generation_jobs", ["idempotency_key"], unique=True)
    op.create_index("ix_generation_jobs_status", "generation_jobs", ["status"])

    op.create_table(
        "audio_assets",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("station_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("stations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("script_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("scripts.id", ondelete="CASCADE"), nullable=False),
        sa.Column("script_revision_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("script_revisions.id", ondelete="CASCADE"), nullable=False),
        sa.Column("generation_job_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("generation_jobs.id", ondelete="SET NULL"), nullable=True),
        sa.Column("voice_preset_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("voice_presets.id", ondelete="SET NULL"), nullable=True),
        sa.Column("title", sa.String(length=220), nullable=False),
        sa.Column("voice_name", sa.String(length=160), nullable=False),
        sa.Column("provider_key", sa.String(length=64), nullable=False),
        sa.Column("language", supported_language, nullable=False),
        sa.Column("delivery_mode", delivery_mode, nullable=False),
        sa.Column("voice_config", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column("storage_key", sa.String(length=320), nullable=False),
        sa.Column("file_format", sa.String(length=16), nullable=False, server_default="mp3"),
        sa.Column("file_size_bytes", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("duration_seconds", sa.Float(), nullable=False, server_default="0"),
        sa.Column("is_archived", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("created_by_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_audio_assets_station_id", "audio_assets", ["station_id"])
    op.create_index("ix_audio_assets_script_id", "audio_assets", ["script_id"])
    op.create_index("ix_audio_assets_script_revision_id", "audio_assets", ["script_revision_id"])
    op.create_index("ix_audio_assets_language", "audio_assets", ["language"])
    op.create_index("ix_audio_assets_is_archived", "audio_assets", ["is_archived"])
    op.create_index("ix_audio_assets_created_at", "audio_assets", ["created_at"])

    op.create_foreign_key(
        "fk_gen_job_audio_asset",
        "generation_jobs",
        "audio_assets",
        ["audio_asset_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    op.drop_constraint("fk_gen_job_audio_asset", "generation_jobs", type_="foreignkey")
    op.drop_table("audio_assets")
    op.drop_table("generation_jobs")
    op.drop_table("voice_presets")
    sa.Enum(name="generation_job_status").drop(op.get_bind(), checkfirst=True)
    sa.Enum(name="delivery_mode").drop(op.get_bind(), checkfirst=True)
