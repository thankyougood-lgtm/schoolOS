"""add full name and phone to users

Revision ID: 0006_user_profile
Revises: 0005_password_auth
Create Date: 2026-12-29
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0006_user_profile"
down_revision: str | Sequence[str] | None = "0005_password_auth"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("users") as batch:
        batch.add_column(
            sa.Column("full_name", sa.String(length=160), nullable=False, server_default="")
        )
        batch.add_column(
            sa.Column("phone", sa.String(length=32), nullable=False, server_default="")
        )


def downgrade() -> None:
    with op.batch_alter_table("users") as batch:
        batch.drop_column("phone")
        batch.drop_column("full_name")
