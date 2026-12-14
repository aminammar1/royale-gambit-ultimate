-- Players' countries, shared by every archive (a username's country is public): a Lichess or
-- Chess.com username in lower case, or a FIDE id (site 'fide'). A row means it was looked up;
-- country is null when the player shows none, or, with retry_at set, when the look-up failed and
-- is tried again from then on (so one failing player never holds up the rest).
CREATE TABLE player_countries (
    site text NOT NULL CHECK (site IN ('lichess', 'chesscom', 'fide')),
    key text NOT NULL,
    country text,
    retry_at timestamptz,
    checked_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (site, key)
);

-- The sides still to look up, found without reading every archive.
CREATE INDEX games_country_white ON games (source, lower(white)) WHERE collection_id IS NULL AND white_fide_id IS NULL;
CREATE INDEX games_country_black ON games (source, lower(black)) WHERE collection_id IS NULL AND black_fide_id IS NULL;
CREATE INDEX games_country_white_fide ON games (white_fide_id) WHERE collection_id IS NULL AND white_fide_id IS NOT NULL;
CREATE INDEX games_country_black_fide ON games (black_fide_id) WHERE collection_id IS NULL AND black_fide_id IS NOT NULL;
