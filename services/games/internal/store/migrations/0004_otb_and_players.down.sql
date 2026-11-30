ALTER TABLE import_jobs DROP COLUMN player;
ALTER TABLE games DROP COLUMN white_fide_id, DROP COLUMN black_fide_id;
DELETE FROM games WHERE source = 'otb';
-- My games counted them: count every game again (the backfill does).
TRUNCATE position_moves, game_positions;
UPDATE games SET indexed = false;
DELETE FROM import_jobs WHERE site = 'otb';
ALTER TABLE import_jobs DROP CONSTRAINT import_jobs_site_check;
ALTER TABLE import_jobs ADD CONSTRAINT import_jobs_site_check CHECK (site IN ('lichess', 'chesscom'));
ALTER TABLE games DROP CONSTRAINT games_source_check;
ALTER TABLE games ADD CONSTRAINT games_source_check CHECK (source IN ('lichess', 'chesscom', 'pgn'));
