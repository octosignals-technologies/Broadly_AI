"""programs scripts and immutable revisions

Revision ID: 0002_programs_scripts
Revises: 0001_initial_foundation
Create Date: 2026-12-17
"""
from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0002_programs_scripts"
down_revision: str | None = "0001_initial_foundation"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    supported_language = postgresql.ENUM("ml", "en", name="supported_language", create_type=False)
    script_content_type = postgresql.ENUM(
        "rj_link",
        "morning_evening_show",
        "news_summary",
        "traffic_weather",
        "event_announcement",
        "promo_ad",
        "station_id_intro",
        "interview_prompt",
        "psa",
        name="script_content_type",
        create_type=False,
    )
    script_status = postgresql.ENUM(
        "draft",
        "submitted",
        "in_review",
        "changes_requested",
        "approved",
        "audio_generated",
        "archived",
        name="script_status",
        create_type=False,
    )
    revision_source_type = postgresql.ENUM(
        "manual", "pasted", "ai_draft", name="revision_source_type", create_type=False
    )
    revision_review_status = postgresql.ENUM(
        "draft",
        "submitted",
        "in_review",
        "changes_requested",
        "approved",
        "rejected",
        name="revision_review_status",
        create_type=False,
    )

    script_content_type.create(bind, checkfirst=True)
    script_status.create(bind, checkfirst=True)
    revision_source_type.create(bind, checkfirst=True)
    revision_review_status.create(bind, checkfirst=True)

    op.create_table(
        "programs",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("station_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("stations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("slug", sa.String(length=120), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("schedule_info", sa.String(length=160), nullable=True),
        sa.Column("default_language", supported_language, nullable=False, server_default="ml"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_by_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("station_id", "slug", name="uq_program_station_slug"),
    )
    op.create_index("ix_programs_station_id", "programs", ["station_id"])

    op.create_table(
        "scripts",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("station_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("stations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("program_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("programs.id", ondelete="SET NULL"), nullable=True),
        sa.Column("title", sa.String(length=220), nullable=False),
        sa.Column("language", supported_language, nullable=False, server_default="ml"),
        sa.Column("content_type", script_content_type, nullable=False, server_default="rj_link"),
        sa.Column("topic", sa.String(length=240), nullable=True),
        sa.Column("target_duration_seconds", sa.Integer(), nullable=True),
        sa.Column("status", script_status, nullable=False, server_default="draft"),
        sa.Column("is_archived", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("current_revision_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("created_by_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_scripts_station_id", "scripts", ["station_id"])
    op.create_index("ix_scripts_program_id", "scripts", ["program_id"])
    op.create_index("ix_scripts_language", "scripts", ["language"])
    op.create_index("ix_scripts_status", "scripts", ["status"])
    op.create_index("ix_scripts_is_archived", "scripts", ["is_archived"])
    op.create_index("ix_scripts_created_by_id", "scripts", ["created_by_id"])

    op.create_table(
        "script_revisions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("station_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("stations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("script_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("scripts.id", ondelete="CASCADE"), nullable=False),
        sa.Column("revision_number", sa.Integer(), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("estimated_duration_seconds", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("source_type", revision_source_type, nullable=False, server_default="manual"),
        sa.Column("ai_model_used", sa.String(length=120), nullable=True),
        sa.Column("review_status", revision_review_status, nullable=False, server_default="draft"),
        sa.Column("change_note", sa.String(length=280), nullable=True),
        sa.Column("created_by_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("script_id", "revision_number", name="uq_script_revision_num"),
    )
    op.create_index("ix_script_revisions_station_id", "script_revisions", ["station_id"])
    op.create_index("ix_script_revisions_script_id", "script_revisions", ["script_id"])

    op.create_foreign_key(
        "fk_scripts_current_revision",
        "scripts",
        "script_revisions",
        ["current_revision_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    op.drop_constraint("fk_scripts_current_revision", "scripts", type_="foreignkey")
    op.drop_table("script_revisions")
    op.drop_table("scripts")
    op.drop_table("programs")
    sa.Enum(name="revision_review_status").drop(op.get_bind(), checkfirst=True)
    sa.Enum(name="revision_source_type").drop(op.get_bind(), checkfirst=True)
    sa.Enum(name="script_status").drop(op.get_bind(), checkfirst=True)
    sa.Enum(name="script_content_type").drop(op.get_bind(), checkfirst=True)
