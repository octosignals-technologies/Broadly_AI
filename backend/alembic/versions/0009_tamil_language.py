"""add tamil supported_language enum value

Revision ID: 0009_tamil_language
Revises: 0008_studio_enhancements
Create Date: 2026-12-22
"""
from collections.abc import Sequence

from alembic import op

revision: str = "0009_tamil_language"
down_revision: str | None = "0008_studio_enhancements"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.get_context().autocommit_block():
        op.execute("ALTER TYPE supported_language ADD VALUE IF NOT EXISTS 'ta'")


def downgrade() -> None:
    # PostgreSQL enums do not support dropping individual values without recreating the type.
    pass
