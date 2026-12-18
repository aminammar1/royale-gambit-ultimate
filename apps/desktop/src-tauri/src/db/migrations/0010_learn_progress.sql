-- Learn (v1.4): where the player is in each lesson of the Path, kept on this computer only.
-- `at` is the step or puzzle shown (the steps first, then the puzzles); `solved` has one mark per
-- puzzle: '.' not yet, 'f' at the first try, 's' after a hint, a retry or the solution.
CREATE TABLE learn_progress (
    lesson     TEXT PRIMARY KEY,
    at         INTEGER NOT NULL,
    solved     TEXT NOT NULL,
    done       INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL
);
