-- Fase 3 (regras provisórias): modelos de contrato versionados, documentos emitidos imutáveis e CRM.

CREATE TABLE hammer_pilot.contract_templates (
  id text PRIMARY KEY,
  name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('service','supply','amendment','other')),
  version integer NOT NULL DEFAULT 1,
  active boolean NOT NULL DEFAULT true
);
CREATE TABLE hammer_pilot.contract_template_versions (
  template_id text NOT NULL REFERENCES hammer_pilot.contract_templates(id),
  version integer NOT NULL,
  body text NOT NULL,
  created_by text NOT NULL REFERENCES hammer_pilot.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (template_id, version)
);

CREATE TABLE hammer_pilot.contract_documents (
  id text PRIMARY KEY,
  template_id text NOT NULL,
  template_version integer NOT NULL,
  parent_id text REFERENCES hammer_pilot.contract_documents(id),
  title text NOT NULL,
  counterparty text NOT NULL,
  unit_id text NOT NULL REFERENCES hammer_pilot.units(id),
  starts_on date,
  ends_on date,
  adjustment_index text NOT NULL DEFAULT '',
  field_values jsonb NOT NULL,
  content text NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','issued','signed','cancelled')),
  created_by text NOT NULL REFERENCES hammer_pilot.users(id),
  issued_by text REFERENCES hammer_pilot.users(id),
  issued_at timestamptz,
  signed_on date,
  signature_ref text,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (template_id, template_version) REFERENCES hammer_pilot.contract_template_versions(template_id, version)
);
CREATE INDEX contract_documents_ends ON hammer_pilot.contract_documents(ends_on) WHERE status IN ('issued','signed');

-- O texto emitido é a cópia oficial: depois da emissão não pode mudar.
CREATE FUNCTION hammer_pilot.freeze_issued_contract() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status <> 'draft' AND (NEW.content IS DISTINCT FROM OLD.content OR NEW.field_values IS DISTINCT FROM OLD.field_values
    OR NEW.template_version IS DISTINCT FROM OLD.template_version) THEN
    RAISE EXCEPTION 'Contratos emitidos não podem ter o texto alterado.';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER contract_documents_frozen BEFORE UPDATE ON hammer_pilot.contract_documents
  FOR EACH ROW EXECUTE FUNCTION hammer_pilot.freeze_issued_contract();

CREATE TABLE hammer_pilot.crm_clients (
  id text PRIMARY KEY,
  name text NOT NULL,
  document text NOT NULL DEFAULT '',
  segment text NOT NULL DEFAULT '',
  contact_name text NOT NULL DEFAULT '',
  contact_email text NOT NULL DEFAULT '',
  owner_id text NOT NULL REFERENCES hammer_pilot.users(id),
  unit_id text NOT NULL REFERENCES hammer_pilot.units(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE hammer_pilot.crm_deals (
  id text PRIMARY KEY,
  client_id text NOT NULL REFERENCES hammer_pilot.crm_clients(id),
  title text NOT NULL,
  stage text NOT NULL DEFAULT 'lead' CHECK (stage IN ('lead','qualification','proposal','negotiation','won','lost')),
  value numeric(14,2) NOT NULL CHECK (value >= 0),
  expected_close date,
  lost_reason text NOT NULL DEFAULT '',
  owner_id text NOT NULL REFERENCES hammer_pilot.users(id),
  unit_id text NOT NULL REFERENCES hammer_pilot.units(id),
  contract_id text REFERENCES hammer_pilot.contract_documents(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE hammer_pilot.audit_events ADD COLUMN contract_id text REFERENCES hammer_pilot.contract_documents(id);

UPDATE hammer_pilot.profiles SET grants = grants || '[
  {"resource":"contratos.modelos","actions":["read","update"],"scope":[],"expiresOn":""},
  {"resource":"contratos.documentos","actions":["read","create","update","approve"],"scope":[],"expiresOn":""},
  {"resource":"comercial.crm","actions":["read","create","update"],"scope":[],"expiresOn":""}
]'::jsonb WHERE id = 'admin';
