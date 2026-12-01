-- Chess960 (Freestyle) games are filed too; every game before them is standard.
ALTER TABLE games ADD COLUMN variant text NOT NULL DEFAULT 'standard' CHECK (variant IN ('standard', 'chess960'));
