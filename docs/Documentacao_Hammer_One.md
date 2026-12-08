# Hammer One

Documentação funcional e técnica do sistema interno da Hammer Consult.

| Referência | Valor |
| --- | --- |
| Versão da aplicação | `0.1.0` |
| Data da revisão | 5 de dezembro de 2026 |
| Código de referência | [`aea4cb1`](https://github.com/gabrielskap/hammer-one/commit/aea4cb17d6a38eb32f0d3b99320a88c884ebf907) |
| Guia de execução | [README](../README.md) |

## 1. Objetivo e escopo

O Hammer One é um sistema web modular para reunir a gestão e a operação interna da Hammer Consult. O escopo abrange projetos e operações, financeiro, RH e Departamento Pessoal, comercial, contratos, compras, logística e demais áreas administrativas. A operação contábil, fiscal e de Departamento Pessoal deverá ser conduzida internamente. O sistema deverá coexistir com os sistemas atuais da Hammer e incorporar dados por importação, com fontes e entidades a definir.

O desenvolvimento está a cargo de um único desenvolvedor. A Hammer ainda precisa definir a ordem de implantação e os prazos. A V0.1 permite revisar fluxos com dados fictícios na demonstração e homologar um recorte com persistência no piloto PostgreSQL.

## 2. Requisitos confirmados

| ID | Requisito | Situação na V0.1 |
| --- | --- | --- |
| HO-01 | Manter os sistemas atuais em operação e importar para o Hammer One os dados acordados com as áreas. | Simulação local e importação de unidades e serviços no piloto. Fontes e regras de importação da Hammer seguem pendentes. |
| HO-02 | Usar PostgreSQL, com administração via DBeaver. O frontend acessa os dados exclusivamente pela API do backend. | Aplicado no piloto. |
| HO-03 | Criar, editar, duplicar e desativar perfis pela interface, com permissões por módulo, recurso e ação e composição de perfis. Aplicar controles por atributo, menor privilégio, segregação de funções e auditoria. | Configuração de perfis e recortes por atributo no piloto. A cobertura de autorizações, alçadas e segregação por fluxo será ampliada à medida que os módulos operacionais forem implementados. |
| HO-04 | Suportar cobrança de serviços por UST (Unidade de Serviço Técnico) ou ponto de função. | Projetos, horas, medições, custos e previsões de faturamento persistidos no piloto como registros gerenciais. Critérios de medição e cobrança pendentes. |
| HO-05 | Cadastrar colaboradores CLT e PJ. Concentrar recrutamento, treinamentos, folha e demais rotinas de RH e DP em um módulo integrado. | Registros genéricos de colaboradores, admissões, férias e benefícios persistidos no piloto. O cadastro funcional por tipo de vínculo ainda precisa ser definido. As contas de acesso têm cadastro próprio. |
| HO-06 | Desenvolver internamente o motor de cálculo da folha e o processamento das obrigações trabalhistas, com parametrização editável. | Requisito de evolução. A V0.1 apresenta dados fictícios e o planejamento da folha. |
| HO-07 | Emitir contratos a partir de modelos reutilizáveis e totalmente editáveis. | A demonstração e o piloto possuem registros de contratos e documentos de texto. A emissão a partir de modelos contratuais editáveis é uma evolução. |
| HO-08 | Apoiar o fluxo interno de emissão de notas fiscais e programação de pagamentos. | Contas a pagar e a receber persistidas no piloto para homologação. O emissor, as responsabilidades e o fluxo de notas e pagamentos por tipo de vínculo estão em levantamento. |

## 3. Ambientes e funcionalidades

| Ambiente | Fonte de dados | Uso |
| --- | --- | --- |
| Demonstração local | Dados fictícios armazenados no navegador | Avaliar navegação, perfis e fluxos de negócio. **Restaurar dados demo** reinicia os cadastros e o histórico local. |
| Demonstração HTTP | Serviço de teste configurado por `VITE_HAMMER_DEMO_API_URL` | Validar o consumo de um contrato HTTP fictício pela interface. O contrato está no [README](../README.md#contrato-http-de-demonstração). |
| Piloto PostgreSQL | API NestJS e schema `hammer_pilot` | Homologar com contas e dados de teste, persistência e autorização no servidor. Modo padrão de `npm run dev` e `npm run build`. A demonstração local exige `--mode demo` ou `VITE_HAMMER_DEMO=1`. |

| Área | Disponível na demonstração | Disponível no piloto PostgreSQL |
| --- | --- | --- |
| Visão geral e calendário | Indicadores de projetos e tarefas, gráfico financeiro fictício, busca, atalhos e calendário. | Indicadores de projetos e tarefas, calendário e gráfico mensal de contas a pagar e a receber em aberto, conforme o acesso da conta. |
| Administração | Usuários, perfis, simulador de acesso, hierarquia, auditoria local e configurações do workspace. | Usuários, perfis, simulador de regras do piloto, hierarquia, configurações do workspace e auditoria de operações persistidas. |
| Projetos e Operações | Projetos, quadro de tarefas, horas, medições, custos e previsões de faturamento. | Os mesmos cadastros com persistência e trilha de alterações, conforme as permissões da conta. |
| Serviços corporativos | Solicitações, aprovações, notificações, portal do colaborador, documentos, comunicados, relatórios, metas e simulação de importação. | Solicitações e decisões, leitura de notificações por conta, portal, documentos, comunicados, relatórios e metas. A importação grava unidades ou serviços após confirmação. |
| Áreas operacionais | Cadastros demonstrativos de financeiro, comercial, contratos, compras e RH/DP. | Registros operacionais genéricos persistidos, com consulta e edição conforme as permissões da conta. |
| Demais áreas | Catálogo e planejamento para diretoria, licitações, logística, patrimônio, estoque, TI, jurídico, compliance, fiscal e contábil, automações, portais externos e assistente corporativo. | Escopo de evolução. |

### Navegação

A barra lateral tem atalhos diretos em **Workspace** e **Setores**. No dashboard, as operações são agrupadas em oito setores conforme as permissões da conta. **Configurações** abre seus próprios subtópicos na barra lateral.

| Setor no dashboard | Operações e tópicos |
| --- | --- |
| Produto e Tecnologia | Projetos, tarefas, horas e importações. Inclui planejamento de produto, design, QA, dados e infraestrutura. |
| Comercial (Vendas) | Contatos, oportunidades e propostas. Inclui planejamento de negociações e parcerias. |
| Marketing | Planejamento de growth, conteúdo, performance e branding. |
| Sucesso e Atendimento | Planejamento de suporte técnico, onboarding e sucesso do cliente. |
| Financeiro | Contas a pagar e a receber, previsões de faturamento e relatórios. Inclui planejamento de tesouraria, emissão de notas e orçamento. |
| Recursos Humanos e DP | Colaboradores, admissões, férias, benefícios, portal e comunicados. Inclui planejamento de folha, ponto, recrutamento e desempenho. |
| Jurídico e Compliance | Registros de prestação de serviços, fornecimento e aditivos. Inclui planejamento de termos de uso, propriedade intelectual e privacidade. |
| Administrativo e Operações | Compras, fornecedores, solicitações internas, aprovações, documentos, medições e custos. Inclui planejamento de logística, patrimônio e TI interna. |

### Fluxo de projetos, tarefas e horas

1. A administração configura as unidades, as contas e os perfis. A unidade vinculada e as regras dos perfis determinam o recorte que cada conta pode operar.
2. Uma conta autorizada cadastra o projeto sob uma unidade superior ativa. Nome e código identificam o projeto. Responsável, datas e descrição complementam o cadastro. O prazo, quando informado com a data inicial, precisa ser igual ou posterior a ela.
3. Na ficha do projeto, a equipe cria tarefas, define responsável e prazo e move cada tarefa entre **A fazer**, **Em andamento** e **Concluída**. O progresso usa a proporção de tarefas concluídas dentro do conjunto que a conta pode consultar.
4. Em **Apontamentos de horas**, a conta autorizada registra título, tipo, data, duração e observações. Os tipos do piloto são **Atividade**, **Reunião** e **Revisão**. Cada lançamento aceita de 0,01 a 24 horas, com até duas casas decimais. A API atribui a titularidade a quem registrou e a preserva nas correções. O total soma os lançamentos visíveis no período selecionado.
5. A auditoria registra o autor das criações e alterações. Projetos arquivados ficam disponíveis para consulta conforme o acesso da conta. Aprovação de horas, limite diário acumulado e integração com folha e faturamento dependem de definição funcional.

### Fluxos corporativos

- **Solicitações internas.** A pessoa solicitante pode acompanhar a própria solicitação. Outra conta autorizada aprova ou devolve em **Aprovações**. A decisão gera uma notificação para quem solicitou. O piloto aplica o bloqueio de autoaprovação no servidor e grava a decisão e a leitura das notificações.
- **Importações.** A interface lê arquivos CSV ou JSON em UTF-8 de até 1 MB e 500 registros. Permite mapear campos e revisar erros e duplicidades. A demonstração registra o resumo localmente. No piloto, a API revalida as linhas mapeadas e grava os registros aceitos, o resumo do lote e as referências de origem por linha. A importação de unidades exige permissão de cadastro na estrutura organizacional.
- **Relatórios e metas.** A interface permite consultar e exportar recortes de usuários, estrutura organizacional e aprovações, conforme as permissões. A meta de conclusão considera as tarefas dos projetos ativos visíveis para a conta.

## 4. Arquitetura técnica

```mermaid
flowchart TD
    A[Interface React] --> B[API NestJS]
    B --> C[PostgreSQL]
    B --> D[Provedor OpenID Connect]
    E[DBeaver] --> C
```

O diagrama representa o piloto com login corporativo habilitado. O DBeaver é usado para administração do PostgreSQL. O piloto usa `/api/pilot` na mesma origem da interface. Durante o desenvolvimento, o Vite encaminha esse caminho à API local. O login por senha atende à configuração padrão do piloto e o OpenID Connect é configurável.

| Camada | Tecnologia e responsabilidade | Referência |
| --- | --- | --- |
| Interface | React 19, TypeScript, Vite, Tailwind CSS e roteamento por hash. | [`src/app`](../src/app), [`src/features`](../src/features), [`src/ui`](../src/ui) |
| Dados da interface | TanStack Query para consultas, mutações e atualização do workspace. Adaptadores para demonstração local, demonstração HTTP e piloto. | [`src/api/client.ts`](../src/api/client.ts), [`src/api/contract.ts`](../src/api/contract.ts) |
| Domínio compartilhado | Zod para validação de entradas e estado, React Hook Form nos formulários e regras compartilhadas de projetos, estrutura e acesso. | [`src/domain`](../src/domain) |
| Aplicação do servidor | NestJS com controladores, autenticação, autorização, serviços por área e driver `pg`. | [`server/src/main.ts`](../server/src/main.ts), [`server/src`](../server/src) |
| Persistência | PostgreSQL em `hammer_pilot`, com migrações SQL versionadas. | [`server/migrations`](../server/migrations) |
| Verificação | Vitest, Playwright e integração de API com PostgreSQL. | [`e2e`](../e2e), [`server/test`](../server/test) |

### Modelo de dados do piloto

| Estrutura | Finalidade e relacionamentos |
| --- | --- |
| `units` | Hierarquia autorreferente de empresas, filiais, departamentos, centros de custo, cargos, equipes e projetos. Cada código é único, ignorando maiúsculas e minúsculas. |
| `users`, `profiles`, `user_profiles` | A conta tem unidade, status e um método de entrada. `user_profiles` permite vincular vários perfis. Cada perfil armazena regras em `jsonb`. |
| `sessions`, `oidc_flows` | Sessões revogáveis e tentativas temporárias de login corporativo. O banco armazena o hash do token de sessão. |
| `projects`, `tasks` | O projeto referencia o nó correspondente de `units` e pode ter um responsável. Cada tarefa pertence a um projeto e pode ter um responsável. |
| `project_hours` | Apontamento vinculado ao projeto e à conta titular. A duração é armazenada em centésimos inteiros de hora. |
| `work_records` | Registros gerenciais por área, com unidade, responsável e vínculo ao projeto quando aplicável. Inclui documentos, comunicados e metas. |
| `internal_requests`, `notification_reads` | Solicitações por conta e unidade, decisões com identificação do avaliador e marcador de leitura por conta. |
| `workspace_settings` | Nome, fuso horário e áreas habilitadas no workspace. |
| `import_batches`, `import_entries`, `service_catalog` | Resumo do lote, rastreio da linha importada e catálogo de serviços. |
| `audit_events`, `migrations` | Eventos de auditoria com autor e referências disponíveis ao registro alterado, além do controle das migrações aplicadas. |

As operações que geram auditoria gravam a mudança e o evento na mesma transação. As migrações `001` a `004` criam a base, acrescentam perfis, introduzem login corporativo e adicionam os apontamentos. A migração [`005`](../server/migrations/005-operations.sql) conecta os registros operacionais e os serviços corporativos do piloto. A API retorna até 200 eventos recentes para quem pode consultar a auditoria. Os requisitos de retenção, exportação e auditoria corporativa precisam de homologação.

## 5. Perfis, autenticação e acesso

**RBAC** associa permissões aos perfis vinculados à conta. **ABAC** restringe o alcance dessas permissões com atributos do registro e da conta. O avaliador concede a ação quando uma regra de um perfil ativo corresponde ao recurso, à ação, à vigência e a todos os atributos configurados. Uma regra sem atributos tem escopo global. A validade inclui a data final no fuso do workspace, inicialmente `America/Sao_Paulo`.

| Configuração | Comportamento do piloto |
| --- | --- |
| Administração do piloto | Perfil protegido. Deve permanecer atribuído a pelo menos uma conta ativa elegível para administrar. |
| Consulta da unidade | Perfil inicial para consultar projetos e tarefas da unidade vinculada e das subordinadas. O acesso a horas é concedido separadamente. |
| Perfis personalizados | A gestão de perfis permite criar, editar, duplicar, simular e desativar perfis via interface. O catálogo do piloto inclui visão geral, calendário, projetos, tarefas, registros operacionais, solicitações, aprovações, relatórios, importações e portal. |
| Escopos operacionais | As regras podem usar unidade e subordinadas, atributos da hierarquia ou responsável pelo registro nos recursos que admitem escopo. Tarefas, horas e registros de projeto também exigem acesso ao projeto. A edição de registros verifica os escopos atual e resultante. |
| Limites da configuração | A composição por múltiplos perfis está disponível. A hierarquia atual é organizacional. O fluxo de solicitações bloqueia a autoaprovação. Herança entre perfis, alçadas e demais regras de segregação por processo são itens de evolução. |

As contas de senha usam Argon2id e recebem sessão revogável de oito horas por cookie `HttpOnly`. Alterações de senha, e-mail, unidade, perfis atribuídos ou identidade corporativa revogam as sessões da conta, assim como a desativação. A API identifica o autor pela sessão e verifica permissões no servidor.

O login corporativo usa OpenID Connect com fluxo de código e PKCE S256. A administração vincula previamente a conta pelo par emissor e `sub`. O acesso à Hammer One continua regido pelos perfis atribuídos localmente. Os modos `password`, `hybrid` e `oidc` permitem ensaio local e migração gradual. Para iniciar em `oidc`, é necessário um administrador ativo com login corporativo confirmado. Consulte o [procedimento de configuração](../README.md#configurar-o-login-corporativo).

## 6. Contrato HTTP do piloto

As rotas abaixo são relativas a `/api/pilot`. As consultas de dados usam o cookie de sessão. As escritas esperam `Content-Type: application/json` e normalmente respondem `204`. A importação responde `200` com as contagens do lote. O frontend recarrega o workspace para obter o estado atualizado.

| Método e rota | Operação |
| --- | --- |
| `GET /auth/options` | Consultar formas de login disponíveis. |
| `POST /auth/login`, `POST /auth/logout` | Abrir sessão local com `{ email, password }` e encerrar a sessão atual. O cliente envia `{}` no logout. |
| `GET /auth/corporate/start`, `GET /auth/corporate/callback` | Iniciar e concluir o login corporativo por redirecionamento. |
| `GET /workspace` | Obter `{ userId, state, auth }`. `state` contém o recorte de dados permitido à conta autenticada. |
| `POST /directory/:collection`, `PUT /directory/:collection/:id` | Criar e editar usuários, perfis ou unidades. Coleções válidas: `users`, `profiles`, `units`. |
| `PATCH /directory/:collection/:id/active` | Ativar ou desativar com `{ active }`. |
| `POST /projects`, `PUT /projects/:projectId` | Criar ou editar projeto com `name`, `code`, `parentId`, `ownerId`, `startsOn`, `dueOn` e `description`. |
| `POST /projects/:projectId/tasks`, `PUT /projects/:projectId/tasks/:taskId` | Criar ou editar tarefa com `title`, `description`, `assigneeId`, `dueOn` e `status`. |
| `PATCH /projects/:projectId/tasks/:taskId/status` | Alterar a situação com `{ status }`. Valores aceitos: `todo`, `inProgress`, `done`. |
| `POST /projects/:projectId/hours`, `PUT /projects/:projectId/hours/:hoursId` | Criar ou corrigir apontamento com `title`, `kind`, `date`, `number` e `detail`. Exemplo de duração decimal em `number`: `"1.50"`. |
| `POST /records`, `PUT /records/:id` | Criar ou editar registros operacionais de acordo com os campos de cada tipo de registro. |
| `POST /requests`, `PATCH /requests/:id/decision` | Abrir solicitação ou registrar a decisão `approved` ou `returned` com `{ status }`. |
| `POST /imports` | Confirmar as linhas mapeadas para `units` ou `services`. Retorna `{ valid, duplicate, invalid }`. |
| `PUT /settings` | Atualizar nome, fuso horário e áreas habilitadas no workspace. |
| `PUT /notifications/read` | Atualizar o marcador de leitura da conta com `{ seenThrough }` em formato ISO 8601. |

As validações de formato e regras de entrada podem retornar `400`. Sessão ausente ou revogada retorna `401`, operação fora do escopo retorna `403`, conflito de unicidade retorna `409` e conteúdo fora do formato JSON em rota de escrita retorna `415`. O código do [controlador](../server/src/main.ts) e os [schemas de domínio](../src/domain/model.ts) são a referência para evoluir o contrato.

## 7. Execução e homologação

### Demonstração local

Com Node.js 22.12 ou superior e npm disponíveis, execute na raiz do repositório:

```bash
npm ci
npm run dev
```

Abra a URL indicada pelo Vite e escolha **Administrador demo** ou **Consulta demo**. Para validar a compilação, execute `npm run build`. O resultado fica em `dist/` e pode ser revisado com `npm run preview`.

### Piloto PostgreSQL

Prepare um banco de homologação. Configure `HAMMER_DATABASE_URL`, `HAMMER_PILOT_ADMIN_PASSWORD`, `HAMMER_PILOT_VIEWER_PASSWORD` em `.env.pilot`. Use senhas fictícias distintas entre 12 e 128 caracteres. O arquivo de configuração local contém a conexão do banco e deve permanecer fora do Git.

```bash
npm ci
npm run api:build
npm run api:migrate
npm run api:seed
npm run api:start
```

Em outro terminal, execute `npm run dev -- --mode pilot`. O Vite encaminha `/api/pilot` para `127.0.0.1:4300` por padrão. Para preparar somente a conta administrativa inicial, use `npm run api:seed -- --admin-only` no passo de carga inicial. O [guia do piloto](../README.md#executar-o-piloto-com-postgresql) reúne variáveis opcionais, permissões de banco e instruções para login corporativo.

### Verificações

| Comando ou cenário | Verificação |
| --- | --- |
| `npm run typecheck` e `npm test` | Tipos e testes unitários da interface e do domínio. |
| `npm run api:build` | Compilação TypeScript da API. |
| `npm run test:e2e` | Build da interface e fluxos da demonstração em desktop (1440 px) e mobile (390 px). Use o Chromium do Playwright ou `HAMMER_BROWSER_CHANNEL=msedge`. |
| `npm run test:pilot` | Testes com API, navegador e PostgreSQL para escopos, horas, registros operacionais, solicitações, importações, configurações, sessões e login corporativo com provedor local de teste. Configure `HAMMER_PILOT_TEST_DATABASE_URL` para um banco descartável. |
| Homologação por unidade | Crie duas unidades com projetos distintos. Use contas de consulta em sessões separadas para conferir listagem, acesso por endereço direto e bloqueio de mudanças entre unidades. |
| Homologação de horas | Registre horas como operador, corrija a duração, confira o total filtrado e valide o recorte do gestor e a trilha de auditoria. |
| Homologação de operações | Confira a persistência de um lançamento, a decisão de uma solicitação por outra conta, a leitura da notificação e os resultados de um lote com linhas válidas, duplicadas e inválidas. |
| Homologação de identidade | Confirme o primeiro acesso de um administrador corporativo em `hybrid` antes de ativar `oidc`. Verifique escopos, revogação de sessão e procedimento de desligamento. |

## 8. Processos pendentes de homologação

| Tema | Definições necessárias |
| --- | --- |
| Operação e contratos | Tipos de serviço, aprovações de entregas, medição por UST ou PF, preços por contrato, evidências, cortes de competência, reajustes e momentos de emissão e cobrança. |
| Financeiro, fiscal e contábil | Emissor da NF por cenário, responsáveis, conciliação, alçadas, programação e execução de pagamentos, documentos, fechamento e integração contábil. |
| RH e DP | Regras de admissão, jornada, benefícios, férias e desligamento, além de rubricas, vigências, parâmetros, regras de cálculo e validação do processamento de obrigações. |
| Emissão de contratos | Tipos e modelos iniciais, campos variáveis, aprovadores, versionamento, formato de saída e requisitos de assinatura. |
| Dados e importações | Sistemas de origem, formatos, responsáveis, identificadores, fonte oficial por entidade, tratamento de duplicidades e reprocessamento. |
| Estrutura e acesso | Estrutura organizacional real, necessidade de múltiplos CNPJs ou filiais, perfis por área, alçadas, combinações incompatíveis, retenção de auditoria e gestão de entradas e desligamentos. |
| Planejamento | Áreas a homologar primeiro, responsáveis pela validação e critérios de entrada em operação. |

### Propostas para detalhamento

- **Medição e faturamento.** Estruturar o vínculo entre contrato, projeto, entrega, medição aprovada em UST ou PF e faturamento. A Hammer precisa validar os gatilhos e a relação entre horas registradas e unidades cobradas.
- **Folha própria.** Definir rubricas e parâmetros versionados por vigência, simulação por competência, memória de cálculo e trilha de aprovação. A validação funcional deve incluir reprodução de competências históricas de teste e conferência pelo DP e pela contabilidade.
- **Modelos contratuais.** Definir edição do texto e dos campos variáveis, prévia e histórico de versões. Ao emitir, manter uma cópia do conteúdo associado à versão utilizada e preservar o histórico das emissões anteriores.
- **Importação real.** Validar mapeamento e dados antes da gravação. Registrar origem e lote e definir como a repetição de um lote afeta dados já importados.
