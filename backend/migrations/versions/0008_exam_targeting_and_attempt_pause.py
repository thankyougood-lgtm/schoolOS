"""add student section, exam targets, and attempt pause time

Revision ID: 0008_exam_targeting_and_attempt_pause
Revises: 0007_user_registration_fields
Create Date: 2026-12-31
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0008_exam_targeting_and_attempt_pause"
down_revision: str | Sequence[str] | None = "0007_user_registration_fields"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("users") as batch:
        batch.add_column(
            sa.Column("section", sa.String(length=8), nullable=False, server_default="")
        )
    with op.batch_alter_table("exams") as batch:
        batch.add_column(
            sa.Column("target_grades", sa.JSON(), nullable=False, server_default="[]")
        )
        batch.add_column(
            sa.Column("target_sections", sa.JSON(), nullable=False, server_default="[]")
        )
    with op.batch_alter_table("exam_attempts") as batch:
        batch.add_column(
            sa.Column("paused_seconds", sa.Integer(), nullable=False, server_default="0")
        )


def downgrade() -> None:
    with op.batch_alter_table("exam_attempts") as batch:
        batch.drop_column("paused_seconds")
    with op.batch_alter_table("exams") as batch:
        batch.drop_column("target_sections")
        batch.drop_column("target_grades")
    with op.batch_alter_table("users") as batch:
        batch.drop_column("section")
