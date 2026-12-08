# Plano de desenvolvimento — Hammer One (pós-V0.1)

## Contexto
A análise do repositório (commit `e0828c4`, documento "Hammer One — O que falta desenvolver") concluiu que a fundação está pronta, mas nenhum dos requisitos HO-01 a HO-08 está concluído. Sete áreas usam o cadastro genérico `work_records`, 12 mostram só uma tela "Planejado", e a API carrega o workspace inteiro numa chamada. Faltam ainda CI, backup e infraestrutura de produção. Este plano transforma essas lacunas em entregas sequenciais para um desenvolvedor, com um portão de homologação entre as fases.

## Padrão de cada módulo novo (aplicar em todas as fases)
1. **Migração** `server/migrations/00N-<dominio>.sql` com tabelas próprias. Incluir `version int` (controle otimista), `archived_at` (exclusão lógica) e FK para `units` (escopo).
2. **Domínio**: schemas Zod e regras puras em `src/domain/<dominio>.ts`, compartilhados entre interface e API.
3. **API**: módulo NestJS `server/src/<dominio>/` com rotas paginadas. Escritas passam por `writeWithAccess`, `requireAccess` e `audit` (`server/src/directory.ts`).
4. **Permissão**: recurso e ações em `src/domain/catalog.ts`, com escopo via `orgAttributes`/`projectTarget` (`src/domain/access.ts`, `src/domain/projects.ts`).
5. **Interface**: `src/features/<dominio>/`, reutilizando `src/ui/components.tsx` e `src/features/admin/Table.tsx`, com consultas próprias no `src/api/pilot-client.ts`.
6. **Testes**: unitários no domínio (Vitest), cenário em `server/test/pilot.integration.test.mjs` e fluxo E2E em `e2e/`.
7. **Migração de dados**: registros do `book` correspondente em `work_records` → tabela nova. Depois, remover o `book` de `src/domain/books.ts`.

---

## Fase 0 — Fundação de produção · 4–6 semanas · HO-02/HO-03
| # | Entrega | Arquivos-chave |
|---|---|---|
| 0.1 | CI no GitHub Actions: typecheck, test, api:build, test:e2e e test:pilot (PostgreSQL como serviço) | `.github/workflows/ci.yml` |
| 0.2 | ESLint + Prettier no pipeline | `eslint.config.js`, `package.json` |
| 0.3 | Descoberta automática de migrações (sem array fixo) | `server/src/database.ts` |
| 0.4 | Quebrar `GET /workspace`: manter sessão, diretório e configurações; criar `GET /projects`, `/projects/:id/tasks`, `/records?book&cursor`, `/requests`, `/audit?de&ate&cursor`; filtrar escopo de unidade no SQL | `server/src/projects.ts`, `operations.ts`, `src/api/pilot-client.ts`, `src/api/client.ts` |
| 0.5 | Invalidação seletiva no TanStack Query (fim do recarregamento total) | `src/api/client.ts` |
| 0.6 | Separar `main.ts` em módulos (auth, directory, projects, operations, imports) | `server/src/main.ts` |
| 0.7 | Controle otimista (`version`, resposta 409) e arquivamento com auditoria em registros, tarefas e horas | migração `006-hardening.sql` |
| 0.8 | Limite de tentativas de login persistido em tabela | `server/src/security.ts` |
| 0.9 | Auditoria com filtro por período, exportação e proteção: conta da API sem `UPDATE`/`DELETE` em `audit_events` | `server/src/projects.ts` (consulta atual com `LIMIT 200`) |
| 0.10 | Infra: Dockerfile da API, proxy (Caddy ou Nginx) com HTTPS, CSP/HSTS/X-Frame-Options, `GET /api/pilot/health`, logs JSON com id de requisição | `deploy/` |
| 0.11 | Backup `pg_dump` agendado + script de restauração testado | `deploy/backup/` |
| 0.12 | OIDC homologado com o provedor da Hammer, modo `oidc` em produção, build de produção sem os adaptadores demo | `src/api/client.ts`, `vite.config.ts` |

**Portão:** piloto em produção com OIDC, CI verde e restauração de backup testada.

## Fase 1 — Projetos até o faturamento · 8–10 semanas · HO-04
- **Serviços de apoio:** tabela `attachments` + armazenamento (disco ou S3 compatível). Fila simples (tabela `jobs` + worker) para e-mail transacional e lembretes.
- **Horas:** situação submetida → aprovada ou devolvida, sem autoaprovação (reaproveitar a regra de `src/domain/requests.ts`), e limite diário acumulado.
- **Contrato mínimo:** tabela `contracts` com cliente, modalidade (UST, PF ou hora), preço unitário e vigência, vinculada ao projeto.
- **Medição:** `measurements` + itens por projeto e contrato. Aprovação usa a ação `approve` que já existe em `projetos.medicoes`.
- **Faturamento:** previsão gerada pela medição aprovada. Substitui `projetos.faturamento` genérico.
- **Margem:** custo-hora por pessoa × horas + custos, por projeto.
- **Relatórios:** horas, medições e margem, com exportação XLSX (`src/features/reports/reportData.ts`).

