-- Showcase ("Apps using Mutanafisoon"): opt-in by the app owner, approved by the admin.
-- Feature removed on 2026-12-20. These columns are unused and are no longer in schema.sql.
ALTER TABLE key_requests ADD COLUMN showcase_opt_in INTEGER NOT NULL DEFAULT 0;
ALTER TABLE key_requests ADD COLUMN logo_url TEXT;
ALTER TABLE apps ADD COLUMN showcase_opt_in INTEGER NOT NULL DEFAULT 0;
ALTER TABLE apps ADD COLUMN showcase_approved INTEGER NOT NULL DEFAULT 0;
ALTER TABLE apps ADD COLUMN logo_url TEXT;
ALTER TABLE apps ADD COLUMN public_url TEXT;
