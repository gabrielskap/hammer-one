-- Os módulos disponíveis são definidos pelo produto e protegidos pelos perfis.
ALTER TABLE hammer_one.workspace_settings DROP COLUMN enabled_areas;

-- Migra apenas as ações que ainda existem em Importações e Relatórios.
UPDATE hammer_one.profiles AS p
SET grants = (
  SELECT COALESCE(jsonb_agg(mapped.item ORDER BY previous.idx, mapped.priority), '[]'::jsonb)
  FROM jsonb_array_elements(p.grants) WITH ORDINALITY AS previous(item, idx)
  CROSS JOIN LATERAL (
    SELECT previous.item, 0 AS priority
    WHERE previous.item->>'resource' IS DISTINCT FROM 'organization'

    UNION ALL

    SELECT previous.item || jsonb_build_object('resource', 'importacoes.unidades', 'actions', ARRAY(
      SELECT value FROM jsonb_array_elements_text(previous.item->'actions') AS action(value)
      WHERE value IN ('read', 'create')
    )), 1
    WHERE previous.item->>'resource' = 'organization'
      AND (previous.item->'actions') ?| ARRAY['read', 'create']

    UNION ALL

    SELECT previous.item || jsonb_build_object('resource', 'relatorios.unidades', 'actions', ARRAY['read']), 2
    WHERE previous.item->>'resource' = 'organization' AND (previous.item->'actions') ? 'read'
  ) AS mapped(item, priority)
)
WHERE p.grants @> '[{"resource":"organization"}]'::jsonb;