**Portão:** a Hammer homologa uma medição real ponta a ponta.

## Fase 2 — Financeiro e Compras · 10–14 semanas · HO-08, HO-01
- Plano de contas, contas bancárias, contas a pagar e a receber com parcelas e baixas. Centros de custo reutilizam `units` do tipo centro de custo.
- Pagamentos: programação → aprovação com **alçada por valor** (novo atributo de regra no avaliador de `src/domain/access.ts`) → execução, com segregação entre quem cadastra, aprova e paga.
- Conciliação por OFX; CNAB numa segunda etapa.
- Compras: solicitação → cotação comparativa → pedido → recebimento → gera a conta a pagar.
- NFS-e: integração com o emissor escolhido.
- Importação real: novos destinos (clientes, fornecedores, lançamentos), desfazer e reprocessar lote, lotes grandes via jobs. Estender `src/domain/imports.ts`, `server/src/imports.ts` e `src/features/imports/preview.ts`.

**Portão:** o financeiro valida um ciclo completo de pagamento.

## Fase 3 — Contratos e Comercial · 8–10 semanas · HO-07
- `contract_templates` versionados, com variáveis `{{campo}}` e prévia. A emissão grava uma cópia imutável + PDF/DOCX.
- Assinatura eletrônica, alerta de vigência (jobs), reajuste por índice e aditivos vinculados ao contrato.
- CRM: clientes e contatos, funil com etapas configuráveis, propostas com itens e conversão proposta → contrato → projeto.

**Portão:** o jurídico aprova os modelos iniciais.

## Fase 4 — RH e DP cadastral · 8–10 semanas · HO-05
- `employees` CLT e PJ, admissão com checklist e anexos, jornada e ponto, férias por período aquisitivo, benefícios, desligamento.
- PJ: NF do prestador → conta a pagar (liga com a Fase 2).
- Portal de autoatendimento (`src/features/workspace/Portal.tsx`): férias, dados cadastrais e documentos.
- Auditoria de leitura de dados sensíveis, inventário LGPD e revisão periódica de acessos.

**Portão:** o DP homologa o cadastro funcional.

## Fase 5 — Motor de folha próprio · 16–24 semanas · HO-06
- Rubricas e parâmetros versionados por vigência. Motor de cálculo puro em `src/domain/payroll/`, 100% testável, com memória de cálculo.
- Simulação por competência → fechamento com aprovação → holerite em PDF. Obrigações legais (eSocial, FGTS Digital, DCTFWeb) por último.

**Portão:** a folha paralela confere com o processo atual por várias competências.

## Fase 6 — Demais áreas · 2–4 semanas cada
Cada área entra só depois que a Hammer confirmar o escopo, seguindo o padrão de módulo. Ordem sugerida: Diretoria (painel) → TI → Patrimônio → Jurídico/Compliance → Logística → Automações → Portais externos → Assistente. Marketing e Sucesso ganham recursos próprios no catálogo (hoje usam `settings` como marcador).

## Contínuo
- Atualizar `docs/Documentacao_Hammer_One.md` e o README a cada fase.
- Concentrar regras em `src/domain` para reduzir a duplicação com `src/api/mock.ts`. Avaliar aposentar o demo local após a Fase 1.

## Decisões da Hammer que bloqueiam fases
| Bloqueia | Decisão |
|---|---|
| F0 | Hospedagem, responsável pelo backup, provedor OIDC |
| F1 | Critérios UST/PF e relação entre horas e unidades cobradas |
| F2 | Alçadas, bancos, emissor NFS-e, fontes de importação |
| F3 | Modelos iniciais, provedor de assinatura |
| F4–F5 | Regras de DP, rubricas e parâmetros |
| F6 | Quais áreas permanecem no escopo |

## Verificação (em toda entrega)
- `npm run typecheck`, `npm test`, `npm run api:build`, `npm run test:e2e`, `npm run test:pilot` (com `HAMMER_PILOT_TEST_DATABASE_URL`), verdes no CI.
- Cenário de integração novo cobrindo escopo por unidade, permissão negada (403), conflito de versão (409) e auditoria.
- Roteiro manual de homologação (como os do README) executado pelo responsável da área antes de fechar o portão.

