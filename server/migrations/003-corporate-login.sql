ALTER TABLE hammer_pilot.users
  ALTER COLUMN password_hash DROP NOT NULL,
  ADD COLUMN oidc_issuer text,
  ADD COLUMN oidc_subject text,
  ADD COLUMN oidc_confirmed_at timestamptz,
  ADD CONSTRAINT users_one_signin_method CHECK (
    (oidc_issuer IS NULL AND oidc_subject IS NULL AND oidc_confirmed_at IS NULL AND password_hash IS NOT NULL) OR
    (oidc_issuer IS NOT NULL AND oidc_subject IS NOT NULL AND password_hash IS NULL)
  );
CREATE UNIQUE INDEX users_corporate_identity ON hammer_pilot.users (oidc_issuer, oidc_subject);

ALTER TABLE hammer_pilot.sessions ADD COLUMN method text NOT NULL DEFAULT 'password' CHECK (method IN ('password','oidc'));

CREATE TABLE hammer_pilot.oidc_flows (
  token_hash text PRIMARY KEY,
  state text NOT NULL,
  nonce text NOT NULL,
  verifier text NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX oidc_flows_expiration ON hammer_pilot.oidc_flows (expires_at);
