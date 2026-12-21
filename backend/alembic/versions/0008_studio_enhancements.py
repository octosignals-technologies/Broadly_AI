"""station pronunciation dictionary and script templates

Revision ID: 0008_studio_enhancements
Revises: 0007_station_quotas
Create Date: 2026-12-21
"""
from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0008_studio_enhancements"
down_revision: str | None = "0007_station_quotas"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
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

    op.create_table(
        "pronunciation_entries",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("station_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("stations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("source_term", sa.String(length=160), nullable=False),
        sa.Column("spoken_replacement", sa.String(length=220), nullable=False),
        sa.Column("language", supported_language, nullable=False),
        sa.Column("notes", sa.String(length=280), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_by_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("station_id", "source_term", "language", name="uq_station_pronunciation_term"),
    )
    op.create_index("ix_pronunciation_entries_station_id", "pronunciation_entries", ["station_id"])

    op.create_table(
        "script_templates",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("station_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("stations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("language", supported_language, nullable=False),
        sa.Column("content_type", script_content_type, nullable=False),
        sa.Column("default_duration_seconds", sa.Integer(), nullable=False, server_default="30"),
        sa.Column("topic_hint", sa.String(length=220), nullable=True),
        sa.Column("template_text", sa.Text(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_by_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_script_templates_station_id", "script_templates", ["station_id"])


def downgrade() -> None:
    op.drop_table("script_templates")
    op.drop_table("pronunciation_entries")
