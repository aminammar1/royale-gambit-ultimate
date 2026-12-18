ALTER TABLE puzzles ADD COLUMN rejected boolean NOT NULL DEFAULT false;
ALTER TABLE ratings DROP COLUMN climb;
