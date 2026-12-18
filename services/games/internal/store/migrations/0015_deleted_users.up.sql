-- Accounts deleted in auth-profile (user.deleted): a token issued before the delete lives up to
-- 15 minutes, and is turned away here so it cannot write anything new for the deleted user.
CREATE TABLE deleted_users (
    user_id    uuid        PRIMARY KEY,
    deleted_at timestamptz NOT NULL DEFAULT now()
);
-- Deleting a user's rows by owner: these two had no index on it.
CREATE INDEX game_views_viewer ON game_views (viewer);
CREATE INDEX import_jobs_owner ON import_jobs (owner_id);
