-- Learn (v1.4), YouTube mode: each video opened, kept on this computer only. `at` is the place in
-- the video in seconds; the board is a game in PGN with the move shown (`ply`); `moments` is a JSON
-- list of {t, note, pgn, ply}. Nothing of the video itself is stored.
CREATE TABLE learn_videos (
    id         TEXT PRIMARY KEY,
    title      TEXT NOT NULL,
    channel    TEXT NOT NULL,
    live       INTEGER NOT NULL DEFAULT 0,
    at         REAL NOT NULL,
    pgn        TEXT NOT NULL,
    ply        INTEGER NOT NULL,
    moments    TEXT NOT NULL,
    updated_at INTEGER NOT NULL
);
