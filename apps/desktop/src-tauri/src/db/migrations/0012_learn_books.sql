-- Learn (v1.4), Books: each PDF the player opened from their own computer, kept on this computer
-- only. Only where the file is, never the book: `page` is the page left at, `positions` a JSON list
-- of {page, note, pgn, ply}, the boards saved with pages of the book.
CREATE TABLE learn_books (
    id         INTEGER PRIMARY KEY,
    path       TEXT NOT NULL UNIQUE,
    name       TEXT NOT NULL,
    title      TEXT NOT NULL DEFAULT '',
    pages      INTEGER NOT NULL DEFAULT 0,
    page       INTEGER NOT NULL DEFAULT 1,
    positions  TEXT NOT NULL DEFAULT '[]',
    updated_at INTEGER NOT NULL
);
