-- The puzzles (a subset of the Lichess puzzle database, CC0), loaded from seed/puzzles.csv.zst.
CREATE TABLE puzzles (
    id         text PRIMARY KEY,                               -- the Lichess puzzle id
    number     integer GENERATED ALWAYS AS IDENTITY UNIQUE,    -- "Puzzle No. 214", in load order
    fen        text      NOT NULL,                             -- before the opponent's first move
    moves      text[]    NOT NULL,                             -- UCI, the opponent's first
    rating     integer   NOT NULL,
    deviation  integer   NOT NULL,
    popularity integer   NOT NULL,
    plays      integer   NOT NULL,
    themes     text[]    NOT NULL,
    game_url   text
);
CREATE INDEX puzzles_rating ON puzzles (rating);
CREATE INDEX puzzles_themes ON puzzles USING gin (themes);
-- The daily pool (store.Daily): counted and walked by number on every /daily request.
CREATE INDEX puzzles_daily ON puzzles (number) WHERE popularity >= 90 AND rating BETWEEN 1200 AND 2000;

-- Seeds already loaded, by their SHA-256, so a start loads a new seed once.
CREATE TABLE seeds (
    sha256    text PRIMARY KEY,
    puzzles   integer     NOT NULL,
    loaded_at timestamptz NOT NULL DEFAULT now()
);

-- A player's rating (Glicko-1) and record. The row is made at their first attempt.
CREATE TABLE ratings (
    user_id           uuid PRIMARY KEY,                         -- the JWT sub
    rating            double precision NOT NULL,
    deviation         double precision NOT NULL,
    peak              integer,
    peak_at           timestamptz,
    streak            integer NOT NULL DEFAULT 0,
    longest_streak    integer NOT NULL DEFAULT 0,
    longest_streak_at timestamptz,
    solved            integer NOT NULL DEFAULT 0,
    failed            integer NOT NULL DEFAULT 0
);

-- A player's first attempt at each puzzle: the only one that counts. Later tries are checked and
-- answered, never stored, so a retried request changes nothing.
CREATE TABLE attempts (
    user_id        uuid        NOT NULL,
    puzzle_id      text        NOT NULL REFERENCES puzzles (id),
    moves          text[]      NOT NULL,
    hint           boolean     NOT NULL,
    solution_shown boolean     NOT NULL,
    correct        boolean     NOT NULL,
    rated          boolean     NOT NULL,
    rating_before  integer     NOT NULL,
    rating_after   integer     NOT NULL,
    streak         integer     NOT NULL,
    at             timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, puzzle_id)
);
CREATE INDEX attempts_user_at ON attempts (user_id, at DESC);

-- Events to publish (the outbox pattern, SERVICES.md).
CREATE TABLE outbox (
    id           uuid PRIMARY KEY,
    type         text        NOT NULL,
    envelope     jsonb       NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    published_at timestamptz
);
CREATE INDEX outbox_unpublished ON outbox (created_at) WHERE published_at IS NULL;
