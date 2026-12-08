ALTER TABLE boxes
  ADD COLUMN IF NOT EXISTS occurrence INTEGER NOT NULL DEFAULT 1
  CHECK (occurrence BETWEEN 1 AND 20);

ALTER TABLE boxes
  DROP CONSTRAINT IF EXISTS boxes_round_id_number_key;

CREATE UNIQUE INDEX IF NOT EXISTS boxes_round_number_occurrence_idx
  ON boxes (round_id, number, occurrence);
