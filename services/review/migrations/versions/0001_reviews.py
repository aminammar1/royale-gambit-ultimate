"""Reviews and the outbox.

Revision ID: 0001
Revises:
"""

from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE reviews (
            id          uuid PRIMARY KEY,
            user_id     uuid        NOT NULL,
            key         text        NOT NULL,
            start_fen   text        NOT NULL,
            moves       text[]      NOT NULL,
            white       text        NOT NULL,
            black       text        NOT NULL,
            result      text        NOT NULL,
            status      text        NOT NULL CHECK (status IN
                            ('queued', 'running', 'done', 'failed', 'cancelled')),
            error       text,
            method      text        NOT NULL,
            depth       int         NOT NULL,
            -- The engine's lines for each position searched so far, in order; the plies and the
            -- summary are graded from them, so a job resumes where it stopped.
            positions   jsonb       NOT NULL DEFAULT '[]',
            plies       jsonb       NOT NULL DEFAULT '[]',
            summary     jsonb       NOT NULL,
            created_at  timestamptz NOT NULL DEFAULT now(),
            updated_at  timestamptz NOT NULL DEFAULT now(),
            UNIQUE (user_id, key)
        )
        """
    )
    op.execute(
        """
        CREATE TABLE outbox (
            id           uuid PRIMARY KEY,
            type         text        NOT NULL,
            envelope     jsonb       NOT NULL,
            created_at   timestamptz NOT NULL DEFAULT now(),
            published_at timestamptz
        )
        """
    )
    op.execute("CREATE INDEX outbox_unpublished ON outbox (created_at) WHERE published_at IS NULL")


def downgrade() -> None:
    op.execute("DROP TABLE outbox")
    op.execute("DROP TABLE reviews")
