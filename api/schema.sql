-- Mutanafisoon hosted API (Cloudflare D1).
-- No Quran text and no learner personal data are stored: learner ids are pseudonymous.

CREATE TABLE IF NOT EXISTS key_requests (
  id              TEXT PRIMARY KEY,
  created_at      TEXT NOT NULL,
  name            TEXT NOT NULL,
  email           TEXT NOT NULL,
  organization    TEXT,
  app_name        TEXT NOT NULL,
  app_url         TEXT,
  platform        TEXT NOT NULL,
  users_estimate  TEXT,
  use_case        TEXT NOT NULL,
  locale          TEXT NOT NULL DEFAULT 'ar',
  status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  decided_at      TEXT,
  app_id          TEXT,
  showcase_opt_in INTEGER NOT NULL DEFAULT 0,  -- owner consent to appear in the public showcase
  logo_url        TEXT
);
CREATE INDEX IF NOT EXISTS idx_key_requests_status ON key_requests (status, created_at);

CREATE TABLE IF NOT EXISTS apps (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  key_hash    TEXT NOT NULL UNIQUE,   -- SHA-256 (hex) of the API key; the key itself is never stored
  key_prefix  TEXT NOT NULL,
  time_zone   TEXT NOT NULL DEFAULT 'UTC',
  created_at  TEXT NOT NULL,
  request_id  TEXT,
  active      INTEGER NOT NULL DEFAULT 1,
  showcase_opt_in   INTEGER NOT NULL DEFAULT 0,  -- owner consent (can be withdrawn)
  showcase_approved INTEGER NOT NULL DEFAULT 0,  -- admin review
  logo_url    TEXT,                           -- https only
  public_url  TEXT                            -- https only
);

CREATE TABLE IF NOT EXISTS learner_state (
  app_id      TEXT NOT NULL,
  learner_id  TEXT NOT NULL,
  state       TEXT NOT NULL,          -- JSON LearnerState
  version     INTEGER NOT NULL DEFAULT 1,  -- optimistic concurrency
  updated_at  TEXT NOT NULL,
  PRIMARY KEY (app_id, learner_id)
);

CREATE TABLE IF NOT EXISTS rate_limits (
  bucket  TEXT NOT NULL,
  window  INTEGER NOT NULL,           -- window start, epoch seconds
  count   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket, window)
);

CREATE TABLE IF NOT EXISTS usage_daily (
  app_id  TEXT NOT NULL,
  day     TEXT NOT NULL,              -- UTC date
  events  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (app_id, day)
);

-- Every transactional email the API tries to send, and what happened to it.
CREATE TABLE IF NOT EXISTS email_log (
  id          TEXT PRIMARY KEY,
  created_at  TEXT NOT NULL,
  kind        TEXT NOT NULL,          -- admin_new_request | key_approved | request_rejected
  request_id  TEXT,
  recipient   TEXT NOT NULL,          -- 'admin' or the requester's address (already stored in key_requests)
  status      TEXT NOT NULL,          -- sent | failed | not_configured
  message_id  TEXT,
  error_code  TEXT
);
CREATE INDEX IF NOT EXISTS idx_email_log_request ON email_log (request_id, created_at);
