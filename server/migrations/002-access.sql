CREATE TABLE hammer_pilot.profiles (
  id text PRIMARY KEY,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true,
  grants jsonb NOT NULL DEFAULT '[]'
);
CREATE UNIQUE INDEX profiles_name_ci ON hammer_pilot.profiles(lower(name));

CREATE TABLE hammer_pilot.user_profiles (
  user_id text NOT NULL REFERENCES hammer_pilot.users(id),
  profile_id text NOT NULL REFERENCES hammer_pilot.profiles(id),
  PRIMARY KEY (user_id, profile_id)
);
CREATE INDEX user_profiles_profile_idx ON hammer_pilot.user_profiles(profile_id);
CREATE INDEX sessions_user_idx ON hammer_pilot.sessions(user_id);

INSERT INTO hammer_pilot.profiles (id, name, description, grants) VALUES
('admin', 'Administração do piloto', 'Gerencia acessos e opera projetos e tarefas no piloto.', '[
  {"resource":"dashboard","actions":["read"],"scope":[],"expiresOn":""},
  {"resource":"tarefas","actions":["read"],"scope":[],"expiresOn":""},
  {"resource":"projetos","actions":["read","create","update"],"scope":[],"expiresOn":""},
  {"resource":"projetos.tarefas","actions":["read","create","update"],"scope":[],"expiresOn":""},
  {"resource":"users","actions":["read","create","update","deactivate"],"scope":[],"expiresOn":""},
  {"resource":"profiles","actions":["read","create","update","deactivate"],"scope":[],"expiresOn":""},
  {"resource":"organization","actions":["read","create","update","deactivate"],"scope":[],"expiresOn":""},
  {"resource":"audit","actions":["read"],"scope":[],"expiresOn":""}
]'),
('viewer', 'Consulta da unidade', 'Consulta projetos e tarefas da unidade vinculada e das subordinadas.', '[
  {"resource":"dashboard","actions":["read"],"scope":[],"expiresOn":""},
  {"resource":"tarefas","actions":["read"],"scope":[],"expiresOn":""},
  {"resource":"projetos","actions":["read"],"scope":[{"dimension":"unit","mode":"subject"}],"expiresOn":""},
  {"resource":"projetos.tarefas","actions":["read"],"scope":[{"dimension":"unit","mode":"subject"}],"expiresOn":""}
]');

INSERT INTO hammer_pilot.user_profiles (user_id, profile_id) SELECT id, role FROM hammer_pilot.users;
ALTER TABLE hammer_pilot.users DROP COLUMN role;

ALTER TABLE hammer_pilot.audit_events ALTER COLUMN project_id DROP NOT NULL;
ALTER TABLE hammer_pilot.audit_events DROP CONSTRAINT audit_events_category_check;
ALTER TABLE hammer_pilot.audit_events ADD CHECK (category IN ('projects','tasks','users','profiles','organization'));
