-- Deleting games cascades into game_positions by game_id: without this index each deleted game
-- read the whole table, and deleting a thousand games took longer than the gateway waits.
CREATE INDEX IF NOT EXISTS game_positions_game ON game_positions (game_id);
