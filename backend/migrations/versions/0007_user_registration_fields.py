"""add registration profile fields to users

Revision ID: 0007_user_registration_fields
Revises: 0006_user_profile
Create Date: 2026-12-31
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0007_user_registration_fields"
down_revision: str | Sequence[str] | None = "0006_user_profile"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("users") as batch:
        batch.add_column(sa.Column("date_of_birth", sa.Date(), nullable=True))
        batch.add_column(
            sa.Column("grade", sa.String(length=32), nullable=False, server_default="")
        )
        batch.add_column(
            sa.Column(
                "guardian_name", sa.String(length=160), nullable=False, server_default=""
            )
        )
        batch.add_column(
            sa.Column(
                "guardian_phone", sa.String(length=32), nullable=False, server_default=""
            )
        )
        batch.add_column(
            sa.Column(
                "father_name", sa.String(length=160), nullable=False, server_default=""
            )
        )


def downgrade() -> None:
    with op.batch_alter_table("users") as batch:
        batch.drop_column("father_name")
        batch.drop_column("guardian_phone")
        batch.drop_column("guardian_name")
        batch.drop_column("grade")
        batch.drop_column("date_of_birth")
