"""ai provider configs table for superadmin settings

Revision ID: 0005_provider_configs
Revises: 0004_reviews_notifications
Create Date: 2026-12-17
"""
from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0005_provider_configs"
down_revision: str | None = "0004_reviews_notifications"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    provider_category = postgresql.ENUM("llm", "tts", name="provider_category", create_type=False)
    provider_category.create(bind, checkfirst=True)

    op.create_table(
        "ai_provider_configs",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("provider_key", sa.String(length=64), nullable=False),
        sa.Column("display_name", sa.String(length=120), nullable=False),
        sa.Column("category", provider_category, nullable=False),
        sa.Column("model_name", sa.String(length=120), nullable=False),
        sa.Column("base_url", sa.String(length=300), nullable=True),
        sa.Column("encrypted_api_key", sa.Text(), nullable=True),
        sa.Column("extra_config", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column("is_enabled", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("is_default", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_ai_provider_configs_provider_key", "ai_provider_configs", ["provider_key"], unique=True)
    op.create_index("ix_ai_provider_configs_category", "ai_provider_configs", ["category"])


def downgrade() -> None:
    op.drop_table("ai_provider_configs")
    sa.Enum(name="provider_category").drop(op.get_bind(), checkfirst=True)
