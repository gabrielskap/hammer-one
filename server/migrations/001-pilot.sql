CREATE TABLE hammer_pilot.units (
  id text PRIMARY KEY,
  name text NOT NULL,
  code text NOT NULL,
  type text NOT NULL CHECK (type IN ('company','branch','department','costCenter','position','team','project')),
  parent_id text REFERENCES hammer_pilot.units(id),
  active boolean NOT NULL DEFAULT true,
  CHECK (parent_id IS DISTINCT FROM id)
);
CREATE UNIQUE INDEX units_code_ci ON hammer_pilot.units (lower(code));
CREATE INDEX units_parent_idx ON hammer_pilot.units(parent_id);

CREATE TABLE hammer_pilot.users (
  id text PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL,
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('admin','viewer')),
  unit_id text NOT NULL REFERENCES hammer_pilot.units(id),
  active boolean NOT NULL DEFAULT true
);
CREATE UNIQUE INDEX users_email_ci ON hammer_pilot.users(lower(email));

CREATE TABLE hammer_pilot.sessions (
  token_hash text PRIMARY KEY,
  user_id text NOT NULL REFERENCES hammer_pilot.users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_expires_idx ON hammer_pilot.sessions(expires_at);

CREATE TABLE hammer_pilot.projects (
  project_id text PRIMARY KEY REFERENCES hammer_pilot.units(id),
  owner_id text REFERENCES hammer_pilot.users(id),
  starts_on date,
  due_on date,
  description text NOT NULL DEFAULT '',
  CHECK (starts_on IS NULL OR due_on IS NULL OR starts_on <= due_on)
);

CREATE TABLE hammer_pilot.tasks (
  id text PRIMARY KEY,
  project_id text NOT NULL REFERENCES hammer_pilot.projects(project_id),
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  assignee_id text REFERENCES hammer_pilot.users(id),
  due_on date,
  status text NOT NULL CHECK (status IN ('todo','inProgress','done'))
);
CREATE INDEX tasks_project_idx ON hammer_pilot.tasks(project_id);

CREATE TABLE hammer_pilot.audit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id text NOT NULL REFERENCES hammer_pilot.users(id),
  project_id text NOT NULL REFERENCES hammer_pilot.projects(project_id),
  task_id text REFERENCES hammer_pilot.tasks(id),
  category text NOT NULL CHECK (category IN ('projects','tasks')),
  title text NOT NULL,
  detail text NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);
