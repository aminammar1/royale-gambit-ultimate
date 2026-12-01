-- Lichess's broadcast database (database.lichess.org, CC BY-SA 4.0), loaded month by month: every
-- finished, played over-the-board game Lichess broadcast, moves only. Shared by every player; an
-- over-the-board import copies a player's games from it into their own archive.
CREATE TABLE otb_games (
    id         text PRIMARY KEY,
    month      text NOT NULL,
    white      text NOT NULL,
    black      text NOT NULL,
    white_key  text NOT NULL,
    black_key  text NOT NULL,
    white_fide text,
    black_fide text,
    played     date NOT NULL,
    variant    text NOT NULL,
    pgn        text NOT NULL
);
CREATE INDEX otb_games_month ON otb_games (month);
CREATE INDEX otb_games_white_fide ON otb_games (white_fide) WHERE white_fide IS NOT NULL;
CREATE INDEX otb_games_black_fide ON otb_games (black_fide) WHERE black_fide IS NOT NULL;
CREATE INDEX otb_games_white_key ON otb_games (white_key) WHERE white_fide IS NULL;
CREATE INDEX otb_games_black_key ON otb_games (black_key) WHERE black_fide IS NULL;

CREATE TABLE otb_months (
    month     text PRIMARY KEY,
    games     integer NOT NULL,
    loaded_at timestamptz NOT NULL DEFAULT now()
);
