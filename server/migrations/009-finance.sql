-- Fase 2 (regras provisórias): títulos financeiros com parcelas, aprovações e baixas; compras com cotações.

ALTER TABLE hammer_pilot.audit_events DROP CONSTRAINT audit_events_category_check;
ALTER TABLE hammer_pilot.audit_events ADD CONSTRAINT audit_events_category_check CHECK (category IN (
  'projects','tasks','users','profiles','organization','records','hours','requests','approvals','settings','imports',
  'finance','purchases','contracts','people','payroll'));

CREATE TABLE hammer_pilot.finance_categories (
  id text PRIMARY KEY,
  code text NOT NULL,
  name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('income','expense')),
  active boolean NOT NULL DEFAULT true
);
CREATE UNIQUE INDEX finance_categories_code ON hammer_pilot.finance_categories(lower(code));
INSERT INTO hammer_pilot.finance_categories (id, code, name, kind) VALUES
  ('cat-servicos', '1.01', 'Receita de serviços', 'income'),
  ('cat-outras-receitas', '1.99', 'Outras receitas', 'income'),
  ('cat-fornecedores', '2.01', 'Fornecedores e serviços', 'expense'),
  ('cat-pessoal', '2.02', 'Pessoal e prestadores PJ', 'expense'),
  ('cat-impostos', '2.03', 'Impostos e taxas', 'expense'),
  ('cat-outras-despesas', '2.99', 'Outras despesas', 'expense');

CREATE TABLE hammer_pilot.bank_accounts (
  id text PRIMARY KEY,
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 80),
  bank text NOT NULL,
  active boolean NOT NULL DEFAULT true
);

CREATE TABLE hammer_pilot.finance_titles (
  id text PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('payable','receivable')),
  counterparty text NOT NULL,
  category_id text NOT NULL REFERENCES hammer_pilot.finance_categories(id),
  unit_id text NOT NULL REFERENCES hammer_pilot.units(id),
  document_ref text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  total numeric(14,2) NOT NULL CHECK (total > 0),
  issue_date date NOT NULL,
  created_by text NOT NULL REFERENCES hammer_pilot.users(id),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','partial','paid','cancelled')),
  approval_status text NOT NULL CHECK (approval_status IN ('pending','approved','rejected','notRequired')),
  required_approvals integer NOT NULL CHECK (required_approvals BETWEEN 0 AND 2),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX finance_titles_unit ON hammer_pilot.finance_titles(unit_id);
CREATE INDEX finance_titles_status ON hammer_pilot.finance_titles(status, kind);

CREATE TABLE hammer_pilot.finance_approvals (
  title_id text NOT NULL REFERENCES hammer_pilot.finance_titles(id),
  approver_id text NOT NULL REFERENCES hammer_pilot.users(id),
  decision text NOT NULL CHECK (decision IN ('approved','rejected')),
  decided_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (title_id, approver_id)
);

CREATE TABLE hammer_pilot.finance_installments (
  id text PRIMARY KEY,
  title_id text NOT NULL REFERENCES hammer_pilot.finance_titles(id),
  number integer NOT NULL CHECK (number BETWEEN 1 AND 60),
  due_date date NOT NULL,
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  paid_on date,
  bank_account_id text REFERENCES hammer_pilot.bank_accounts(id),
  settled_by text REFERENCES hammer_pilot.users(id),
  statement_ref text,
  UNIQUE (title_id, number),
  CHECK ((paid_on IS NULL) = (settled_by IS NULL))
);
CREATE INDEX finance_installments_due ON hammer_pilot.finance_installments(due_date) WHERE paid_on IS NULL;
CREATE UNIQUE INDEX finance_installments_statement ON hammer_pilot.finance_installments(bank_account_id, statement_ref)
  WHERE statement_ref IS NOT NULL;

