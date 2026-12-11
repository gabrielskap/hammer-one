CREATE TABLE IF NOT EXISTS hammer_one.crm_entries (
  id text PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('proposal', 'activity', 'goal')),
  title text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 120),
  entry_date date,
  value numeric(14,2) NOT NULL DEFAULT 0 CHECK (value >= 0),
  notes text NOT NULL DEFAULT '',
  deal_id text REFERENCES hammer_one.crm_deals(id),
  client_id text REFERENCES hammer_one.crm_clients(id),
  previous_id text UNIQUE REFERENCES hammer_one.crm_entries(id),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  status text NOT NULL,
  recipient text NOT NULL DEFAULT '',
  sent_on date,
  activity_type text NOT NULL DEFAULT '',
  owner_id text NOT NULL REFERENCES hammer_one.users(id),
  unit_id text NOT NULL REFERENCES hammer_one.units(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind = 'proposal' AND deal_id IS NOT NULL AND client_id IS NULL AND status IN ('draft', 'sent', 'accepted', 'declined')
          AND ((sent_on IS NULL) = (status = 'draft')) AND ((revision = 1) = (previous_id IS NULL)))
      OR (kind = 'activity' AND deal_id IS NULL AND client_id IS NOT NULL AND status IN ('pending', 'done')
          AND activity_type <> '' AND entry_date IS NOT NULL AND previous_id IS NULL AND sent_on IS NULL)
      OR (kind = 'goal' AND deal_id IS NULL AND client_id IS NULL AND status = 'active'
          AND entry_date IS NOT NULL AND previous_id IS NULL AND sent_on IS NULL))
);

CREATE INDEX IF NOT EXISTS crm_entries_deal ON hammer_one.crm_entries(deal_id) WHERE deal_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS crm_entries_client ON hammer_one.crm_entries(client_id) WHERE client_id IS NOT NULL;