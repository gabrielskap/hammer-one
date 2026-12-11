-- =====================================================================================================
-- Hammer One · Massa de teste (QA) para homologação
-- Menus: Comercial e CRM · Projetos e Operações · Compras e Fornecedores
-- Banco: hammer_one_homologacao (PostgreSQL) · schema hammer_one
--
-- Como usar
--   1. (Opcional) Em v_email, no bloco da seção 1, informe a conta que fará os testes na tela.
--      Em branco, o script usa a primeira conta ativa com o perfil 'admin'.
--   2. Rode o arquivo inteiro (psql, pgAdmin ou DBeaver). A seção 1 grava a massa; a seção 3 confere
--      cada funcionalidade e devolve OK/FALHA.
--   3. Siga o roteiro da seção 2 na aplicação, entrando com a conta de teste.
--   4. Para remover tudo: docs/qa/qa_limpeza_homologacao.sql
--
-- Cuidados
--   - O script recusa rodar em outro banco que não seja hammer_one_homologacao.
--   - Pode ser executado mais de uma vez: os registros com id "qa-..." já existentes são mantidos.
--   - Não grava em hammer_one.audit_events (a tabela só aceita inserção e travaria a limpeza).
--   - As pessoas "QA ..." não têm senha nem perfil: não conseguem entrar no sistema. Elas existem para
--     que a conta de teste possa aprovar o que outra pessoa solicitou (segregação de funções).
--     Os e-mails usam o domínio reservado .invalid, que nunca recebe mensagens.
--   - As datas são relativas ao dia da execução (D = current_date).
-- =====================================================================================================


-- =====================================================================================================
-- SEÇÃO 1 · MASSA DE TESTE
-- =====================================================================================================
BEGIN;

DO $qa$
DECLARE
  -- >>> Conta que fará os testes na tela. Em branco: primeira conta ativa com o perfil 'admin'.
  v_email      text := '';

  v_admin      text;
  v_admin_unit text;
  v_root       text;
  v_cat        text;
  v_cat2       text;
  d            date := current_date;
