"""What the PGN says of the game beyond its moves (the ratings, the speed, the date), and the
Library game it is.

Revision ID: 0002
Revises: 0001
"""

from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        ALTER TABLE reviews
            ADD COLUMN white_elo int,
            ADD COLUMN black_elo int,
            ADD COLUMN speed     text CHECK (speed IN
                ('bullet', 'blitz', 'rapid', 'classical', 'correspondence')),
            ADD COLUMN played_at timestamptz,
            -- The owner's Library game reviewed (games' id), when the review named one.
            ADD COLUMN game_id   uuid
        """
    )
    # The stats read an owner's finished reviews.
    op.execute("CREATE INDEX reviews_owner_done ON reviews (user_id) WHERE status = 'done'")


def downgrade() -> None:
    op.execute("DROP INDEX reviews_owner_done")
    op.execute(
        "ALTER TABLE reviews DROP COLUMN white_elo, DROP COLUMN black_elo,"
        " DROP COLUMN speed, DROP COLUMN played_at, DROP COLUMN game_id"
    )
