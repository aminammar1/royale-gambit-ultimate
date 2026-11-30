-- How fast a game was played, read from its time control as Lichess counts it: the estimated
-- length is the base plus 40 increments (the first period's, for a FIDE control such as
-- 40/5400+30:1800+30); bullet under 3 minutes, blitz under 8, rapid under 25, classical from 25.
-- Days a move (Chess.com's 1/86400, Lichess's "-") is correspondence. Unreadable: null.
CREATE FUNCTION game_speed(tc text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT CASE
        WHEN tc IS NULL THEN NULL
        WHEN tc = '-' OR tc ~ '^1/[0-9]{1,7}$' THEN 'correspondence'
        WHEN tc !~ '^([0-9]{1,4}/)?[0-9]{1,7}(\+[0-9]{1,5})?(:|$)' THEN NULL
        ELSE (SELECT CASE WHEN est < 180 THEN 'bullet' WHEN est < 480 THEN 'blitz'
                          WHEN est < 1500 THEN 'rapid' ELSE 'classical' END
              FROM (SELECT substring(tc FROM '^(?:[0-9]{1,4}/)?([0-9]{1,7})')::int
                    + 40 * coalesce(substring(tc FROM '^(?:[0-9]{1,4}/)?[0-9]{1,7}\+([0-9]{1,5})')::int, 0) AS est) e)
    END
$$;

ALTER TABLE games ADD COLUMN speed text GENERATED ALWAYS AS (game_speed(time_control)) STORED;
-- The players' average rating, or the one rating given, for sorting by rating.
ALTER TABLE games ADD COLUMN rating integer
    GENERATED ALWAYS AS ((coalesce(white_elo, black_elo) + coalesce(black_elo, white_elo)) / 2) STORED;
CREATE INDEX games_owner_speed ON games (owner_id, speed);
