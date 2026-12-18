"""Accounts deleted in auth-profile (user.deleted): a token issued before the delete lives up to
15 minutes, and is turned away here so it cannot ask for a review for the deleted user.

Revision ID: 0003
Revises: 0002
"""

from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE deleted_users (
            user_id    uuid        PRIMARY KEY,
            deleted_at timestamptz NOT NULL DEFAULT now()
        )
        """
    )


def downgrade() -> None:
    op.execute("DROP TABLE deleted_users")