## Andamento (8 dez 2026)

As Fases 0 a 4 e a parte técnica da Fase 6 estão implementadas no código, **com regras provisórias** nas Fases 1 a 4. Os portões de homologação continuam valendo: nenhuma fase está homologada. A Fase 5 (folha e obrigações legais) não foi iniciada por decisão de escopo.

Verificado localmente: tipos, lint, 55 testes unitários, build da API e da interface, 26 testes de ponta a ponta da demonstração e análise sintática de todo o SQL (12 migrações e 180 consultas). **Não verificado:** a suíte de integração com PostgreSQL (`npm run test:pilot`) não foi executada contra as migrações 006 a 012 e ainda não cobre os módulos novos.

**Bancos:** as migrações 006 a 012 foram aplicadas em `hammer_one_homologacao` em 8 dez 2026 (versão 12). Esse banco tinha estruturas criadas fora das migrações (revisão de horas, campos de medição em `work_records` e a tabela `measurement_submissions`), todas vazias exceto 2 horas aprovadas; a migração 007 passou a criá-las quando faltam e reaproveitá-las quando existem, e o código usa esse modelo. `hammer_one_producao` também foi migrado para a versão 12 no mesmo dia: tinha as mesmas estruturas extras de medição (sem a revisão de horas) e nenhum dado (0 usuários, horas, registros e eventos), por isso não houve backup prévio. A API de produção precisa da versão nova do código; a anterior não grava medições nesse schema.

| Item | Situação | Onde |
|---|---|---|
| 0.1 CI | Feito | `.github/workflows/ci.yml` |
| 0.2 ESLint + Prettier | ESLint na CI; Prettier só local (sem reformatar o código existente) | `eslint.config.js`, `.prettierrc.json` |
| 0.3 Migrações | Descoberta automática e sequência validada | `server/src/database.ts` |
| 0.4 Consultas paginadas | **Parcial.** Auditoria paginada e módulos novos com rotas próprias; `GET /workspace` ainda devolve projetos, tarefas e registros inteiros | `server/src/audit.ts`, `server/src/http/` |
| 0.5 Invalidação seletiva | **Parcial.** Módulos novos usam consultas próprias; o workspace ainda recarrega após cada escrita | `src/api/client.ts` |
| 0.6 Controladores por domínio | Feito | `server/src/http/*.controller.ts` |
| 0.7 Versão e arquivamento | Versão em registros e horas; arquivamento em registros, horas e tarefas | migração 006 |
| 0.8 Limite de login persistido | Feito; atrás de proxy, configure `HAMMER_PILOT_TRUST_PROXY=1` | `server/src/security.ts` |
| 0.9 Auditoria | Período, paginação, CSV e tabela somente inserção | `server/src/audit.ts`, migração 006 |
| 0.10 Infra | Dockerfile, Caddy, compose, `/api/pilot/health`, cabeçalhos de segurança, logs JSON | `deploy/`, `server/src/main.ts` |
| 0.11 Backup | Scripts de backup e de teste de restauração (não executados aqui) | `deploy/backup/` |
| 0.12 Build sem demo | Conferido: o build do piloto não inclui código nem dados da demonstração | — |
| Fase 1 | Aprovação de horas, limite de 12 h/dia, condições de cobrança, medição aprovada gera faturamento, custo-hora, margem, anexos, fila de e-mail | migrações 007–008, `src/features/projects/ProjectFinance.tsx` |
| Fase 2 | Títulos com parcelas, 1 ou 2 aprovações, segregação, baixa, conciliação OFX, compras com cotações e recebimento que gera conta a pagar; lançamentos genéricos convertidos | migração 009, `src/features/finance/` |
| Fase 3 | Modelos versionados, texto imutável após emissão, assinatura manual, alerta de vigência, aditivos, CRM com funil | migração 010, `src/features/contracts/` |
| Fase 4 | Cadastro CLT/PJ, checklist de admissão, férias (saldo e fracionamento), desligamento que desativa a conta, NF de PJ, férias no portal | migração 011, `src/features/people/` |
| Fase 5 | Não iniciada (fora do escopo combinado) | — |
| Fase 6 | Marketing e Sucesso com recursos próprios; demais áreas aguardam confirmação de escopo | migração 012 |

**Ficou de fora ou pendente nas fases feitas:** exportação XLSX (há CSV), emissão de NFS-e e CNAB, novos destinos da importação real, geração de PDF/DOCX no servidor (há impressão para PDF no navegador), provedor de assinatura eletrônica, benefícios e registro de ponto, registro na auditoria da leitura de dados sensíveis, e os módulos novos funcionam só no piloto (a demonstração local mantém os cadastros genéricos).
