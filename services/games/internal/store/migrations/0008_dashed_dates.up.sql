-- Some broadcasts write the day as 2024-12-31 (PGN writes 2024.12.31); games saved before it was
-- read so have no date. Read it now from their PGN (UTCDate first, as when saving); a day that
-- is no day (2024-02-30) stays unread.
DO $$
DECLARE
    g record;
BEGIN
    FOR g IN SELECT id, coalesce(substring(pgn FROM '\[UTCDate "([0-9]{4}-[0-9]{2}-[0-9]{2})"\]'),
                                 substring(pgn FROM '\[Date "([0-9]{4}-[0-9]{2}-[0-9]{2})"\]')) AS day
             FROM games WHERE played_at IS NULL AND pgn ~ '\[(UTC)?Date "[0-9]{4}-[0-9]{2}-[0-9]{2}"\]'
    LOOP
        BEGIN
            UPDATE games SET played_at = (g.day::date)::timestamp AT TIME ZONE 'UTC' WHERE id = g.id;
        EXCEPTION WHEN datetime_field_overflow OR invalid_datetime_format THEN
            NULL;
        END;
    END LOOP;
END
$$;
