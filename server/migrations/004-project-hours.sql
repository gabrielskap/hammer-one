CREATE TABLE hammer_pilot.project_hours (
  id text PRIMARY KEY,
  project_id text NOT NULL REFERENCES hammer_pilot.projects(project_id),
  owner_id text NOT NULL REFERENCES hammer_pilot.users(id),
  title text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 100),
  kind text NOT NULL CHECK (kind IN ('Atividade', 'Reunião', 'Revisão')),
  worked_on date NOT NULL,
  duration_hundredths smallint NOT NULL CHECK (duration_hundredths BETWEEN 1 AND 2400),
  detail text NOT NULL DEFAULT '' CHECK (char_length(detail) <= 6000),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX project_hours_by_date ON hammer_pilot.project_hours (project_id, worked_on DESC, id);

ALTER TABLE hammer_pilot.audit_events
  ADD COLUMN hours_id text REFERENCES hammer_pilot.project_hours(id),
  DROP CONSTRAINT audit_events_category_check;
ALTER TABLE hammer_pilot.audit_events
  ADD CHECK (category IN ('projects','tasks','users','profiles','organization','records'));

UPDATE hammer_pilot.profiles
SET grants = grants || '[{"resource":"projetos.horas","actions":["read","create","update"],"scope":[],"expiresOn":""}]'::jsonb
WHERE id = 'admin';
