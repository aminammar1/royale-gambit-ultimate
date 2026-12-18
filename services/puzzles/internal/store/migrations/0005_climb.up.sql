-- The climb is kept per player (puzzle.Climb), so a miss steps back a little instead of to the
-- start. The rejected list is gone: the set's puzzles are all given out.
ALTER TABLE ratings ADD COLUMN climb integer NOT NULL DEFAULT -300;
ALTER TABLE puzzles DROP COLUMN rejected;
