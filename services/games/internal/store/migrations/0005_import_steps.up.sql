-- What an import is doing between games: waiting its turn behind another import from the same
-- site, and for an over-the-board import the tournaments read of those found.
ALTER TABLE import_jobs ADD COLUMN waiting boolean NOT NULL DEFAULT false,
    ADD COLUMN searched integer, ADD COLUMN to_search integer;
