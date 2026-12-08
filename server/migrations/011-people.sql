-- Fase 4 (regras provisórias): cadastro funcional CLT/PJ, admissão, férias, desligamento e NF de PJ.
-- Benefícios e registro de ponto ficam para depois do levantamento com o DP.

CREATE TABLE hammer_pilot.employees (
  id text PRIMARY KEY,
  name text NOT NULL,
  cpf text NOT NULL CHECK (cpf ~ '^\d{11}$'),
  contract_type text NOT NULL CHECK (contract_type IN ('clt','pj')),
  role text NOT NULL,
  unit_id text NOT NULL REFERENCES hammer_pilot.units(id),
  user_id text UNIQUE REFERENCES hammer_pilot.users(id),
  admission_date date NOT NULL,
  weekly_hours integer NOT NULL CHECK (weekly_hours BETWEEN 1 AND 44),
  pay numeric(12,2) NOT NULL CHECK (pay >= 0),
  pj_cnpj text CHECK (pj_cnpj IS NULL OR pj_cnpj ~ '^\d{14}$'),
  termination_date date,
  termination_reason text,
  created_by text NOT NULL REFERENCES hammer_pilot.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((contract_type = 'pj') = (pj_cnpj IS NOT NULL)),
  CHECK (termination_date IS NULL OR termination_date >= admission_date)
);
CREATE UNIQUE INDEX employees_cpf_active ON hammer_pilot.employees(cpf) WHERE termination_date IS NULL;

CREATE TABLE hammer_pilot.admission_steps (
  employee_id text NOT NULL REFERENCES hammer_pilot.employees(id),
  position integer NOT NULL,
  step text NOT NULL,
  done_at timestamptz,
  done_by text REFERENCES hammer_pilot.users(id),
  PRIMARY KEY (employee_id, position)
);

CREATE TABLE hammer_pilot.vacation_requests (
  id text PRIMARY KEY,
  employee_id text NOT NULL REFERENCES hammer_pilot.employees(id),
  starts_on date NOT NULL,
  days integer NOT NULL CHECK (days BETWEEN 5 AND 30),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  requested_by text NOT NULL REFERENCES hammer_pilot.users(id),
  decided_by text REFERENCES hammer_pilot.users(id),
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (decided_by IS NULL OR decided_by <> requested_by)
);

CREATE TABLE hammer_pilot.pj_invoices (
  id text PRIMARY KEY,
  employee_id text NOT NULL REFERENCES hammer_pilot.employees(id),
  competence text NOT NULL CHECK (competence ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  document_ref text NOT NULL,
  finance_title_id text NOT NULL REFERENCES hammer_pilot.finance_titles(id),
  UNIQUE (employee_id, competence)
);

ALTER TABLE hammer_pilot.audit_events ADD COLUMN employee_id text REFERENCES hammer_pilot.employees(id);

UPDATE hammer_pilot.profiles SET grants = grants || '[
  {"resource":"rh-dp.colaboradores","actions":["read","create","update"],"scope":[],"expiresOn":""},
  {"resource":"rh-dp.ferias","actions":["read","approve"],"scope":[],"expiresOn":""},
  {"resource":"rh-dp.remuneracao","actions":["read","update"],"scope":[],"expiresOn":""}
]'::jsonb WHERE id = 'admin';
