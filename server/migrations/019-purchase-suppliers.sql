CREATE TABLE IF NOT EXISTS hammer_one.purchase_suppliers (
  id text PRIMARY KEY,
  name text NOT NULL,
  cnpj text NOT NULL UNIQUE,
  category text NOT NULL,
  contact text NOT NULL
);

ALTER TABLE hammer_one.purchase_quotes
  ADD COLUMN IF NOT EXISTS supplier_id text REFERENCES hammer_one.purchase_suppliers(id);

CREATE INDEX IF NOT EXISTS purchase_quotes_supplier ON hammer_one.purchase_quotes(supplier_id) WHERE supplier_id IS NOT NULL;

ALTER TABLE hammer_one.purchase_requests ADD COLUMN IF NOT EXISTS expected_delivery date;
