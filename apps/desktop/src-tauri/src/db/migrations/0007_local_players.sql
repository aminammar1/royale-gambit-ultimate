-- The people who play at this computer (Play), each with the rating they set, which then moves
-- with every rated game. A game remembers who sat at each side; removing a player keeps the game.
CREATE TABLE local_players (
    id         INTEGER PRIMARY KEY,
    name       TEXT    NOT NULL UNIQUE COLLATE NOCASE,
    rating     INTEGER NOT NULL CHECK (rating BETWEEN 100 AND 3500),
    games      INTEGER NOT NULL DEFAULT 0, -- rated games played
    created_at INTEGER NOT NULL            -- unix milliseconds
);

ALTER TABLE local_games ADD COLUMN white_id INTEGER REFERENCES local_players (id) ON DELETE SET NULL;
ALTER TABLE local_games ADD COLUMN black_id INTEGER REFERENCES local_players (id) ON DELETE SET NULL;