CREATE TABLE hammer_pilot.purchase_requests (
  id text PRIMARY KEY,
  title text NOT NULL CHECK (char_length(title) BETWEEN 4 AND 100),
  description text NOT NULL DEFAULT '',
  unit_id text NOT NULL REFERENCES hammer_pilot.units(id),
  category_id text NOT NULL REFERENCES hammer_pilot.finance_categories(id),
  requester_id text NOT NULL REFERENCES hammer_pilot.users(id),
  needed_by date,
  status text NOT NULL DEFAULT 'quoting' CHECK (status IN ('quoting','approved','ordered','received','rejected','cancelled')),
  chosen_quote_id text,
  decided_by text REFERENCES hammer_pilot.users(id),
  decided_at timestamptz,
  justification text NOT NULL DEFAULT '',
  title_id text REFERENCES hammer_pilot.finance_titles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (decided_by IS NULL OR decided_by <> requester_id)
);
CREATE TABLE hammer_pilot.purchase_quotes (
  id text PRIMARY KEY,
  request_id text NOT NULL REFERENCES hammer_pilot.purchase_requests(id),
  supplier text NOT NULL,
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  delivery_days integer NOT NULL CHECK (delivery_days BETWEEN 0 AND 365),
  notes text NOT NULL DEFAULT '',
  created_by text NOT NULL REFERENCES hammer_pilot.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE hammer_pilot.purchase_requests ADD FOREIGN KEY (chosen_quote_id) REFERENCES hammer_pilot.purchase_quotes(id);
ALTER TABLE hammer_pilot.finance_titles ADD COLUMN purchase_id text REFERENCES hammer_pilot.purchase_requests(id);

ALTER TABLE hammer_pilot.audit_events
  ADD COLUMN finance_title_id text REFERENCES hammer_pilot.finance_titles(id),
  ADD COLUMN purchase_id text REFERENCES hammer_pilot.purchase_requests(id);

-- Converte os lançamentos genéricos do financeiro em títulos de parcela única e os retira do cadastro genérico.
INSERT INTO hammer_pilot.finance_titles (id, kind, counterparty, category_id, unit_id, document_ref, description, total, issue_date,
  created_by, status, approval_status, required_approvals, created_at, updated_at)
SELECT 'legado-' || id, CASE WHEN kind = 'Conta a receber' THEN 'receivable' ELSE 'payable' END,
  CASE WHEN char_length(reference) >= 2 THEN reference ELSE title END,
  CASE WHEN kind = 'Conta a receber' THEN 'cat-servicos' ELSE 'cat-outras-despesas' END,
  unit_id, '', title || CASE WHEN detail <> '' THEN E'\n' || detail ELSE '' END, amount, record_date, owner_id,
  CASE WHEN status = 'closed' THEN 'paid' ELSE 'open' END, 'notRequired', 0, updated_at, updated_at
FROM hammer_pilot.work_records
WHERE book = 'financeiro' AND archived_at IS NULL AND amount > 0 AND record_date IS NOT NULL;
INSERT INTO hammer_pilot.finance_installments (id, title_id, number, due_date, amount, paid_on, settled_by)
SELECT 'legado-' || w.id || '-1', 'legado-' || w.id, 1, w.record_date, w.amount,
  CASE WHEN w.status = 'closed' THEN w.record_date END, CASE WHEN w.status = 'closed' THEN w.owner_id END
FROM hammer_pilot.work_records w
WHERE w.book = 'financeiro' AND w.archived_at IS NULL AND w.amount > 0 AND w.record_date IS NOT NULL;
UPDATE hammer_pilot.work_records SET archived_at = now()
WHERE book = 'financeiro' AND archived_at IS NULL AND amount > 0 AND record_date IS NOT NULL;

-- O perfil protegido recebe aprovação, baixa e exportação no financeiro, e o novo recurso de pedidos de compra.
UPDATE hammer_pilot.profiles SET grants = (
  SELECT jsonb_agg(CASE WHEN grant_item->>'resource' = 'financeiro.lancamentos'
    THEN jsonb_set(grant_item, '{actions}', '["read","create","update","approve","execute","export"]'::jsonb) ELSE grant_item END)
  FROM jsonb_array_elements(grants) AS grant_item
) || '[{"resource":"compras.pedidos","actions":["read","create","update","approve"],"scope":[],"expiresOn":""}]'::jsonb
WHERE id = 'admin';
