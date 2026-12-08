-- Cadastro institucional da empresa, configurações de integrações/APIs e parametrização de aceite LGPD.

CREATE TABLE IF NOT EXISTS hammer_one.company_profile (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  trade_name text NOT NULL DEFAULT '',
  legal_name text NOT NULL DEFAULT '',
  cnpj text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  website text NOT NULL DEFAULT '',
  zip_code text NOT NULL DEFAULT '',
  address text NOT NULL DEFAULT '',
  city_state text NOT NULL DEFAULT '',
  legal_representative text NOT NULL DEFAULT '',
  representative_cpf text NOT NULL DEFAULT '',
  business_hours text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO hammer_one.company_profile (singleton) VALUES (true) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS hammer_one.integration_configs (
  id text PRIMARY KEY,
  provider text NOT NULL DEFAULT '',
  enabled boolean NOT NULL DEFAULT false,
  environment text NOT NULL DEFAULT 'production' CHECK (environment IN ('production','sandbox')),
  endpoint_url text NOT NULL DEFAULT '',
  account_identifier text NOT NULL DEFAULT '',
  api_key_encrypted text NOT NULL DEFAULT '',
  api_key_hint text NOT NULL DEFAULT '',
  api_secret_encrypted text NOT NULL DEFAULT '',
  api_secret_hint text NOT NULL DEFAULT '',
  extra_headers text NOT NULL DEFAULT '',
  last_tested_at timestamptz,
  last_test_status text NOT NULL DEFAULT '',
  last_test_message text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS hammer_one.lgpd_policy (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  enabled boolean NOT NULL DEFAULT false,
  title text NOT NULL DEFAULT 'Termo de Privacidade e Proteção de Dados (LGPD)',
  version text NOT NULL DEFAULT '1.0',
  content text NOT NULL DEFAULT '',
  dpo_name text NOT NULL DEFAULT '',
  dpo_email text NOT NULL DEFAULT '',
  target_mode text NOT NULL DEFAULT 'all' CHECK (target_mode IN ('all','profiles','units','users')),
  target_ids text[] NOT NULL DEFAULT '{}',
  require_on_version_change boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO hammer_one.lgpd_policy (singleton) VALUES (true) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS hammer_one.lgpd_acceptances (
  user_id text NOT NULL REFERENCES hammer_one.users(id) ON DELETE CASCADE,
  term_version text NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  ip_address text NOT NULL DEFAULT '',
  user_agent text NOT NULL DEFAULT '',
  PRIMARY KEY (user_id, term_version)
);
CREATE INDEX IF NOT EXISTS lgpd_acceptances_version_idx ON hammer_one.lgpd_acceptances(term_version, accepted_at DESC);
