CREATE TABLE IF NOT EXISTS rounds (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL DEFAULT 'Contribution round',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_paused BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  archived_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS rounds_one_active
  ON rounds (is_active)
  WHERE is_active = TRUE;

CREATE TABLE IF NOT EXISTS boxes (
  id UUID PRIMARY KEY,
  round_id UUID NOT NULL REFERENCES rounds(id),
  number INTEGER NOT NULL CHECK (number > 0),
  occurrence INTEGER NOT NULL DEFAULT 1 CHECK (occurrence BETWEEN 1 AND 20),
  display_order INTEGER NOT NULL CHECK (display_order >= 0),
  current_pick_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS boxes_round_number_occurrence_idx
  ON boxes (round_id, number, occurrence);

CREATE INDEX IF NOT EXISTS boxes_round_order
  ON boxes (round_id, display_order, created_at);

CREATE TABLE IF NOT EXISTS picks (
  id UUID PRIMARY KEY,
  round_id UUID NOT NULL REFERENCES rounds(id),
  box_id UUID NOT NULL REFERENCES boxes(id),
  number INTEGER NOT NULL CHECK (number > 0),
  claimer_name TEXT NOT NULL CHECK (length(claimer_name) BETWEEN 1 AND 100),
  visitor_id UUID NOT NULL,
  picked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  released_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS picks_one_active_per_box
  ON picks (box_id)
  WHERE released_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS picks_one_active_per_visitor_per_round
  ON picks (round_id, visitor_id)
  WHERE released_at IS NULL;

CREATE INDEX IF NOT EXISTS picks_round_picked_at
  ON picks (round_id, picked_at DESC);

ALTER TABLE boxes
  DROP CONSTRAINT IF EXISTS boxes_current_pick_fk;

ALTER TABLE boxes
  ADD CONSTRAINT boxes_current_pick_fk
  FOREIGN KEY (current_pick_id) REFERENCES picks(id)
  DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE IF NOT EXISTS audit_log (
  id BIGSERIAL PRIMARY KEY,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('admin', 'visitor', 'system')),
  actor_id TEXT,
  action TEXT NOT NULL,
  subject_id UUID,
  before_data JSONB,
  after_data JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS audit_log_created_at
  ON audit_log (created_at DESC);

CREATE TABLE IF NOT EXISTS notification_outbox (
  id UUID PRIMARY KEY,
  pick_id UUID NOT NULL UNIQUE REFERENCES picks(id),
  payload JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sending', 'sent', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  locked_at TIMESTAMPTZ,
  last_error TEXT,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS notification_outbox_due
  ON notification_outbox (status, next_attempt_at);
