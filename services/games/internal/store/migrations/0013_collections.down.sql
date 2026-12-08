DELETE FROM games WHERE collection_id IS NOT NULL;
DROP INDEX games_collection_recent;
ALTER TABLE games DROP CONSTRAINT games_owner_place_hash;
ALTER TABLE games ADD CONSTRAINT games_owner_id_game_hash_key UNIQUE (owner_id, game_hash);
ALTER TABLE games DROP COLUMN collection_id;
DROP TABLE collections;
