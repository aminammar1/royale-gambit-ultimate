-- An over-the-board import may ask for the tournaments of some years only.
ALTER TABLE import_jobs ADD COLUMN from_year integer, ADD COLUMN to_year integer;
