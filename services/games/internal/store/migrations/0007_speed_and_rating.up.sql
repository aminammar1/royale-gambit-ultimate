-- How fast a game was played, read from its time control as Lichess counts it: the estimated
-- length is the base plus 40 increments; bullet under 3 minutes, blitz under 8, rapid under 25,
-- classical from 25. A PGN control is in seconds (300+3), with the first period's for a FIDE one
-- (40/5400+30:1800+30). Broadcasts write theirs for people ("15 mins + 10 sec increment",
-- "15' + 10\"", "15 + 10"): minutes first, then the seconds a move after a "+". They also write
-- 3+2 and 90+30 for minutes beside 180+2 and 60+1 for seconds: over the board (source otb), a
-- base under 60, or 90 (FIDE's classical control), is minutes. Days a move (Chess.com's 1/86400,
-- Lichess's "-") is correspondence. Anything else: null.
CREATE FUNCTION game_speed(tc text, source text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT CASE
        WHEN tc IS NULL THEN NULL
        WHEN tc = '-' OR tc ~ '^1/[0-9]{1,7}$' THEN 'correspondence'
        ELSE (SELECT CASE WHEN est IS NULL THEN NULL WHEN est < 180 THEN 'bullet' WHEN est < 480 THEN 'blitz'
                          WHEN est < 1500 THEN 'rapid' ELSE 'classical' END
              FROM (SELECT CASE
                  WHEN tc ~ '^([0-9]{1,4}/)?[0-9]{1,7}(\+[0-9]{1,5})?(:|$)' THEN
                      (SELECT CASE WHEN source = 'otb' AND (base < 60 OR base = 90) THEN 60 * base ELSE base END
                       FROM (SELECT substring(tc FROM '^(?:[0-9]{1,4}/)?([0-9]{1,7})')::int AS base) b)
                      + 40 * coalesce(substring(tc FROM '^(?:[0-9]{1,4}/)?[0-9]{1,7}\+([0-9]{1,5})')::int, 0)
                  WHEN tc ~ '^\s*[0-9]{1,3}\s*[A-Za-z''+]' THEN
                      60 * substring(tc FROM '^\s*([0-9]{1,3})')::int
                      + 40 * coalesce(substring(tc FROM '(?i)\+\s*([0-9]{1,3})\s*(?:s(?:ec(?:ond)?s?)?\M|"|$)')::int, 0)
              END AS est) e)
    END
$$;

ALTER TABLE games ADD COLUMN speed text GENERATED ALWAYS AS (game_speed(time_control, source)) STORED;
-- The players' average rating, or the one rating given, for sorting by rating.
ALTER TABLE games ADD COLUMN rating integer
    GENERATED ALWAYS AS ((coalesce(white_elo, black_elo) + coalesce(black_elo, white_elo)) / 2) STORED;
CREATE INDEX games_owner_speed ON games (owner_id, speed);
