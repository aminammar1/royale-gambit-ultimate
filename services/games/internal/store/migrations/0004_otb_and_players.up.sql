-- Over-the-board imports (Lichess broadcasts, by FIDE id) and the players' FIDE ids, for photos.

ALTER TABLE games DROP CONSTRAINT games_source_check;
ALTER TABLE games ADD CONSTRAINT games_source_check CHECK (source IN ('lichess', 'chesscom', 'otb', 'pgn'));
ALTER TABLE import_jobs DROP CONSTRAINT import_jobs_site_check;
ALTER TABLE import_jobs ADD CONSTRAINT import_jobs_site_check CHECK (site IN ('lichess', 'chesscom', 'otb'));

-- The PGN's WhiteFideId and BlackFideId, when it has them.
ALTER TABLE games ADD COLUMN white_fide_id text, ADD COLUMN black_fide_id text;
-- For an over-the-board import, the player's name in FIDE's list (username holds the id).
ALTER TABLE import_jobs ADD COLUMN player text;
