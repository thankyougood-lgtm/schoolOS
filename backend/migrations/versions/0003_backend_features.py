"""backend feature columns and tables

Revision ID: 0003_backend_features
Revises: 0002_create_exam_domain
Create Date: 2026-12-16
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0003_backend_features"
down_revision: str | Sequence[str] | None = "0002_create_exam_domain"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("exams") as batch:
        batch.add_column(
            sa.Column("time_extension_seconds", sa.Integer(), nullable=False, server_default="0")
        )

    with op.batch_alter_table("exam_attempts") as batch:
        batch.add_column(sa.Column("score", sa.Integer(), nullable=False, server_default="0"))
        batch.add_column(
            sa.Column("regraded", sa.Boolean(), nullable=False, server_default=sa.false())
        )
        batch.add_column(
            sa.Column(
                "reentry_failed_attempts", sa.Integer(), nullable=False, server_default="0"
            )
        )
        batch.add_column(
            sa.Column("reentry_locked_until", sa.DateTime(timezone=True), nullable=True)
        )
        batch.create_unique_constraint(
            "uq_exam_attempts_exam_student", ["exam_id", "student_id"]
        )

    op.create_table(
        "answer_mutations",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("attempt_id", sa.String(length=36), nullable=False),
        sa.Column("mutation_id", sa.String(length=128), nullable=False),
        sa.Column("response", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["attempt_id"], ["exam_attempts.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "attempt_id", "mutation_id", name="uq_answer_mutations_attempt_mutation"
        ),
    )
    op.create_index("ix_answer_mutations_attempt_id", "answer_mutations", ["attempt_id"])

    op.create_table(
        "platform_state",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("code_hash", sa.String(length=255), nullable=True),
        sa.Column("locked", sa.Boolean(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )


def downgrade() -> None:
    op.drop_table("platform_state")
    op.drop_index("ix_answer_mutations_attempt_id", table_name="answer_mutations")
    op.drop_table("answer_mutations")
    with op.batch_alter_table("exam_attempts") as batch:
        batch.drop_constraint("uq_exam_attempts_exam_student", type_="unique")
        batch.drop_column("reentry_locked_until")
        batch.drop_column("reentry_failed_attempts")
        batch.drop_column("regraded")
        batch.drop_column("score")
    with op.batch_alter_table("exams") as batch:
        batch.drop_column("time_extension_seconds")
