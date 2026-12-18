-- Puzzles the bundled Stockfish rejects (apps/desktop/scripts/puzzle-check.mjs, seed/rejected.txt):
-- a weak solution, or a second answer the check would mark wrong. Kept, so numbers and attempts
-- stay, but no longer given out.
ALTER TABLE puzzles ADD COLUMN rejected boolean NOT NULL DEFAULT false;
