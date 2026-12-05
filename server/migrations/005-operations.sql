CREATE TABLE hammer_pilot.workspace_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  workspace_name text NOT NULL,
  time_zone text NOT NULL CHECK (time_zone IN ('America/Sao_Paulo', 'America/Manaus', 'UTC')),
  enabled_areas text[] NOT NULL
);

INSERT INTO hammer_pilot.workspace_settings (workspace_name, time_zone, enabled_areas)
VALUES ('Hammer One', 'America/Sao_Paulo', ARRAY[
  'diretoria','financeiro','rh-dp','comercial','licitacoes','contratos','projetos','compras','logistica','patrimonio',
  'estoque','ti','juridico','compliance','fiscal','importacoes','solicitacoes','documentos','portal','tarefas',
  'conhecimento','automacoes','relatorios','portais','assistente'
]);

CREATE TABLE hammer_pilot.work_records (
  id text PRIMARY KEY,
  book text NOT NULL CHECK (book IN ('financeiro','comercial','contratos','compras','rh-dp','documentos','conhecimento',
    'projetos.medicoes','projetos.custos','projetos.faturamento','relatorios.metas')),
  project_id text REFERENCES hammer_pilot.projects(project_id),
  unit_id text NOT NULL REFERENCES hammer_pilot.units(id),
  owner_id text NOT NULL REFERENCES hammer_pilot.users(id),
  title text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 100),
  kind text NOT NULL,
  reference text NOT NULL DEFAULT '',
  record_date date,
  amount numeric(12,2) CHECK (amount >= 0),
  status text NOT NULL CHECK (status IN ('draft','tracking','closed')),
  detail text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((book LIKE 'projetos.%') = (project_id IS NOT NULL))
);
CREATE INDEX work_records_book_project ON hammer_pilot.work_records(book, project_id);
CREATE INDEX work_records_unit ON hammer_pilot.work_records(unit_id);

CREATE TABLE hammer_pilot.internal_requests (
  id text PRIMARY KEY,
  title text NOT NULL CHECK (char_length(title) BETWEEN 4 AND 100),
  description text NOT NULL CHECK (char_length(description) BETWEEN 10 AND 600),
  owner_id text NOT NULL REFERENCES hammer_pilot.users(id),
  unit_id text NOT NULL REFERENCES hammer_pilot.units(id),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','returned')),
  opened_on date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by text REFERENCES hammer_pilot.users(id),
  CHECK (
    (status = 'pending' AND reviewed_at IS NULL AND reviewed_by IS NULL)
    OR (status <> 'pending' AND reviewed_at IS NOT NULL AND reviewed_by IS NOT NULL AND reviewed_by <> owner_id)
  )
);
CREATE INDEX internal_requests_owner ON hammer_pilot.internal_requests(owner_id);
CREATE INDEX internal_requests_unit ON hammer_pilot.internal_requests(unit_id);

CREATE TABLE hammer_pilot.notification_reads (
  user_id text PRIMARY KEY REFERENCES hammer_pilot.users(id),
  last_seen timestamptz NOT NULL
);

CREATE TABLE hammer_pilot.import_batches (
  id text PRIMARY KEY,
  destination text NOT NULL CHECK (destination IN ('units','services')),
  source_label text NOT NULL,
  actor_id text NOT NULL REFERENCES hammer_pilot.users(id),
  unit_id text NOT NULL REFERENCES hammer_pilot.units(id),
  imported integer NOT NULL CHECK (imported BETWEEN 0 AND 500),
  duplicate integer NOT NULL CHECK (duplicate BETWEEN 0 AND 500),
  invalid integer NOT NULL CHECK (invalid BETWEEN 0 AND 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (imported + duplicate + invalid BETWEEN 1 AND 500)
);
CREATE INDEX import_batches_recent ON hammer_pilot.import_batches(created_at DESC);
CREATE TABLE hammer_pilot.import_entries (
  batch_id text NOT NULL REFERENCES hammer_pilot.import_batches(id),
  row_number integer NOT NULL CHECK (row_number BETWEEN 1 AND 500),
  unit_id text REFERENCES hammer_pilot.units(id),
  service_code text,
  description text NOT NULL DEFAULT '',
  PRIMARY KEY (batch_id, row_number),
  CHECK ((unit_id IS NOT NULL) <> (service_code IS NOT NULL))
);
CREATE TABLE hammer_pilot.service_catalog (
  code text PRIMARY KEY,
  name text NOT NULL,
  description text NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX service_catalog_code_ci ON hammer_pilot.service_catalog(lower(code));
ALTER TABLE hammer_pilot.import_entries
  ADD FOREIGN KEY (service_code) REFERENCES hammer_pilot.service_catalog(code);

ALTER TABLE hammer_pilot.audit_events
  ADD COLUMN record_id text REFERENCES hammer_pilot.work_records(id),
  ADD COLUMN request_id text REFERENCES hammer_pilot.internal_requests(id),
  ADD COLUMN import_id text REFERENCES hammer_pilot.import_batches(id),
  DROP CONSTRAINT audit_events_category_check;
ALTER TABLE hammer_pilot.audit_events
  ADD CHECK (category IN ('projects','tasks','users','profiles','organization','records','hours','requests','approvals','settings','imports'));
UPDATE hammer_pilot.audit_events SET category = 'hours' WHERE hours_id IS NOT NULL;

UPDATE hammer_pilot.profiles
SET grants = grants || (
  SELECT jsonb_agg(jsonb_build_object('resource', resource, 'actions', to_jsonb(actions), 'scope', '[]'::jsonb, 'expiresOn', ''))
  FROM (VALUES
    ('settings', ARRAY['read','update']), ('approvals', ARRAY['read','approve']),
    ('solicitacoes', ARRAY['read','create']), ('importacoes', ARRAY['read','create','execute']),
    ('portal', ARRAY['read']), ('relatorios', ARRAY['read','export']),
    ('financeiro', ARRAY['read']), ('financeiro.lancamentos', ARRAY['read','create','update']),
    ('comercial', ARRAY['read','create','update']), ('contratos', ARRAY['read','create','update']),
    ('compras', ARRAY['read','create','update']), ('rh-dp', ARRAY['read','create','update']),
    ('documentos', ARRAY['read','create','update']), ('conhecimento', ARRAY['read','create','update']),
    ('projetos.medicoes', ARRAY['read','create','update']), ('projetos.custos', ARRAY['read','create','update']),
    ('projetos.faturamento', ARRAY['read','create','update']), ('relatorios.metas', ARRAY['read','create','update']),
    ('diretoria', ARRAY['read']), ('licitacoes', ARRAY['read']), ('logistica', ARRAY['read']), ('patrimonio', ARRAY['read']),
    ('estoque', ARRAY['read']), ('ti', ARRAY['read']), ('juridico', ARRAY['read']), ('compliance', ARRAY['read']),
    ('fiscal', ARRAY['read']), ('automacoes', ARRAY['read']), ('portais', ARRAY['read']), ('assistente', ARRAY['read'])
  ) AS supported(resource, actions)
)
WHERE id = 'admin';
