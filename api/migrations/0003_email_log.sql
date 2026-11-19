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
