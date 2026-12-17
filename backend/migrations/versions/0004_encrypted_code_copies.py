"""encrypted code copies for authorized reveal

Revision ID: 0004_encrypted_code_copies
Revises: 0003_backend_features
Create Date: 2026-12-16
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0004_encrypted_code_copies"
down_revision: str | Sequence[str] | None = "0003_backend_features"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("exams") as batch:
        batch.add_column(sa.Column("exam_code_encrypted", sa.String(length=512), nullable=True))
        batch.add_column(
            sa.Column("reentry_code_encrypted", sa.String(length=512), nullable=True)
        )


def downgrade() -> None:
    with op.batch_alter_table("exams") as batch:
        batch.drop_column("reentry_code_encrypted")
        batch.drop_column("exam_code_encrypted")
