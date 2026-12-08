-- Databases (the Library's collections): games a player keeps apart from their archive, such as
-- an opening file or a downloaded master database. A game of a database is filed only there: the
-- archive's searches, players and explorer leave it out.
CREATE TABLE collections (
    id         uuid PRIMARY KEY,
    owner_id   uuid        NOT NULL,
    name       text        NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX collections_owner_name ON collections (owner_id, lower(name));

ALTER TABLE games ADD COLUMN collection_id uuid REFERENCES collections (id) ON DELETE CASCADE;
-- A game is unique per owner and place: the same game may be in the archive and in a database.
ALTER TABLE games DROP CONSTRAINT games_owner_id_game_hash_key;
ALTER TABLE games ADD CONSTRAINT games_owner_place_hash UNIQUE NULLS NOT DISTINCT (owner_id, collection_id, game_hash);
CREATE INDEX games_collection_recent ON games (collection_id, sort_at DESC, id DESC) WHERE collection_id IS NOT NULL;
