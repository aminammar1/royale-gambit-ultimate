-- Games played on this computer (Play), saved when they end. Local first: `synced` turns 1
-- once the `games` service holds the game (sync comes with the outbox, ARCHITECTURE § Local data).
CREATE TABLE local_games (
    id           INTEGER PRIMARY KEY,
    pgn          TEXT    NOT NULL,
    result       TEXT    NOT NULL CHECK (result IN ('1-0', '0-1', '1/2-1/2')),
    reason       TEXT    NOT NULL,
    time_control TEXT    NOT NULL, -- "600+5" (seconds + increment) or "-" for untimed, as PGN writes it
    played_at    INTEGER NOT NULL, -- unix milliseconds, when the game ended
    synced       INTEGER NOT NULL DEFAULT 0
);
