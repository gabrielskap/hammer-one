-- =====================================================================================================
-- Hammer One · Limpeza da massa de teste (QA)
-- Banco: hammer_one_homologacao (PostgreSQL) · schema hammer_one
--
-- Remove o que qa_comercial_projetos_compras.sql gravou e também o que foi criado na tela durante os
-- testes dentro das unidades/projetos "QA" (cotações, previsões geradas, contas a pagar etc.).
--
-- hammer_one.audit_events só aceita inserção. Um registro que já aparece na auditoria (por exemplo, uma
-- hora aprovada na tela) não pode ser excluído: nesse caso o script o arquiva, cancela ou desativa, e
-- informa no final quantos ficaram.
-- =====================================================================================================
BEGIN;

DO $limpeza$
DECLARE
  r record;
BEGIN
  IF current_database() <> 'hammer_one_homologacao' THEN
    RAISE EXCEPTION 'Limpeza de teste: execute somente no banco hammer_one_homologacao (banco atual: %).', current_database();
  END IF;

  -- Conjuntos de teste -------------------------------------------------------------------------------
  CREATE TEMP TABLE qa_units    ON COMMIT DROP AS SELECT id FROM hammer_one.units WHERE id LIKE 'qa-%';
  CREATE TEMP TABLE qa_users    ON COMMIT DROP AS SELECT id FROM hammer_one.users WHERE id LIKE 'qa-user-%';
  CREATE TEMP TABLE qa_projects ON COMMIT DROP AS SELECT project_id AS id FROM hammer_one.projects WHERE project_id LIKE 'qa-proj-%';
  CREATE TEMP TABLE qa_purchases ON COMMIT DROP AS
    SELECT id FROM hammer_one.purchase_requests
    WHERE id LIKE 'qa-%' OR unit_id IN (SELECT id FROM qa_units) OR requester_id IN (SELECT id FROM qa_users);
  CREATE TEMP TABLE qa_titles ON COMMIT DROP AS
    SELECT id FROM hammer_one.finance_titles
    WHERE id LIKE 'qa-%' OR purchase_id IN (SELECT id FROM qa_purchases) OR unit_id IN (SELECT id FROM qa_units);
  CREATE TEMP TABLE qa_records ON COMMIT DROP AS
    SELECT id, source_measurement_id FROM hammer_one.work_records
    WHERE id LIKE 'qa-%' OR project_id IN (SELECT id FROM qa_projects)
      OR unit_id IN (SELECT id FROM qa_units) OR owner_id IN (SELECT id FROM qa_users);

  -- Comercial e CRM (não referenciado pela auditoria) ------------------------------------------------
  DELETE FROM hammer_one.crm_deals
  WHERE id LIKE 'qa-%' OR unit_id IN (SELECT id FROM qa_units) OR owner_id IN (SELECT id FROM qa_users)
     OR client_id IN (SELECT id FROM hammer_one.crm_clients
                      WHERE id LIKE 'qa-%' OR unit_id IN (SELECT id FROM qa_units) OR owner_id IN (SELECT id FROM qa_users));
  DELETE FROM hammer_one.crm_clients
  WHERE id LIKE 'qa-%' OR unit_id IN (SELECT id FROM qa_units) OR owner_id IN (SELECT id FROM qa_users);

  -- Compras e Fornecedores: solicitação + cotações + conta a pagar gerada -----------------------------
  FOR r IN SELECT id FROM qa_purchases LOOP
    BEGIN
      UPDATE hammer_one.purchase_requests SET chosen_quote_id = NULL, title_id = NULL WHERE id = r.id;
      DELETE FROM hammer_one.finance_approvals    WHERE title_id IN (SELECT id FROM hammer_one.finance_titles WHERE purchase_id = r.id);
      DELETE FROM hammer_one.finance_installments WHERE title_id IN (SELECT id FROM hammer_one.finance_titles WHERE purchase_id = r.id);
      DELETE FROM hammer_one.finance_titles       WHERE purchase_id = r.id;
      DELETE FROM hammer_one.purchase_quotes      WHERE request_id = r.id;
      DELETE FROM hammer_one.purchase_requests    WHERE id = r.id;
    EXCEPTION WHEN foreign_key_violation THEN
      UPDATE hammer_one.purchase_requests SET status = 'cancelled' WHERE id = r.id AND status IN ('quoting','approved','ordered');
      UPDATE hammer_one.finance_titles SET status = 'cancelled', updated_at = now()
      WHERE purchase_id = r.id AND status IN ('open','partial');
    END;
  END LOOP;

  -- Contas a pagar/receber restantes em unidades de teste
  FOR r IN SELECT t.id FROM qa_titles q JOIN hammer_one.finance_titles t ON t.id = q.id LOOP
    BEGIN
      DELETE FROM hammer_one.finance_approvals    WHERE title_id = r.id;
      DELETE FROM hammer_one.finance_installments WHERE title_id = r.id;
      DELETE FROM hammer_one.finance_titles       WHERE id = r.id;
    EXCEPTION WHEN foreign_key_violation THEN
      UPDATE hammer_one.finance_titles SET status = 'cancelled', updated_at = now() WHERE id = r.id AND status IN ('open','partial');
    END;
  END LOOP;

  -- Projetos e Operações -----------------------------------------------------------------------------
  -- Previsões geradas por medição primeiro, depois as medições e os demais registros.
  FOR r IN SELECT q.id FROM qa_records q JOIN hammer_one.work_records w ON w.id = q.id
           ORDER BY (w.source_measurement_id IS NULL), q.id LOOP
    BEGIN
      DELETE FROM hammer_one.measurement_submissions WHERE measurement_id = r.id;
      DELETE FROM hammer_one.attachments WHERE record_id = r.id;
      UPDATE hammer_one.work_records SET source_measurement_id = NULL WHERE source_measurement_id = r.id;
      UPDATE hammer_one.work_records SET contract_record_id = NULL WHERE contract_record_id = r.id;
      DELETE FROM hammer_one.work_records WHERE id = r.id;
    EXCEPTION WHEN foreign_key_violation THEN
      UPDATE hammer_one.work_records SET archived_at = coalesce(archived_at, now()) WHERE id = r.id;
    END;
  END LOOP;

  FOR r IN SELECT id FROM hammer_one.project_hours
           WHERE project_id IN (SELECT id FROM qa_projects) OR owner_id IN (SELECT id FROM qa_users) LOOP
    BEGIN
      DELETE FROM hammer_one.project_hours WHERE id = r.id;
    EXCEPTION WHEN foreign_key_violation THEN
      UPDATE hammer_one.project_hours SET archived_at = coalesce(archived_at, now()) WHERE id = r.id;
    END;
  END LOOP;

  -- Tarefas de projetos reais atribuídas a pessoas de teste ficam sem responsável.
  UPDATE hammer_one.tasks SET assignee_id = NULL, updated_at = now()
  WHERE assignee_id IN (SELECT id FROM qa_users) AND project_id NOT IN (SELECT id FROM qa_projects);
  FOR r IN SELECT id FROM hammer_one.tasks WHERE project_id IN (SELECT id FROM qa_projects) LOOP
    BEGIN
      DELETE FROM hammer_one.tasks WHERE id = r.id;
    EXCEPTION WHEN foreign_key_violation THEN
      UPDATE hammer_one.tasks SET archived_at = coalesce(archived_at, now()), updated_at = now() WHERE id = r.id;
    END;
  END LOOP;

  DELETE FROM hammer_one.project_billing WHERE project_id IN (SELECT id FROM qa_projects);
  DELETE FROM hammer_one.cost_rates WHERE user_id IN (SELECT id FROM qa_users);

  FOR r IN SELECT id FROM qa_projects LOOP
    BEGIN
      DELETE FROM hammer_one.projects WHERE project_id = r.id;
      DELETE FROM hammer_one.units WHERE id = r.id;
    EXCEPTION WHEN foreign_key_violation THEN
      UPDATE hammer_one.units SET active = false WHERE id = r.id;
    END;
  END LOOP;

  -- Pessoas e unidades de teste ----------------------------------------------------------------------
  DELETE FROM hammer_one.outbox WHERE recipient LIKE '%@qa.hammer.invalid';
  DELETE FROM hammer_one.notification_reads WHERE user_id IN (SELECT id FROM qa_users);
  DELETE FROM hammer_one.user_profiles WHERE user_id IN (SELECT id FROM qa_users);

  FOR r IN SELECT id FROM qa_users LOOP
    BEGIN
      DELETE FROM hammer_one.users WHERE id = r.id;
    EXCEPTION WHEN foreign_key_violation THEN
      UPDATE hammer_one.users SET active = false WHERE id = r.id;
    END;
  END LOOP;

  -- Filhas antes das mães.
  FOR r IN SELECT u.id FROM qa_units q JOIN hammer_one.units u ON u.id = q.id
           ORDER BY (u.type = 'project') DESC, (u.parent_id LIKE 'qa-%') DESC, u.id LOOP
    BEGIN
      DELETE FROM hammer_one.units WHERE id = r.id;
    EXCEPTION WHEN foreign_key_violation THEN
      UPDATE hammer_one.units SET active = false WHERE id = r.id;
    END;
  END LOOP;

  -- Resumo ------------------------------------------------------------------------------------------
  RAISE NOTICE 'Mantidos por estarem na auditoria (arquivados, cancelados ou desativados): unidades %, pessoas %, projetos %, registros %, horas %, tarefas %, compras %, títulos %',
    (SELECT count(*) FROM hammer_one.units WHERE id IN (SELECT id FROM qa_units)),
    (SELECT count(*) FROM hammer_one.users WHERE id IN (SELECT id FROM qa_users)),
    (SELECT count(*) FROM hammer_one.projects WHERE project_id IN (SELECT id FROM qa_projects)),
    (SELECT count(*) FROM hammer_one.work_records WHERE id IN (SELECT id FROM qa_records)),
    (SELECT count(*) FROM hammer_one.project_hours WHERE project_id IN (SELECT id FROM qa_projects) OR owner_id IN (SELECT id FROM qa_users)),
    (SELECT count(*) FROM hammer_one.tasks WHERE project_id IN (SELECT id FROM qa_projects)),
    (SELECT count(*) FROM hammer_one.purchase_requests WHERE id IN (SELECT id FROM qa_purchases)),
    (SELECT count(*) FROM hammer_one.finance_titles WHERE id IN (SELECT id FROM qa_titles));
END
$limpeza$;

COMMIT;