BEGIN
  IF current_database() <> 'hammer_one_homologacao' THEN
    RAISE EXCEPTION 'Script de teste: execute somente no banco hammer_one_homologacao (banco atual: %).', current_database();
  END IF;

  IF v_email <> '' THEN
    SELECT id, unit_id INTO v_admin, v_admin_unit FROM hammer_one.users WHERE lower(email) = lower(v_email) AND active;
  ELSE
    SELECT u.id, u.unit_id INTO v_admin, v_admin_unit
    FROM hammer_one.users u JOIN hammer_one.user_profiles up ON up.user_id = u.id AND up.profile_id = 'admin'
    WHERE u.active AND u.id NOT LIKE 'qa-%' ORDER BY u.id LIMIT 1;
  END IF;
  IF v_admin IS NULL THEN
    RAISE EXCEPTION 'Conta de teste não encontrada. Preencha v_email com o e-mail de uma conta ativa.';
  END IF;

  SELECT id INTO v_root FROM hammer_one.units
  WHERE type = 'company' AND active AND id NOT LIKE 'qa-%' ORDER BY (parent_id IS NULL) DESC, id LIMIT 1;
  IF v_root IS NULL THEN
    RAISE EXCEPTION 'Nenhuma unidade ativa do tipo empresa encontrada para pendurar as unidades de teste.';
  END IF;

  SELECT id INTO v_cat FROM hammer_one.finance_categories
  WHERE kind = 'expense' AND active ORDER BY (id = 'cat-fornecedores') DESC, code LIMIT 1;
  IF v_cat IS NULL THEN
    RAISE EXCEPTION 'Nenhuma categoria de despesa ativa em hammer_one.finance_categories.';
  END IF;
  SELECT id INTO v_cat2 FROM hammer_one.finance_categories
  WHERE kind = 'expense' AND active AND id <> v_cat ORDER BY (id = 'cat-outras-despesas') DESC, code LIMIT 1;
  v_cat2 := coalesce(v_cat2, v_cat);

  RAISE NOTICE 'Conta de teste: % · unidade raiz: % · categorias: %, %', v_admin, v_root, v_cat, v_cat2;

  -- ---------------------------------------------------------------------------------------------------
  -- Estrutura: unidades e pessoas de teste
  -- ---------------------------------------------------------------------------------------------------
  INSERT INTO hammer_one.units (id, name, code, type, parent_id, active) VALUES
    ('qa-dep-comercial', 'QA · Comercial',                 'QA-COM', 'department', v_root, true),
    ('qa-dep-operacoes', 'QA · Operações',                 'QA-OPS', 'department', v_root, true),
    ('qa-cc-compras',    'QA · Compras (centro de custo)', 'QA-CMP', 'costCenter', v_root, true),
    ('qa-dep-inativo',   'QA · Unidade inativa',           'QA-INA', 'department', v_root, false)
  ON CONFLICT DO NOTHING;

  -- Sem senha e com identidade corporativa fictícia: nenhuma dessas pessoas consegue entrar.
  -- O emissor precisa ser uma URL: o front valida identity.issuer como URL e recusa o workspace inteiro se não for.
  INSERT INTO hammer_one.users (id, name, email, password_hash, oidc_issuer, oidc_subject, unit_id, active) VALUES
    ('qa-user-ana',     'QA Ana Souza (Comercial)',    'ana.souza@qa.hammer.invalid',    NULL, 'https://qa-sem-login.invalid', 'qa-user-ana',     'qa-dep-comercial', true),
    ('qa-user-bruno',   'QA Bruno Lima (Operações)',   'bruno.lima@qa.hammer.invalid',   NULL, 'https://qa-sem-login.invalid', 'qa-user-bruno',   'qa-dep-operacoes', true),
    ('qa-user-carla',   'QA Carla Mendes (Compras)',   'carla.mendes@qa.hammer.invalid', NULL, 'https://qa-sem-login.invalid', 'qa-user-carla',   'qa-cc-compras',    true),
    ('qa-user-inativo', 'QA Diego Rocha (inativo)',    'diego.rocha@qa.hammer.invalid',  NULL, 'https://qa-sem-login.invalid', 'qa-user-inativo', 'qa-dep-operacoes', false)
  ON CONFLICT DO NOTHING;
  -- Corrige execuções anteriores deste script, que gravaram um emissor fora do formato de URL.
  UPDATE hammer_one.users SET oidc_issuer = 'https://qa-sem-login.invalid'
  WHERE id LIKE 'qa-user-%' AND oidc_issuer = 'qa-sem-login';

  -- ===================================================================================================
  -- COMERCIAL E CRM · clientes e funil de oportunidades
  -- ===================================================================================================
  INSERT INTO hammer_one.crm_clients (id, name, document, segment, contact_name, contact_email, owner_id, unit_id, created_at) VALUES
    ('qa-cli-01', 'QA Construtora Horizonte Ltda',      '11222333000181', 'Construção civil', 'Marina Lopes', 'marina.lopes@qa.hammer.invalid', 'qa-user-ana',   'qa-dep-comercial', now() - interval '120 days'),
    ('qa-cli-02', 'QA Rede Saúde Vida S.A.',            '45278190000141', 'Saúde',            'Rafael Dias',  'rafael.dias@qa.hammer.invalid',  v_admin,         'qa-dep-comercial', now() - interval '90 days'),
    ('qa-cli-03', 'QA Prefeitura Municipal de Exemplo', '',               'Setor público',    '',             '',                               'qa-user-ana',   'qa-dep-comercial', now() - interval '60 days'),
    ('qa-cli-04', 'QA Logística Norte Ltda',            '09876543000141', 'Logística',        'Paulo Mendes', 'paulo.mendes@qa.hammer.invalid', 'qa-user-bruno', 'qa-dep-operacoes', now() - interval '45 days'),
    ('qa-cli-05', 'QA Agro Cerrado Cooperativa',        '33445566000186', 'Agronegócio',      'Lúcia Prado',  'lucia.prado@qa.hammer.invalid',  'qa-user-ana',   'qa-dep-comercial', now() - interval '10 days')
  ON CONFLICT DO NOTHING;

  -- Todas as etapas do funil; valores e previsões cobrem os casos de borda (zero, sem data, data vencida).
  INSERT INTO hammer_one.crm_deals (id, client_id, title, stage, value, expected_close, lost_reason, owner_id, unit_id, updated_at) VALUES
    ('qa-opp-01', 'qa-cli-01', 'Portal do cliente · fase 2',      'lead',          48000.00, d + 60, '', 'qa-user-ana',   'qa-dep-comercial', now() - interval '2 days'),
    ('qa-opp-02', 'qa-cli-02', 'Prontuário eletrônico · piloto',  'lead',              0.00, NULL,   '', v_admin,         'qa-dep-comercial', now() - interval '1 day'),
    ('qa-opp-03', 'qa-cli-03', 'Sistema de protocolo digital',    'qualification',120000.00, d + 90, '', 'qa-user-ana',   'qa-dep-comercial', now() - interval '5 days'),
    ('qa-opp-04', 'qa-cli-04', 'Rastreamento de frota',           'qualification', 35500.50, d - 5,  '', 'qa-user-bruno', 'qa-dep-operacoes', now() - interval '8 days'),
    ('qa-opp-05', 'qa-cli-01', 'Aplicativo de vistorias',         'proposal',      72000.00, d + 20, '', 'qa-user-ana',   'qa-dep-comercial', now() - interval '3 days'),
    ('qa-opp-06', 'qa-cli-02', 'Integração com laboratório',      'proposal',      18900.00, d + 10, '', v_admin,         'qa-dep-comercial', now() - interval '4 days'),
    ('qa-opp-07', 'qa-cli-03', 'Portal da transparência',         'negotiation',  250000.00, d + 15, '', 'qa-user-ana',   'qa-dep-comercial', now() - interval '6 days'),
    ('qa-opp-08', 'qa-cli-04', 'Roteirização de entregas',        'negotiation',   64000.00, d + 7,  '', 'qa-user-bruno', 'qa-dep-operacoes', now() - interval '7 days'),
    ('qa-opp-09', 'qa-cli-01', 'Portal do cliente · fase 1',      'won',           95000.00, d - 30, '', 'qa-user-ana',   'qa-dep-comercial', now() - interval '30 days'),
    ('qa-opp-10', 'qa-cli-02', 'Telemedicina',                    'lost',          40000.00, d - 20, 'Cliente optou por concorrente com menor preço.', v_admin, 'qa-dep-comercial', now() - interval '20 days'),
    ('qa-opp-11', 'qa-cli-03', 'Ouvidoria online',                'lost',          30000.00, d - 45, 'Projeto suspenso por falta de orçamento.', 'qa-user-ana', 'qa-dep-comercial', now() - interval '45 days')
  ON CONFLICT DO NOTHING;

  -- ===================================================================================================
  -- PROJETOS E OPERAÇÕES
  -- ===================================================================================================
  INSERT INTO hammer_one.units (id, name, code, type, parent_id, active) VALUES
    ('qa-proj-portal', 'QA · Portal do Cliente',            'QA-P01', 'project', 'qa-dep-operacoes', true),
    ('qa-proj-app',    'QA · App de Campo (sem cobrança)',  'QA-P02', 'project', 'qa-dep-operacoes', true),
    ('qa-proj-legado', 'QA · Migração legada (encerrado)',  'QA-P03', 'project', 'qa-dep-operacoes', false)
  ON CONFLICT DO NOTHING;

  INSERT INTO hammer_one.projects (project_id, owner_id, starts_on, due_on, description) VALUES
    ('qa-proj-portal', 'qa-user-bruno', d - 120, d + 90,  'Projeto completo: tarefas, horas, medições, custos, faturamento e condições de cobrança (UST a R$ 85,00).'),
    ('qa-proj-app',    v_admin,         d - 60,  d - 5,   'Projeto com prazo vencido e SEM condições de cobrança: a aprovação de medição deve ser recusada.'),
    ('qa-proj-legado', 'qa-user-bruno', d - 400, d - 200, 'Projeto inativo: deve abrir apenas para consulta.')
  ON CONFLICT DO NOTHING;

  INSERT INTO hammer_one.project_billing (project_id, client_name, contract_ref, billing_mode, unit_price, starts_on, ends_on) VALUES
    ('qa-proj-portal', 'QA Construtora Horizonte Ltda', 'CT-QA-2026-001', 'ust',  85.00,  d - 120, d + 90),
    ('qa-proj-legado', 'QA Logística Norte Ltda',       'CT-QA-2025-007', 'hour', 150.00, d - 400, d - 200)
  ON CONFLICT DO NOTHING;

  -- Custo-hora: Bruno tem reajuste em D-6; Carla não tem taxa (a margem deve avisar).
  INSERT INTO hammer_one.cost_rates (user_id, valid_from, hourly_cost, updated_by) VALUES
    ('qa-user-bruno', d - 365, 120.00, v_admin),
    ('qa-user-bruno', d - 6,   135.00, v_admin),
    ('qa-user-ana',   d - 365,  95.00, v_admin)
  ON CONFLICT DO NOTHING;

  -- Tarefas: todas as situações, atrasada, vence hoje, sem responsável, sem prazo, responsável inativo e arquivada.
  INSERT INTO hammer_one.tasks (id, project_id, title, description, assignee_id, due_on, status, archived_at) VALUES
    ('qa-task-01', 'qa-proj-portal', 'Levantar requisitos do portal',        'Concluída.',                                  'qa-user-ana',     d - 30,  'done',       NULL),
    ('qa-task-02', 'qa-proj-portal', 'Desenvolver API de pedidos',           'Em andamento.',                               'qa-user-bruno',   d + 10,  'inProgress', NULL),
    ('qa-task-03', 'qa-proj-portal', 'Homologar telas com o cliente',        'Atrasada: prazo vencido e ainda a fazer.',    'qa-user-bruno',   d - 3,   'todo',       NULL),
    ('qa-task-04', 'qa-proj-portal', 'Configurar ambiente de produção',      'Sem responsável definido.',                   NULL,              d + 20,  'todo',       NULL),
    ('qa-task-05', 'qa-proj-portal', 'Treinar usuários-chave',               'Vence hoje e está com a conta de teste.',     v_admin,           d,       'todo',       NULL),
    ('qa-task-06', 'qa-proj-portal', 'Tarefa arquivada (não deve aparecer)', 'Arquivada.',                                  'qa-user-bruno',   d + 5,   'todo',       now()),
    ('qa-task-07', 'qa-proj-portal', 'Revisar documentação técnica',         'Responsável inativo.',                        'qa-user-inativo', d + 15,  'inProgress', NULL),
    ('qa-task-08', 'qa-proj-app',    'Mapear rotas de campo',                'Atrasada em projeto atrasado.',               'qa-user-bruno',   d - 10,  'inProgress', NULL),
    ('qa-task-09', 'qa-proj-app',    'Publicar versão beta',                 'Sem prazo.',                                  v_admin,           NULL,    'todo',       NULL),
    ('qa-task-10', 'qa-proj-legado', 'Migrar base histórica',                'Projeto encerrado: somente leitura.',         'qa-user-bruno',   d - 210, 'done',       NULL)
  ON CONFLICT DO NOTHING;

  -- Apontamentos de horas: pendentes, aprovados, devolvido, arquivado, da própria conta e dia com 10h.
  INSERT INTO hammer_one.project_hours
    (id, project_id, owner_id, title, kind, worked_on, duration_hundredths, detail, review_status, reviewed_by, reviewed_at, archived_at) VALUES
    ('qa-hrs-01', 'qa-proj-portal', 'qa-user-bruno', 'Desenvolvimento da API de pedidos',    'Atividade', d - 1,  600,  'Pendente de aprovação.', 'pending', NULL, NULL, NULL),
    ('qa-hrs-02', 'qa-proj-portal', 'qa-user-bruno', 'Implementação das telas de pedido',    'Atividade', d - 2,  600,  'Dia com 10h somando qa-hrs-03.', 'pending', NULL, NULL, NULL),
    ('qa-hrs-03', 'qa-proj-portal', 'qa-user-bruno', 'Reunião de alinhamento com o cliente', 'Reunião',   d - 2,  400,  'Dia com 10h somando qa-hrs-02.', 'pending', NULL, NULL, NULL),
    ('qa-hrs-04', 'qa-proj-portal', 'qa-user-ana',   'Revisão de requisitos',                'Revisão',   d - 5,  250,  'Aprovado.', 'approved', v_admin, now() - interval '4 days', NULL),
    ('qa-hrs-05', 'qa-proj-portal', 'qa-user-bruno', 'Correção de defeitos',                 'Atividade', d - 10, 800,  'Aprovado com custo-hora de R$ 120,00 (antes do reajuste).', 'approved', v_admin, now() - interval '9 days', NULL),
    ('qa-hrs-06', 'qa-proj-portal', 'qa-user-bruno', 'Apontamento duplicado',                'Atividade', d - 7,  1200, 'Devolvido para correção.', 'returned', v_admin, now() - interval '6 days', NULL),
    ('qa-hrs-07', 'qa-proj-portal', 'qa-user-carla', 'Apoio na compra de licenças',          'Atividade', d - 3,  150,  'Pessoa sem custo-hora cadastrado.', 'approved', v_admin, now() - interval '2 days', NULL),
    ('qa-hrs-08', 'qa-proj-portal', v_admin,         'Planejamento da sprint',               'Reunião',   d - 1,  300,  'Da própria conta: não entra na fila de aprovação dela.', 'pending', NULL, NULL, NULL),
    ('qa-hrs-09', 'qa-proj-portal', 'qa-user-bruno', 'Apontamento arquivado',                'Atividade', d - 15, 200,  'Arquivado: não deve aparecer nem somar.', 'approved', v_admin, now() - interval '14 days', now()),
    ('qa-hrs-10', 'qa-proj-app',    'qa-user-bruno', 'Prototipação do app',                  'Atividade', d - 4,  400,  'Pendente em outro projeto.', 'pending', NULL, NULL, NULL)
  ON CONFLICT DO NOTHING;

  -- Medições (book projetos.medicoes). amount = quantidade; reference = unidade de medida.
  INSERT INTO hammer_one.work_records
    (id, book, project_id, unit_id, owner_id, title, kind, reference, record_date, amount, status, detail,
     measurement_status, unit_of_measure, period_start, period_end, archived_at) VALUES
    ('qa-med-01', 'projetos.medicoes', 'qa-proj-portal', 'qa-dep-operacoes', 'qa-user-bruno', 'Sprint 5 · entregas do portal', 'Entrega', 'UST', d - 3,   120, 'tracking', 'Rascunho pronto para aprovação: deve gerar previsão de R$ 10.200,00.', 'draft',    'UST', d - 17, d - 3, NULL),
    ('qa-med-02', 'projetos.medicoes', 'qa-proj-portal', 'qa-dep-operacoes', 'qa-user-bruno', 'Sprint 4 · entregas do portal', 'Entrega', 'UST', d - 33,  40,  'tracking', 'Aprovada: não pode ser editada nem arquivada.',                         'approved', 'UST', d - 47, d - 33, NULL),
    ('qa-med-03', 'projetos.medicoes', 'qa-proj-portal', 'qa-dep-operacoes', 'qa-user-bruno', 'Medição fora da vigência',      'Serviço', 'UST', d + 120, 10,  'draft',    'Data posterior ao fim da vigência: a aprovação deve ser recusada.',     'draft',    'UST', NULL,   NULL,  NULL),
    ('qa-med-04', 'projetos.medicoes', 'qa-proj-portal', v_admin_unit,       v_admin,         'Medição da própria conta',      'Serviço', 'UST', d - 2,   15,  'draft',    'Da conta de teste: a aprovação deve ser bloqueada.',                    'draft',    'UST', NULL,   NULL,  NULL),
    ('qa-med-05', 'projetos.medicoes', 'qa-proj-app',    'qa-dep-operacoes', 'qa-user-bruno', 'Medição sem condições de cobrança', 'Entrega', 'UST', d - 4,  20,  'draft',    'Projeto sem condições de cobrança: a aprovação deve ser recusada.',     'draft',    'UST', NULL,   NULL,  NULL),
    ('qa-med-06', 'projetos.medicoes', 'qa-proj-portal', 'qa-dep-operacoes', 'qa-user-bruno', 'Sprint 3 · devolvida',          'Entrega', 'UST', d - 60,  55,  'tracking', 'Devolvida na análise anterior.',                                        'returned', 'UST', d - 74, d - 60, NULL),
    ('qa-med-07', 'projetos.medicoes', 'qa-proj-portal', 'qa-dep-operacoes', 'qa-user-bruno', 'Sprint 6 · enviada para análise', 'Entrega', 'UST', d - 1,  30,  'tracking', 'Enviada e aguardando análise.',                                         'pending',  'UST', d - 14, d - 1, NULL),
    ('qa-med-08', 'projetos.medicoes', 'qa-proj-portal', 'qa-dep-operacoes', 'qa-user-bruno', 'Medição arquivada',             'Serviço', 'UST', d - 20,  5,   'draft',    'Arquivada: não deve aparecer.',                                         'draft',    'UST', NULL,   NULL,  now())
  ON CONFLICT DO NOTHING;

  INSERT INTO hammer_one.measurement_submissions
    (id, measurement_id, revision, submitted_by, submitted_at, payload, status, reviewed_by, reviewed_at, review_note) VALUES
    ('qa-sub-02-1', 'qa-med-02', 1, 'qa-user-bruno', now() - interval '32 days',
      jsonb_build_object('title', 'Sprint 4 · entregas do portal', 'quantity', '40.00', 'date', to_char(d - 33, 'YYYY-MM-DD'),
        'unitPrice', '85.00', 'billingMode', 'ust', 'cents', 340000),
      'approved', v_admin, now() - interval '30 days', ''),
    ('qa-sub-06-1', 'qa-med-06', 1, 'qa-user-bruno', now() - interval '58 days',
      jsonb_build_object('title', 'Sprint 3 · devolvida', 'quantity', '55.00', 'date', to_char(d - 60, 'YYYY-MM-DD'),
        'unitPrice', '85.00', 'billingMode', 'ust', 'cents', 467500),
      'returned', v_admin, now() - interval '55 days', 'Quantidade divergente do relatório de entregas.'),
    ('qa-sub-07-1', 'qa-med-07', 1, 'qa-user-bruno', now() - interval '1 day',
      jsonb_build_object('title', 'Sprint 6 · enviada para análise', 'quantity', '30.00', 'date', to_char(d - 1, 'YYYY-MM-DD'),
        'unitPrice', '85.00', 'billingMode', 'ust', 'cents', 255000),
      'pending', NULL, NULL, '')
  ON CONFLICT DO NOTHING;

  -- Custos do projeto (book projetos.custos).
  INSERT INTO hammer_one.work_records
    (id, book, project_id, unit_id, owner_id, title, kind, reference, record_date, amount, status, detail, archived_at) VALUES
    ('qa-cst-01', 'projetos.custos', 'qa-proj-portal', 'qa-dep-operacoes', 'qa-user-bruno', 'Licenças de software (anual)', 'Serviço',  'NF 4521', d - 20, 2500.00, 'tracking', 'Em acompanhamento.', NULL),
    ('qa-cst-02', 'projetos.custos', 'qa-proj-portal', 'qa-dep-operacoes', 'qa-user-bruno', 'Notebooks para a equipe',      'Material', 'NF 8890', d - 45, 7800.00, 'closed',   'Encerrado.', NULL),
    ('qa-cst-03', 'projetos.custos', 'qa-proj-portal', 'qa-dep-comercial', 'qa-user-ana',   'Deslocamento para reunião',    'Outros',   'RD 112',  d - 5,   320.50, 'draft',    'Rascunho com centavos.', NULL),
    ('qa-cst-04', 'projetos.custos', 'qa-proj-portal', 'qa-dep-operacoes', 'qa-user-bruno', 'Custo arquivado',              'Outros',   'RD 099',  d - 8,   999.99, 'draft',    'Arquivado: não deve somar na margem.', now()),
    ('qa-cst-05', 'projetos.custos', 'qa-proj-app',    'qa-dep-operacoes', 'qa-user-bruno', 'Hospedagem do ambiente beta',  'Serviço',  'NF 3002', d - 12,  450.00, 'tracking', 'Custo do segundo projeto.', NULL)
  ON CONFLICT DO NOTHING;

  -- Previsões de faturamento (book projetos.faturamento). qa-fat-01 é a gerada pela medição aprovada qa-med-02.
  INSERT INTO hammer_one.work_records
    (id, book, project_id, unit_id, owner_id, title, kind, reference, record_date, amount, status, detail, source_measurement_id) VALUES
    ('qa-fat-01', 'projetos.faturamento', 'qa-proj-portal', 'qa-dep-operacoes', 'qa-user-bruno', 'Medição · Sprint 4 · entregas do portal', 'Previsão',
      '40.00 × UST (Unidade de Serviço Técnico)', d - 33, 3400.00, 'tracking', 'Gerada pela aprovação da medição. Preço unitário R$ 85.00.', 'qa-med-02')
  ON CONFLICT DO NOTHING;
  INSERT INTO hammer_one.work_records
    (id, book, project_id, unit_id, owner_id, title, kind, reference, record_date, amount, status, detail) VALUES
    ('qa-fat-02', 'projetos.faturamento', 'qa-proj-portal', 'qa-dep-operacoes', 'qa-user-bruno', 'Parcela de implantação',           'Previsão',               'NF a emitir', d + 30, 15000.00, 'tracking', 'Previsão manual futura.'),
    ('qa-fat-03', 'projetos.faturamento', 'qa-proj-portal', 'qa-dep-operacoes', 'qa-user-bruno', 'Faturamento de setup (encerrado)', 'Registro demonstrativo', 'NF 2026/118', d - 90, 5000.00,  'closed',   'Registro encerrado.'),
    ('qa-fat-04', 'projetos.faturamento', 'qa-proj-app',    'qa-dep-operacoes', 'qa-user-bruno', 'Licenciamento do app',             'Previsão',               'Proposta 77', d + 15, 2000.00,  'draft',    'Rascunho no projeto sem cobrança.')
  ON CONFLICT DO NOTHING;

  -- ===================================================================================================
  -- COMPRAS E FORNECEDORES · solicitação → cotações → decisão → pedido → recebimento (conta a pagar)
  -- ===================================================================================================
  INSERT INTO hammer_one.purchase_requests
    (id, title, description, unit_id, category_id, requester_id, needed_by, status, decided_by, decided_at, justification, created_at) VALUES
    ('qa-cmp-01', 'Cadeiras ergonômicas para a sala de reunião', 'Sem cotações: testar o cadastro da primeira cotação.',            'qa-cc-compras',    v_cat,  'qa-user-carla', d + 20, 'quoting',   NULL,            NULL,                      '', now() - interval '1 day'),
    ('qa-cmp-02', 'Cabo HDMI e adaptadores',                     'Até R$ 1.000: uma cotação basta para aprovar.',                   'qa-cc-compras',    v_cat,  'qa-user-carla', d + 10, 'quoting',   NULL,            NULL,                      '', now() - interval '2 days'),
    ('qa-cmp-03', 'Licenças de antivírus (50 estações)',         'Acima de R$ 1.000 com só 2 cotações: a aprovação deve falhar.',   'qa-cc-compras',    v_cat,  'qa-user-carla', d + 15, 'quoting',   NULL,            NULL,                      '', now() - interval '3 days'),
    ('qa-cmp-04', 'Notebooks para novos analistas',              '3 cotações: aprovar a menor passa; outra sem justificativa falha.','qa-cc-compras',   v_cat,  'qa-user-carla', d + 30, 'quoting',   NULL,            NULL,                      '', now() - interval '4 days'),
    ('qa-cmp-05', 'Mesa para a recepção',                        'Solicitada pela conta de teste: ela não pode decidir.',           'qa-cc-compras',    v_cat,  v_admin,         d + 25, 'quoting',   NULL,            NULL,                      '', now() - interval '5 days'),
    ('qa-cmp-06', 'Limpeza dos aparelhos de ar-condicionado',    '3 cotações, mas 2 do mesmo fornecedor (grafia diferente).',       'qa-cc-compras',    v_cat,  'qa-user-carla', d + 12, 'quoting',   NULL,            NULL,                      '', now() - interval '6 days'),
    ('qa-cmp-07', 'Monitores de 27 polegadas',                   'Aprovada com cotação que não é a menor (com justificativa).',     'qa-cc-compras',    v_cat,  'qa-user-carla', d + 8,  'approved',  v_admin,         now() - interval '2 days', 'Fornecedor com garantia on-site de 3 anos.', now() - interval '10 days'),
    ('qa-cmp-08', 'Impressora multifuncional',                   'Pedido emitido: falta registrar o recebimento.',                  'qa-cc-compras',    v_cat,  'qa-user-carla', d + 5,  'ordered',   'qa-user-bruno', now() - interval '6 days', '', now() - interval '12 days'),
    ('qa-cmp-09', 'Material de escritório (trimestre)',          'Recebida: conta a pagar aprovada em 2 parcelas.',                 'qa-cc-compras',    v_cat,  'qa-user-carla', d - 7,  'received',  v_admin,         now() - interval '9 days', '', now() - interval '15 days'),
    ('qa-cmp-10', 'Servidor de arquivos',                        'Recebida: conta a pagar acima de R$ 10 mil aguarda 2ª aprovação.','qa-cc-compras',    v_cat,  'qa-user-carla', d - 2,  'received',  'qa-user-bruno', now() - interval '8 days', '', now() - interval '20 days'),
    ('qa-cmp-11', 'Cafeteira expressa',                          'Reprovada.',                                                      'qa-cc-compras',    v_cat2, 'qa-user-carla', d + 3,  'rejected',  v_admin,         now() - interval '3 days', 'Item fora da política de compras.', now() - interval '9 days'),
    ('qa-cmp-12', 'Assinatura de banco de imagens',              'Cancelada.',                                                      'qa-cc-compras',    v_cat2, 'qa-user-carla', NULL,   'cancelled', NULL,            NULL,                      '', now() - interval '25 days'),
    ('qa-cmp-13', 'Treinamento de segurança do trabalho',        'Outra unidade e prazo vencido.',                                  'qa-dep-operacoes', v_cat2, 'qa-user-bruno', d - 5,  'quoting',   NULL,            NULL,                      '', now() - interval '7 days')
  ON CONFLICT DO NOTHING;

  -- Fornecedores e cotações.
  INSERT INTO hammer_one.purchase_quotes (id, request_id, supplier, amount, delivery_days, notes, created_by, created_at) VALUES
    ('qa-cot-02-a', 'qa-cmp-02', 'Eletro Cabos Comércio',     850.00,   3,  'Entrega na sede.',                 'qa-user-carla', now() - interval '2 days'),
    ('qa-cot-03-a', 'qa-cmp-03', 'SecureSoft Distribuidora',  4200.00,  2,  'Licença anual.',                   'qa-user-carla', now() - interval '3 days'),
    ('qa-cot-03-b', 'qa-cmp-03', 'Antivírus Brasil',          4650.00,  1,  '',                                 'qa-user-carla', now() - interval '3 days'),
    ('qa-cot-04-a', 'qa-cmp-04', 'TecnoMais Informática',     23400.00, 15, 'Garantia de 1 ano.',               'qa-user-carla', now() - interval '4 days'),
    ('qa-cot-04-b', 'qa-cmp-04', 'Notebook Center',           24990.00, 7,  'Garantia de 3 anos.',              'qa-user-carla', now() - interval '4 days'),
    ('qa-cot-04-c', 'qa-cmp-04', 'Mega Store Corporativo',    22850.00, 30, 'Menor valor, prazo maior.',        'qa-user-carla', now() - interval '4 days'),
    ('qa-cot-05-a', 'qa-cmp-05', 'Móveis Bela Vista',         780.00,   10, '',                                 v_admin,         now() - interval '5 days'),
    ('qa-cot-06-a', 'qa-cmp-06', 'Clima Frio Serviços',       1800.00,  5,  '',                                 'qa-user-carla', now() - interval '6 days'),
    ('qa-cot-06-b', 'qa-cmp-06', ' clima frio serviços ',     1750.00,  5,  'Mesmo fornecedor, grafia diferente.','qa-user-carla', now() - interval '6 days'),
    ('qa-cot-06-c', 'qa-cmp-06', 'Ar Puro Ltda',              1950.00,  4,  '',                                 'qa-user-carla', now() - interval '6 days'),
    ('qa-cot-07-a', 'qa-cmp-07', 'TechVision Monitores',      6380.00,  5,  'Garantia on-site de 3 anos.',      'qa-user-carla', now() - interval '9 days'),
    ('qa-cot-07-b', 'qa-cmp-07', 'Monitora Brasil',           6150.00,  12, 'Garantia balcão de 1 ano.',        'qa-user-carla', now() - interval '9 days'),
    ('qa-cot-07-c', 'qa-cmp-07', 'Display Center',            6720.00,  8,  '',                                 'qa-user-carla', now() - interval '9 days'),
    ('qa-cot-08-a', 'qa-cmp-08', 'Office Print Comércio',     3290.00,  6,  '',                                 'qa-user-carla', now() - interval '11 days'),
    ('qa-cot-08-b', 'qa-cmp-08', 'Imprime Já',                3450.00,  4,  '',                                 'qa-user-carla', now() - interval '11 days'),
    ('qa-cot-08-c', 'qa-cmp-08', 'Copiadora Central',         3600.00,  2,  '',                                 'qa-user-carla', now() - interval '11 days'),
    ('qa-cot-09-a', 'qa-cmp-09', 'Papelaria Central',         640.00,   0,  'Pronta entrega.',                  'qa-user-carla', now() - interval '14 days'),
    ('qa-cot-10-a', 'qa-cmp-10', 'DataHouse Servidores',      15600.00, 20, '',                                 'qa-user-carla', now() - interval '19 days'),
    ('qa-cot-10-b', 'qa-cmp-10', 'InfraTec Soluções',         16200.00, 15, '',                                 'qa-user-carla', now() - interval '19 days'),
    ('qa-cot-10-c', 'qa-cmp-10', 'ServerOne',                 17050.00, 10, '',                                 'qa-user-carla', now() - interval '19 days'),
    ('qa-cot-11-a', 'qa-cmp-11', 'Café & Cia Equipamentos',   2300.00,  7,  '',                                 'qa-user-carla', now() - interval '8 days'),
    ('qa-cot-13-a', 'qa-cmp-13', 'Segura Treinamentos',       650.00,   15, 'Turma de 20 pessoas.',             'qa-user-bruno', now() - interval '7 days')
  ON CONFLICT DO NOTHING;

  UPDATE hammer_one.purchase_requests SET chosen_quote_id = 'qa-cot-07-a' WHERE id = 'qa-cmp-07' AND chosen_quote_id IS NULL;
  UPDATE hammer_one.purchase_requests SET chosen_quote_id = 'qa-cot-08-a' WHERE id = 'qa-cmp-08' AND chosen_quote_id IS NULL;
  UPDATE hammer_one.purchase_requests SET chosen_quote_id = 'qa-cot-09-a' WHERE id = 'qa-cmp-09' AND chosen_quote_id IS NULL;
  UPDATE hammer_one.purchase_requests SET chosen_quote_id = 'qa-cot-10-a' WHERE id = 'qa-cmp-10' AND chosen_quote_id IS NULL;

  -- Contas a pagar geradas no recebimento (mesma regra do servidor: a aprovação da compra conta como 1ª aprovação).
  INSERT INTO hammer_one.finance_titles
    (id, kind, counterparty, category_id, unit_id, document_ref, description, total, issue_date, created_by,
     status, approval_status, required_approvals, purchase_id) VALUES
    ('qa-tit-09', 'payable', 'Papelaria Central',    v_cat, 'qa-cc-compras', 'NF 10293', 'Compra: Material de escritório (trimestre)', 640.00,   d - 6, 'qa-user-carla', 'open', 'approved', 1, 'qa-cmp-09'),
    ('qa-tit-10', 'payable', 'DataHouse Servidores', v_cat, 'qa-cc-compras', 'NF 55102', 'Compra: Servidor de arquivos',               15600.00, d - 3, 'qa-user-carla', 'open', 'pending',  2, 'qa-cmp-10')
  ON CONFLICT DO NOTHING;

  INSERT INTO hammer_one.finance_installments (id, title_id, number, due_date, amount) VALUES
    ('qa-tit-09-1', 'qa-tit-09', 1, d + 24,                             320.00),
    ('qa-tit-09-2', 'qa-tit-09', 2, (d + 24 + interval '1 month')::date, 320.00),
    ('qa-tit-10-1', 'qa-tit-10', 1, d + 27,                             5200.00),
    ('qa-tit-10-2', 'qa-tit-10', 2, (d + 27 + interval '1 month')::date, 5200.00),
    ('qa-tit-10-3', 'qa-tit-10', 3, (d + 27 + interval '2 months')::date, 5200.00)
  ON CONFLICT DO NOTHING;

  INSERT INTO hammer_one.finance_approvals (title_id, approver_id, decision, decided_at) VALUES
    ('qa-tit-09', v_admin,         'approved', now() - interval '6 days'),
    ('qa-tit-10', 'qa-user-bruno', 'approved', now() - interval '3 days')
  ON CONFLICT DO NOTHING;

  UPDATE hammer_one.purchase_requests SET title_id = 'qa-tit-09' WHERE id = 'qa-cmp-09' AND title_id IS NULL;
  UPDATE hammer_one.purchase_requests SET title_id = 'qa-tit-10' WHERE id = 'qa-cmp-10' AND title_id IS NULL;

  RAISE NOTICE 'Massa de teste QA gravada.';
