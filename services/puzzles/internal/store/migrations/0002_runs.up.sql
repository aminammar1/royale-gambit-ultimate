-- Finished runs (Storm, Rush): unrated, a score each. Attempts are not kept for them.
CREATE TABLE runs (
    id          uuid PRIMARY KEY,
    user_id     uuid        NOT NULL,
    mode        text        NOT NULL CHECK (mode IN ('storm', 'rush')),
    score       integer     NOT NULL CHECK (score BETWEEN 0 AND 100),
    mistakes    integer     NOT NULL CHECK (mistakes BETWEEN 0 AND 100),
    best_combo  integer     NOT NULL CHECK (best_combo BETWEEN 0 AND 100),
    duration_ms integer     NOT NULL CHECK (duration_ms BETWEEN 0 AND 3600000),
    at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX runs_best ON runs (user_id, mode, score DESC, at);
