"""usage records for ai and tts tracking

Revision ID: 0003_usage_records
Revises: 0002_programs_scripts
Create Date: 2026-12-17
"""
from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0003_usage_records"
down_revision: str | None = "0002_programs_scripts"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    supported_language = postgresql.ENUM("ml", "en", name="supported_language", create_type=False)
    usage_operation_type = postgresql.ENUM(
        "script_generate", "script_transform", "tts_generate", name="usage_operation_type", create_type=False
    )
    usage_status = postgresql.ENUM("succeeded", "failed", name="usage_status", create_type=False)

    usage_operation_type.create(bind, checkfirst=True)
    usage_status.create(bind, checkfirst=True)

    op.create_table(
        "usage_records",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("station_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("stations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("operation_type", usage_operation_type, nullable=False),
        sa.Column("provider", sa.String(length=80), nullable=False),
        sa.Column("model", sa.String(length=120), nullable=False),
        sa.Column("language", supported_language, nullable=False),
        sa.Column("input_units", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("output_units", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("status", usage_status, nullable=False, server_default="succeeded"),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("metadata_json", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_usage_records_station_id", "usage_records", ["station_id"])
    op.create_index("ix_usage_records_user_id", "usage_records", ["user_id"])
    op.create_index("ix_usage_records_operation_type", "usage_records", ["operation_type"])
    op.create_index("ix_usage_records_created_at", "usage_records", ["created_at"])


def downgrade() -> None:
    op.drop_table("usage_records")
    sa.Enum(name="usage_status").drop(op.get_bind(), checkfirst=True)
    sa.Enum(name="usage_operation_type").drop(op.get_bind(), checkfirst=True)
