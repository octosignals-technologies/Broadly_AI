"""script reviews and workflow notifications

Revision ID: 0004_reviews_notifications
Revises: 0003_usage_records
Create Date: 2026-12-17
"""
from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0004_reviews_notifications"
down_revision: str | None = "0003_usage_records"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    with op.get_context().autocommit_block():
        op.execute("ALTER TYPE script_status ADD VALUE IF NOT EXISTS 'rejected'")

    review_decision = postgresql.ENUM(
        "submitted",
        "approved",
        "changes_requested",
        "rejected",
        name="review_decision",
        create_type=False,
    )
    review_decision.create(bind, checkfirst=True)

    op.create_table(
        "script_reviews",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("station_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("stations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("script_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("scripts.id", ondelete="CASCADE"), nullable=False),
        sa.Column("script_revision_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("script_revisions.id", ondelete="CASCADE"), nullable=False),
        sa.Column("actor_user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("decision", review_decision, nullable=False),
        sa.Column("comment", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_script_reviews_station_id", "script_reviews", ["station_id"])
    op.create_index("ix_script_reviews_script_id", "script_reviews", ["script_id"])
    op.create_index("ix_script_reviews_script_revision_id", "script_reviews", ["script_revision_id"])
    op.create_index("ix_script_reviews_actor_user_id", "script_reviews", ["actor_user_id"])

    op.create_table(
        "notifications",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("station_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("stations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("message", sa.String(length=400), nullable=False),
        sa.Column("link_path", sa.String(length=200), nullable=True),
        sa.Column("is_read", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_notifications_station_id", "notifications", ["station_id"])
    op.create_index("ix_notifications_user_id", "notifications", ["user_id"])
    op.create_index("ix_notifications_is_read", "notifications", ["is_read"])
    op.create_index("ix_notifications_created_at", "notifications", ["created_at"])


def downgrade() -> None:
    op.drop_table("notifications")
    op.drop_table("script_reviews")
    sa.Enum(name="review_decision").drop(op.get_bind(), checkfirst=True)
