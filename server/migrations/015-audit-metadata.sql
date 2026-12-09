ALTER TABLE hammer_one.audit_events ADD COLUMN metadata jsonb NOT NULL DEFAULT '{}'::jsonb;
