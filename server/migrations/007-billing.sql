-- Fase 1 (regras provisórias): aprovação de horas, condições de cobrança, custo-hora e aprovação de medições.
--
-- Compatibilidade: o banco de homologação recebeu, fora das migrações, a revisão de horas e um modelo de medições
-- (colunas em work_records e a tabela measurement_submissions). Esta migração cria essas estruturas com as mesmas
-- definições quando não existem e as reaproveita quando já existem, para que todos os ambientes terminem iguais.

-- Revisão de horas. Lançamentos existentes ficam aprovados; os novos entram pendentes.
ALTER TABLE hammer_pilot.project_hours
  ADD COLUMN IF NOT EXISTS review_status text NOT NULL DEFAULT 'approved' CHECK (review_status IN ('pending','approved','returned')),
  ADD COLUMN IF NOT EXISTS reviewed_by text REFERENCES hammer_pilot.users(id),
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz;
ALTER TABLE hammer_pilot.project_hours ALTER COLUMN review_status SET DEFAULT 'pending';
CREATE INDEX project_hours_owner_day ON hammer_pilot.project_hours(owner_id, worked_on) WHERE archived_at IS NULL;

CREATE TABLE hammer_pilot.project_billing (
  project_id text PRIMARY KEY REFERENCES hammer_pilot.projects(project_id),
  client_name text NOT NULL CHECK (char_length(client_name) BETWEEN 2 AND 120),
  contract_ref text NOT NULL DEFAULT '',
  billing_mode text NOT NULL CHECK (billing_mode IN ('ust','pf','hour')),
  unit_price numeric(12,2) NOT NULL CHECK (unit_price >= 0),
  starts_on date,
  ends_on date,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (starts_on IS NULL OR ends_on IS NULL OR starts_on <= ends_on)
);

CREATE TABLE hammer_pilot.cost_rates (
  user_id text NOT NULL REFERENCES hammer_pilot.users(id),
  valid_from date NOT NULL,
  hourly_cost numeric(10,2) NOT NULL CHECK (hourly_cost >= 0),
  updated_by text NOT NULL REFERENCES hammer_pilot.users(id),
  PRIMARY KEY (user_id, valid_from)
);

-- Medições: situação, vínculos e a previsão de faturamento gerada pela medição aprovada.
ALTER TABLE hammer_pilot.work_records
  ADD COLUMN IF NOT EXISTS contract_record_id text REFERENCES hammer_pilot.work_records(id),
  ADD COLUMN IF NOT EXISTS unit_of_measure text,
  ADD COLUMN IF NOT EXISTS period_start date,
  ADD COLUMN IF NOT EXISTS period_end date,
  ADD COLUMN IF NOT EXISTS measurement_status text,
  ADD COLUMN IF NOT EXISTS source_measurement_id text REFERENCES hammer_pilot.work_records(id);
UPDATE hammer_pilot.work_records SET measurement_status = 'draft' WHERE book = 'projetos.medicoes' AND measurement_status IS NULL;

DO $measurements$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'work_records_measurement_fields_check' AND connamespace = 'hammer_pilot'::regnamespace) THEN
    ALTER TABLE hammer_pilot.work_records ADD CONSTRAINT work_records_measurement_fields_check CHECK (
      (book = 'projetos.medicoes' AND measurement_status IS NOT NULL AND measurement_status IN ('draft','pending','approved','returned'))
      OR (book <> 'projetos.medicoes' AND measurement_status IS NULL));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'work_records_measurement_links_check' AND connamespace = 'hammer_pilot'::regnamespace) THEN
    ALTER TABLE hammer_pilot.work_records ADD CONSTRAINT work_records_measurement_links_check CHECK (
      (contract_record_id IS NULL OR book = 'projetos.medicoes') AND (unit_of_measure IS NULL OR book = 'projetos.medicoes')
      AND (period_start IS NULL OR book = 'projetos.medicoes') AND (period_end IS NULL OR book = 'projetos.medicoes')
      AND (period_start IS NULL OR period_end IS NULL OR period_start <= period_end));
  END IF;
END
$measurements$;
CREATE UNIQUE INDEX IF NOT EXISTS work_records_measurement_forecast ON hammer_pilot.work_records(source_measurement_id)
  WHERE source_measurement_id IS NOT NULL;

-- Histórico de envios e decisões de cada medição.
CREATE TABLE IF NOT EXISTS hammer_pilot.measurement_submissions (
  id text PRIMARY KEY,
  measurement_id text NOT NULL REFERENCES hammer_pilot.work_records(id),
  revision integer NOT NULL CHECK (revision > 0),
  submitted_by text NOT NULL REFERENCES hammer_pilot.users(id),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','returned')),
  reviewed_by text REFERENCES hammer_pilot.users(id),
  reviewed_at timestamptz,
  review_note text NOT NULL DEFAULT '',
  UNIQUE (measurement_id, revision),
  CHECK ((status = 'pending' AND reviewed_by IS NULL AND reviewed_at IS NULL)
    OR (status <> 'pending' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND reviewed_by <> submitted_by))
);
CREATE INDEX IF NOT EXISTS measurement_submissions_record ON hammer_pilot.measurement_submissions(measurement_id, revision DESC);

-- O perfil protegido recebe as novas ações: aprovar horas e manter o custo-hora.
UPDATE hammer_pilot.profiles SET grants = (
  SELECT jsonb_agg(CASE WHEN grant_item->>'resource' = 'projetos.horas' AND NOT (grant_item->'actions' ? 'approve')
    THEN jsonb_set(grant_item, '{actions}', (grant_item->'actions') || '["approve"]'::jsonb) ELSE grant_item END)
  FROM jsonb_array_elements(grants) AS grant_item
) || '[{"resource":"projetos.custo-hora","actions":["read","update"],"scope":[],"expiresOn":""}]'::jsonb
WHERE id = 'admin';
