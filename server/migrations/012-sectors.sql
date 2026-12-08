-- Fase 6: Marketing e Sucesso e Atendimento deixam de depender da permissão de configurações e ganham recurso próprio.

UPDATE hammer_pilot.workspace_settings
SET enabled_areas = enabled_areas || ARRAY['marketing','sucesso']::text[]
WHERE NOT enabled_areas @> ARRAY['marketing','sucesso']::text[];

UPDATE hammer_pilot.profiles SET grants = grants || '[
  {"resource":"marketing","actions":["read"],"scope":[],"expiresOn":""},
  {"resource":"sucesso","actions":["read"],"scope":[],"expiresOn":""}
]'::jsonb WHERE id = 'admin';
