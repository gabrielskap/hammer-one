-- Serviços de apoio: anexos de registros e fila de e-mails transacionais.

CREATE TABLE hammer_pilot.attachments (
  id text PRIMARY KEY,
  record_id text NOT NULL REFERENCES hammer_pilot.work_records(id),
  file_name text NOT NULL CHECK (char_length(file_name) BETWEEN 1 AND 160),
  content_type text NOT NULL,
  size_bytes integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 1048576),
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  uploaded_by text NOT NULL REFERENCES hammer_pilot.users(id),
  uploaded_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz
);
CREATE INDEX attachments_record ON hammer_pilot.attachments(record_id) WHERE archived_at IS NULL;

CREATE TABLE hammer_pilot.outbox (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  recipient text NOT NULL,
  subject text NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 200),
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  attempts integer NOT NULL DEFAULT 0,
  last_error text
);
CREATE INDEX outbox_pending ON hammer_pilot.outbox(id) WHERE sent_at IS NULL;
