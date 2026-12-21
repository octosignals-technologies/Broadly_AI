"""station monthly usage quotas

Revision ID: 0007_station_quotas
Revises: 0006_voice_audio
Create Date: 2026-12-17
"""
from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0007_station_quotas"
down_revision: str | None = "0006_voice_audio"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "stations",
        sa.Column("monthly_ai_requests_limit", sa.Integer(), nullable=False, server_default="500"),
    )
    op.add_column(
        "stations",
        sa.Column("monthly_tts_seconds_limit", sa.Integer(), nullable=False, server_default="14400"),
    )
    op.add_column(
        "stations",
        sa.Column("enforce_quotas", sa.Boolean(), nullable=False, server_default=sa.text("true")),
    )


def downgrade() -> None:
    op.drop_column("stations", "enforce_quotas")
    op.drop_column("stations", "monthly_tts_seconds_limit")
    op.drop_column("stations", "monthly_ai_requests_limit")