END
$qa$;

COMMIT;


-- =====================================================================================================
-- SEÇÃO 2 · ROTEIRO DE TESTE NA APLICAÇÃO (entre com a conta de teste)
-- =====================================================================================================
-- COMERCIAL E CRM (Comercial (Vendas) › Contatos / Oportunidades / Propostas)
--   C01 Abrir a tela: 6 colunas (Lead, Qualificação, Proposta, Negociação, Ganho, Perdido), cada uma com o total em R$.
--       Esperado: Lead R$ 48.000 · Qualificação R$ 155.501 · Proposta R$ 90.900 · Negociação R$ 314.000 ·
--       Ganho R$ 95.000 · Perdido R$ 70.000.
--   C02 "Prontuário eletrônico · piloto": valor R$ 0 e sem linha de previsão.
--   C03 "Rastreamento de frota": previsão vencida (D-5) ainda aberta.
--   C04 Mover "Portal do cliente · fase 2" de Lead para Qualificação: o card troca de coluna e os totais mudam.
--   C05 Mover qualquer aberta para Perdido: pede o motivo; com menos de 3 caracteres nada muda.
--   C06 Cards em Ganho/Perdido não mostram o seletor de etapa ("Portal do cliente · fase 1", "Telemedicina").
--   C07 "+ Cliente": cadastrar com CNPJ inválido (ex.: 11111111111111) deve recusar; sem CNPJ deve aceitar.
--       A lista de unidades não pode trazer "QA · Unidade inativa".
--   C08 "+ Oportunidade" para "QA Agro Cerrado Cooperativa" (cliente sem oportunidades): aparece em Lead.
--
-- PROJETOS E OPERAÇÕES (Produto e Tecnologia › Lista de projetos / Tarefas / Apontamentos de horas;
--                       Administrativo e Operações › Medições / Custos; Financeiro › Previsões de faturamento)
--   P01 Lista de projetos: "QA · Portal do Cliente" e "QA · App de Campo" ativos; "QA · Migração legada" inativo
--       e sem edição. O App de Campo aparece com prazo vencido.
--   P02 Quadro do Portal: A fazer 3 · Em andamento 2 · Concluído 1. "Tarefa arquivada" não aparece.
--       "Homologar telas com o cliente" atrasada; "Configurar ambiente de produção" sem responsável.
--   P03 Criar tarefa e mover entre colunas; editar e arquivar. No seletor de responsável não deve aparecer
--       "QA Diego Rocha (inativo)".
--   P04 Tarefas e calendário: "Treinar usuários-chave" vence hoje, com a conta de teste.
--   P05 Financeiro do Portal: condições UST a R$ 85,00 (CT-QA-2026-001). Receita R$ 23.400,00 · Custos
--       R$ 10.620,50 · Mão de obra R$ 1.197,50 · Margem R$ 11.582,00 (49,5%). Horas aprovadas 12,00 h,
--       pendentes 19,00 h. Aviso de pessoa sem custo-hora: QA Carla Mendes.
--   P06 Fila de horas do Portal: 3 apontamentos do Bruno (qa-hrs-01/02/03). O da própria conta ("Planejamento
--       da sprint") não aparece. Aprovar um e devolver outro (gera e-mail para endereço .invalid na outbox).
--   P07 Lançar 3 h para o Bruno em D-2 (já tem 10 h): deve recusar ("passaria de 12 horas").
--   P08 Medições: aprovar "Sprint 5 · entregas do portal" → cria previsão "Medição · Sprint 5..." de R$ 10.200,00.
--   P09 Aprovar "Medição fora da vigência" → erro de vigência. Aprovar "Medição da própria conta" → bloqueado.
--       Aprovar "Medição sem condições de cobrança" (App de Campo) → pede condições de cobrança.
--   P10 Editar ou arquivar "Sprint 4 · entregas do portal" (aprovada) → recusado.
--   P11 Custos: 3 visíveis no Portal (o arquivado some); criar, editar e arquivar um custo.
--   P12 Previsões de faturamento: 3 no Portal, incluindo a gerada pela medição; criar uma previsão manual.
--   P13 Custo-hora: Bruno com R$ 120,00 e R$ 135,00 (a partir de D-6), Ana com R$ 95,00. Cadastrar taxa para
--       a Carla e conferir que o aviso da margem some.
--   P14 Cadastrar/alterar as condições de cobrança do App de Campo e repetir a aprovação de P09.
--
-- COMPRAS E FORNECEDORES (Administrativo e Operações › Solicitações de compra / Cotações / Fornecedores)
--   S01 13 solicitações QA com todas as situações (Em cotação, Aprovada, Pedido emitido, Recebida, Reprovada, Cancelada).
--   S02 "Cadeiras ergonômicas": sem cotações; registrar uma cotação (valor com vírgula, ex.: 1.234,56).
--   S03 "Cabo HDMI": aprovar com a única cotação (R$ 850) → Aprovada.
--   S04 "Licenças de antivírus": aprovar → erro "exigem 3 cotações de fornecedores diferentes".
--   S05 "Notebooks": aprovar "Notebook Center" sem justificativa → erro; aprovar "Mega Store" (menor) → passa.
--   S06 "Mesa para a recepção": a conta de teste é a solicitante → sem bloco de decisão.
--   S07 "Limpeza dos aparelhos de ar-condicionado": 3 cotações mas só 2 fornecedores distintos → aprovação recusada.
--   S08 "Monitores": mostra a justificativa e a vencedora (não é a menor) → "Emitir pedido" → Pedido emitido.
--   S09 "Impressora multifuncional": "Registrar recebimento" em 2 parcelas → Recebida e nova conta a pagar
--       (R$ 3.290,00, já aprovada) em Financeiro › Contas a pagar.
--   S10 Financeiro › Contas a pagar: "DataHouse Servidores" R$ 15.600,00 com 1 de 2 aprovações → a conta de
--       teste dá a 2ª aprovação. "Papelaria Central" R$ 640,00 já aprovada, 2 parcelas.
--   S11 "Cafeteira expressa": Reprovada, com justificativa. "Assinatura de banco de imagens": Cancelada, sem ações.
--   S12 "Nova solicitação": a lista de unidades não traz "QA · Unidade inativa"; só categorias de despesa.


-- =====================================================================================================
-- SEÇÃO 3 · CONFERÊNCIA AUTOMÁTICA (rode logo após a seção 1; ações feitas na tela mudam os números)
-- =====================================================================================================
-- Atenção: as migrações nunca dão 'approve' em projetos.medicoes ao perfil 'admin' (a 005 dá só
-- read/create/update). Se a conferência acusar "projetos.medicoes:approve", o teste P08 vai falhar.
-- Para liberar, marque a ação no perfil pela tela (Configurações › Perfis) ou, se preferir, rode:
--
-- UPDATE hammer_one.profiles SET grants = (
--   SELECT jsonb_agg(CASE WHEN g->>'resource' = 'projetos.medicoes' AND NOT (g->'actions' ? 'approve')
--     THEN jsonb_set(g, '{actions}', (g->'actions') || '["approve"]'::jsonb) ELSE g END)
--   FROM jsonb_array_elements(grants) g)
-- WHERE id = 'admin';
-- =====================================================================================================
WITH
grants AS (
  SELECT g->>'resource' AS resource, a.action
  FROM hammer_one.profiles p
  CROSS JOIN LATERAL jsonb_array_elements(p.grants) g
  CROSS JOIN LATERAL jsonb_array_elements_text(g->'actions') a(action)
  WHERE p.id = 'admin'
),
needed(menu, resource, action) AS (VALUES
  ('Comercial e CRM', 'comercial', 'read'),
  ('Comercial e CRM', 'comercial.crm', 'read'), ('Comercial e CRM', 'comercial.crm', 'create'), ('Comercial e CRM', 'comercial.crm', 'update'),
  ('Projetos e Operações', 'projetos', 'read'), ('Projetos e Operações', 'projetos', 'create'), ('Projetos e Operações', 'projetos', 'update'),
  ('Projetos e Operações', 'projetos.tarefas', 'read'), ('Projetos e Operações', 'projetos.tarefas', 'create'), ('Projetos e Operações', 'projetos.tarefas', 'update'),
  ('Projetos e Operações', 'projetos.horas', 'read'), ('Projetos e Operações', 'projetos.horas', 'create'),
  ('Projetos e Operações', 'projetos.horas', 'update'), ('Projetos e Operações', 'projetos.horas', 'approve'),
  ('Projetos e Operações', 'projetos.medicoes', 'read'), ('Projetos e Operações', 'projetos.medicoes', 'create'),
  ('Projetos e Operações', 'projetos.medicoes', 'update'), ('Projetos e Operações', 'projetos.medicoes', 'approve'),
  ('Projetos e Operações', 'projetos.custos', 'read'), ('Projetos e Operações', 'projetos.custos', 'create'), ('Projetos e Operações', 'projetos.custos', 'update'),
  ('Projetos e Operações', 'projetos.faturamento', 'read'), ('Projetos e Operações', 'projetos.faturamento', 'create'), ('Projetos e Operações', 'projetos.faturamento', 'update'),
  ('Projetos e Operações', 'projetos.custo-hora', 'read'), ('Projetos e Operações', 'projetos.custo-hora', 'update'),
  ('Compras e Fornecedores', 'compras', 'read'),
  ('Compras e Fornecedores', 'compras.pedidos', 'read'), ('Compras e Fornecedores', 'compras.pedidos', 'create'),
  ('Compras e Fornecedores', 'compras.pedidos', 'update'), ('Compras e Fornecedores', 'compras.pedidos', 'approve'),
  ('Compras e Fornecedores', 'financeiro.lancamentos', 'read'), ('Compras e Fornecedores', 'financeiro.lancamentos', 'approve')
),
missing AS (
  SELECT menu, coalesce(string_agg(resource || ':' || action, ', ' ORDER BY resource, action), '(nenhuma)') AS faltando
  FROM needed n WHERE NOT EXISTS (SELECT 1 FROM grants g WHERE g.resource = n.resource AND g.action = n.action)
  GROUP BY menu
),
deals AS (SELECT * FROM hammer_one.crm_deals WHERE id LIKE 'qa-opp-%'),
hours AS (SELECT * FROM hammer_one.project_hours WHERE id LIKE 'qa-hrs-%' AND archived_at IS NULL),
recs AS (SELECT * FROM hammer_one.work_records WHERE id LIKE 'qa-%' AND archived_at IS NULL),
reqs AS (SELECT * FROM hammer_one.purchase_requests WHERE id LIKE 'qa-cmp-%'),
quotes AS (SELECT * FROM hammer_one.purchase_quotes WHERE request_id LIKE 'qa-cmp-%'),
labor AS (
  SELECT h.owner_id, h.duration_hundredths,
    (SELECT r.hourly_cost FROM hammer_one.cost_rates r
     WHERE r.user_id = h.owner_id AND r.valid_from <= h.worked_on ORDER BY r.valid_from DESC LIMIT 1) AS rate
  FROM hours h WHERE h.project_id = 'qa-proj-portal' AND h.review_status = 'approved'
),
portal AS (
  SELECT
    (SELECT coalesce(sum(amount), 0) FROM recs WHERE project_id = 'qa-proj-portal' AND book = 'projetos.faturamento') AS revenue,
    (SELECT coalesce(sum(amount), 0) FROM recs WHERE project_id = 'qa-proj-portal' AND book = 'projetos.custos') AS costs,
    (SELECT coalesce(sum(round(rate * duration_hundredths / 100, 2)), 0) FROM labor WHERE rate IS NOT NULL) AS labor
),
checks(ordem, menu, verificacao, esperado, encontrado) AS (
  -- Comercial e CRM ------------------------------------------------------------------------------
  SELECT 101, 'Comercial e CRM', 'Clientes de teste', '5',
    (SELECT count(*)::text FROM hammer_one.crm_clients WHERE id LIKE 'qa-cli-%')
  UNION ALL SELECT 102, 'Comercial e CRM', 'Oportunidades por etapa',
    'lead=2 · qualification=2 · proposal=2 · negotiation=2 · won=1 · lost=2',
    (SELECT string_agg(s.stage || '=' || (SELECT count(*) FROM deals WHERE stage = s.stage), ' · ' ORDER BY s.ord)
     FROM unnest(ARRAY['lead','qualification','proposal','negotiation','won','lost']) WITH ORDINALITY s(stage, ord))
  UNION ALL SELECT 103, 'Comercial e CRM', 'Valor do funil aberto (R$)', '608400.50',
    (SELECT sum(value)::text FROM deals WHERE stage IN ('lead','qualification','proposal','negotiation'))
  UNION ALL SELECT 104, 'Comercial e CRM', 'Oportunidade aberta com previsão vencida', '1',
    (SELECT count(*)::text FROM deals WHERE stage IN ('lead','qualification','proposal','negotiation') AND expected_close < current_date)
  UNION ALL SELECT 105, 'Comercial e CRM', 'Perdidas sem motivo (mín. 3 caracteres)', '0',
    (SELECT count(*)::text FROM deals WHERE stage = 'lost' AND char_length(trim(lost_reason)) < 3)
  UNION ALL SELECT 106, 'Comercial e CRM', 'Clientes sem oportunidade', '1',
    (SELECT count(*)::text FROM hammer_one.crm_clients c WHERE c.id LIKE 'qa-cli-%' AND NOT EXISTS (SELECT 1 FROM deals WHERE client_id = c.id))
  UNION ALL SELECT 107, 'Comercial e CRM', 'CNPJ fora do padrão (14 dígitos ou vazio)', '0',
    (SELECT count(*)::text FROM hammer_one.crm_clients WHERE id LIKE 'qa-cli-%' AND document <> '' AND document !~ '^\d{14}$')
  -- Projetos e Operações -------------------------------------------------------------------------
  UNION ALL SELECT 201, 'Projetos e Operações', 'Projetos de teste (ativos/total)', '2/3',
    (SELECT count(*) FILTER (WHERE u.active) || '/' || count(*) FROM hammer_one.units u JOIN hammer_one.projects p ON p.project_id = u.id WHERE u.id LIKE 'qa-proj-%')
  UNION ALL SELECT 202, 'Projetos e Operações', 'Tarefas do Portal por situação', 'todo=3 · inProgress=2 · done=1',
    (SELECT string_agg(s.status || '=' || (SELECT count(*) FROM hammer_one.tasks t WHERE t.project_id = 'qa-proj-portal' AND t.archived_at IS NULL AND t.status = s.status), ' · ' ORDER BY s.ord)
     FROM unnest(ARRAY['todo','inProgress','done']) WITH ORDINALITY s(status, ord))
  UNION ALL SELECT 203, 'Projetos e Operações', 'Tarefas atrasadas em projetos ativos', '2',
    (SELECT count(*)::text FROM hammer_one.tasks t JOIN hammer_one.units u ON u.id = t.project_id
     WHERE t.id LIKE 'qa-task-%' AND u.active AND t.archived_at IS NULL AND t.status <> 'done' AND t.due_on < current_date)
  UNION ALL SELECT 204, 'Projetos e Operações', 'Horas pendentes de outras pessoas (fila de aprovação)', '4',
    (SELECT count(*)::text FROM hours WHERE review_status = 'pending' AND owner_id LIKE 'qa-user-%')
  UNION ALL SELECT 205, 'Projetos e Operações', 'Horas aprovadas / pendentes no Portal (h)', '12.00 / 19.00',
    (SELECT to_char(sum(duration_hundredths) FILTER (WHERE review_status = 'approved') / 100.0, 'FM990.00') || ' / ' ||
            to_char(sum(duration_hundredths) FILTER (WHERE review_status = 'pending') / 100.0, 'FM990.00')
     FROM hours WHERE project_id = 'qa-proj-portal')
  UNION ALL SELECT 206, 'Projetos e Operações', 'Total do Bruno em D-2 (limite diário 12 h)', '10.00',
    (SELECT to_char(sum(duration_hundredths) / 100.0, 'FM990.00') FROM hammer_one.project_hours
     WHERE owner_id = 'qa-user-bruno' AND worked_on = current_date - 2 AND archived_at IS NULL AND review_status <> 'returned')
  UNION ALL SELECT 207, 'Projetos e Operações', 'Medições por situação', 'draft=4 · pending=1 · approved=1 · returned=1',
    (SELECT string_agg(s.st || '=' || (SELECT count(*) FROM recs WHERE book = 'projetos.medicoes' AND measurement_status = s.st), ' · ' ORDER BY s.ord)
     FROM unnest(ARRAY['draft','pending','approved','returned']) WITH ORDINALITY s(st, ord))
  UNION ALL SELECT 208, 'Projetos e Operações', 'Medições aprovadas sem previsão de faturamento', '0',
    (SELECT count(*)::text FROM recs m WHERE m.book = 'projetos.medicoes' AND m.measurement_status = 'approved'
     AND NOT EXISTS (SELECT 1 FROM hammer_one.work_records f WHERE f.source_measurement_id = m.id))
  UNION ALL SELECT 209, 'Projetos e Operações', 'Previsões ≠ quantidade × preço unitário', '0',
    (SELECT count(*)::text FROM hammer_one.work_records f
     JOIN hammer_one.work_records m ON m.id = f.source_measurement_id
     JOIN hammer_one.project_billing b ON b.project_id = m.project_id
     WHERE f.id LIKE 'qa-%' AND f.amount <> round(m.amount * b.unit_price, 2))
  UNION ALL SELECT 210, 'Projetos e Operações', 'Medições com data fora da vigência', '1',
    (SELECT count(*)::text FROM recs m JOIN hammer_one.project_billing b ON b.project_id = m.project_id
     WHERE m.book = 'projetos.medicoes' AND (m.record_date < b.starts_on OR m.record_date > b.ends_on))
  UNION ALL SELECT 211, 'Projetos e Operações', 'Medições em projeto sem condições de cobrança', '1',
    (SELECT count(*)::text FROM recs m WHERE m.book = 'projetos.medicoes'
     AND NOT EXISTS (SELECT 1 FROM hammer_one.project_billing b WHERE b.project_id = m.project_id))
  UNION ALL SELECT 212, 'Projetos e Operações', 'Portal: receita / custos / mão de obra / margem (R$)', '23400.00 / 10620.50 / 1197.50 / 11582.00',
    (SELECT revenue || ' / ' || costs || ' / ' || labor || ' / ' || (revenue - costs - labor) FROM portal)
  UNION ALL SELECT 213, 'Projetos e Operações', 'Pessoas com horas aprovadas sem custo-hora', 'QA Carla Mendes (Compras)',
    (SELECT coalesce(string_agg(DISTINCT u.name, ', '), '(nenhuma)') FROM labor l JOIN hammer_one.users u ON u.id = l.owner_id WHERE l.rate IS NULL)
  -- Compras e Fornecedores -----------------------------------------------------------------------
  UNION ALL SELECT 301, 'Compras e Fornecedores', 'Solicitações por situação',
    'quoting=7 · approved=1 · ordered=1 · received=2 · rejected=1 · cancelled=1',
    (SELECT string_agg(s.st || '=' || (SELECT count(*) FROM reqs WHERE status = s.st), ' · ' ORDER BY s.ord)
     FROM unnest(ARRAY['quoting','approved','ordered','received','rejected','cancelled']) WITH ORDINALITY s(st, ord))
  UNION ALL SELECT 302, 'Compras e Fornecedores', 'Cotações / fornecedores distintos', '22 / 21',
    (SELECT count(*) || ' / ' || count(DISTINCT lower(trim(supplier))) FROM quotes)
  UNION ALL SELECT 303, 'Compras e Fornecedores', 'Em cotação acima de R$ 1.000 com menos de 3 fornecedores', '2',
    (SELECT count(*)::text FROM reqs r WHERE r.status = 'quoting'
     AND (SELECT max(amount) FROM quotes q WHERE q.request_id = r.id) > 1000
     AND (SELECT count(DISTINCT lower(trim(supplier))) FROM quotes q WHERE q.request_id = r.id) < 3)
  UNION ALL SELECT 304, 'Compras e Fornecedores', 'Aprovadas/pedidas/recebidas sem cotação vencedora', '0',
    (SELECT count(*)::text FROM reqs WHERE status IN ('approved','ordered','received') AND chosen_quote_id IS NULL)
  UNION ALL SELECT 305, 'Compras e Fornecedores', 'Vencedora acima da menor (com justificativa)', '1',
    (SELECT count(*)::text FROM reqs r JOIN quotes c ON c.id = r.chosen_quote_id
     WHERE c.amount > (SELECT min(amount) FROM quotes q WHERE q.request_id = r.id) AND char_length(r.justification) >= 10)
  UNION ALL SELECT 306, 'Compras e Fornecedores', 'Decididas pela própria pessoa solicitante', '0',
    (SELECT count(*)::text FROM reqs WHERE decided_by = requester_id)
  UNION ALL SELECT 307, 'Compras e Fornecedores', 'Recebidas sem conta a pagar', '0',
    (SELECT count(*)::text FROM reqs WHERE status = 'received' AND title_id IS NULL)
  UNION ALL SELECT 308, 'Compras e Fornecedores', 'Conta a pagar ≠ valor da cotação vencedora', '0',
    (SELECT count(*)::text FROM reqs r JOIN hammer_one.finance_titles t ON t.id = r.title_id JOIN quotes c ON c.id = r.chosen_quote_id
     WHERE t.total <> c.amount OR t.purchase_id IS DISTINCT FROM r.id)
  UNION ALL SELECT 309, 'Compras e Fornecedores', 'Títulos cujas parcelas não somam o total', '0',
    (SELECT count(*)::text FROM hammer_one.finance_titles t WHERE t.purchase_id LIKE 'qa-cmp-%'
     AND t.total <> (SELECT coalesce(sum(amount), 0) FROM hammer_one.finance_installments i WHERE i.title_id = t.id))
  UNION ALL SELECT 310, 'Compras e Fornecedores', 'Aprovação do título "DataHouse Servidores"', 'pending 1/2',
    (SELECT t.approval_status || ' ' || (SELECT count(*) FROM hammer_one.finance_approvals a WHERE a.title_id = t.id AND a.decision = 'approved')
            || '/' || t.required_approvals FROM hammer_one.finance_titles t WHERE t.id = 'qa-tit-10')
  -- Permissões do perfil 'admin' -------------------------------------------------------------------
  UNION ALL SELECT 900 + row_number() OVER (ORDER BY m.menu), m.menu, 'Permissões faltando no perfil admin', '(nenhuma)',
    coalesce(x.faltando, '(nenhuma)')
  FROM (SELECT DISTINCT menu FROM needed) m LEFT JOIN missing x ON x.menu = m.menu
)
SELECT menu, verificacao, esperado, coalesce(encontrado, '(vazio)') AS encontrado,
  CASE WHEN esperado = encontrado THEN 'OK' ELSE 'FALHA' END AS resultado
FROM checks
ORDER BY ordem;
