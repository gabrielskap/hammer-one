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

O desenvolvimento está a cargo de um único desenvolvedor. A Hammer ainda precisa definir a ordem de implantação e os prazos. A V0.1 opera com persistência em PostgreSQL e autorização no servidor; os módulos com regras provisórias aguardam homologação das áreas.

## 2. Requisitos confirmados

| ID | Requisito | Situação na V0.1 |
| --- | --- | --- |
| HO-01 | Manter os sistemas atuais em operação e importar para o Hammer One os dados acordados com as áreas. | Importação de unidades e serviços com prévia e validação. Fontes e regras de importação da Hammer seguem pendentes. |
| HO-02 | Usar PostgreSQL, com administração via DBeaver. O frontend acessa os dados exclusivamente pela API do backend. | Aplicado no sistema. |
| HO-03 | Criar, editar, duplicar e desativar perfis pela interface, com permissões por módulo, recurso e ação e composição de perfis. Aplicar controles por atributo, menor privilégio, segregação de funções e auditoria. | Configuração de perfis e recortes por atributo no sistema. A cobertura de autorizações, alçadas e segregação por fluxo será ampliada à medida que os módulos operacionais forem implementados. |
| HO-04 | Suportar cobrança de serviços por UST (Unidade de Serviço Técnico) ou ponto de função. | Projetos, horas, medições, custos e previsões de faturamento persistidos no sistema como registros gerenciais. Critérios de medição e cobrança pendentes. |
| HO-05 | Cadastrar colaboradores CLT e PJ. Concentrar recrutamento, treinamentos, folha e demais rotinas de RH e DP em um módulo integrado. | Registros genéricos de colaboradores, admissões, férias e benefícios persistidos no sistema. O cadastro funcional por tipo de vínculo ainda precisa ser definido. As contas de acesso têm cadastro próprio. |
| HO-06 | Desenvolver internamente o motor de cálculo da folha e o processamento das obrigações trabalhistas, com parametrização editável. | Requisito de evolução. A V0.1 apresenta dados fictícios e o planejamento da folha. |
| HO-07 | Emitir contratos a partir de modelos reutilizáveis e totalmente editáveis. | O sistema possui contratos por modelo e documentos de texto. A emissão a partir de modelos contratuais editáveis é uma evolução. |
| HO-08 | Apoiar o fluxo interno de emissão de notas fiscais e programação de pagamentos. | Contas a pagar e a receber persistidas no sistema para homologação. O emissor, as responsabilidades e o fluxo de notas e pagamentos por tipo de vínculo estão em levantamento. |

## 3. Funcionalidades

O Hammer One tem um único modo de operação: a interface consome a API NestJS, que grava no PostgreSQL (schema `hammer_one`) e valida cada permissão. A antiga demonstração local com dados fictícios foi removida.

| Área | Disponível |
| --- | --- |
| Visão geral e calendário | Indicadores de projetos e tarefas, calendário e gráfico mensal de contas a pagar e a receber em aberto, conforme o acesso da conta. |
| Administração | Usuários (com e-mail real e senha local ou login corporativo), perfis, simulador de regras, dados da empresa, integrações, LGPD e auditoria. |
| Projetos e Operações | Projetos, quadro de tarefas, horas com aprovação, medições, custos, faturamento e margem, com trilha de alterações. |
| Serviços corporativos | Solicitações e decisões, notificações por conta, portal, documentos, comunicados, relatórios, metas e importação de unidades ou serviços. |
| Áreas operacionais | Financeiro, compras, contratos, CRM e RH/DP com modelo próprio e regras provisórias. |
| Demais áreas | Diretoria, licitações, logística, patrimônio, estoque, TI, jurídico, compliance, fiscal e contábil, automações, portais externos e assistente ficam fora do menu até a Hammer confirmar o escopo. |

### Navegação

A barra lateral tem atalhos diretos em **Workspace** e **Setores**. No dashboard, as operações são agrupadas em oito setores conforme as permissões da conta. **Configurações** abre em **Empresa**. Seus subtópicos são Empresa, Integrações, LGPD, Usuários, Perfis e permissões e Auditoria. A visibilidade dos setores depende das permissões da conta.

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

1. A administração vincula contas e perfis às unidades existentes. Unidades novas podem ser cadastradas por importação. A unidade vinculada e as regras dos perfis determinam o recorte que cada conta pode operar.
2. Uma conta autorizada cadastra o projeto sob uma unidade superior ativa. Nome e código identificam o projeto. Responsável, datas e descrição complementam o cadastro. O prazo, quando informado com a data inicial, precisa ser igual ou posterior a ela.
3. Na ficha do projeto, a equipe cria tarefas, define responsável e prazo e move cada tarefa entre **A fazer**, **Em andamento** e **Concluída**. O progresso usa a proporção de tarefas concluídas dentro do conjunto que a conta pode consultar.
4. Em **Apontamentos de horas**, a conta autorizada registra título, tipo, data, duração e observações. Os tipos do sistema são **Atividade**, **Reunião** e **Revisão**. Cada lançamento aceita de 0,01 a 24 horas, com até duas casas decimais. A API atribui a titularidade a quem registrou e a preserva nas correções. O total soma os lançamentos visíveis no período selecionado.
5. A auditoria registra o autor das criações e alterações. Projetos arquivados ficam disponíveis para consulta conforme o acesso da conta. Aprovação de horas, limite diário acumulado e integração com folha e faturamento dependem de definição funcional.

### Fluxos corporativos

- **Solicitações internas.** A pessoa solicitante pode acompanhar a própria solicitação. Outra conta autorizada aprova ou devolve em **Aprovações**. A decisão gera uma notificação para quem solicitou. O sistema aplica o bloqueio de autoaprovação no servidor e grava a decisão e a leitura das notificações.
- **Importações.** A interface lê arquivos CSV ou JSON em UTF-8 de até 1 MB e 500 registros. Permite mapear campos e revisar erros e duplicidades. A API revalida as linhas mapeadas e grava os registros aceitos, o resumo do lote e as referências de origem por linha. A importação de unidades exige as permissões de consulta e cadastro de **Importação de unidades**, além das permissões gerais do módulo.
- **Relatórios e metas.** A interface permite consultar e exportar recortes de usuários, unidades organizacionais e aprovações, conforme as permissões. A meta de conclusão considera as tarefas dos projetos ativos visíveis para a conta.

## 4. Arquitetura técnica

```mermaid
flowchart TD
    A[Interface React] --> B[API NestJS]
    B --> C[PostgreSQL]
    B --> D[Provedor OpenID Connect]
    E[DBeaver] --> C
```

O diagrama representa o sistema com login corporativo habilitado. O DBeaver é usado para administração do PostgreSQL. O sistema usa `/api` na mesma origem da interface. Durante o desenvolvimento, o Vite encaminha esse caminho à API local. O login por senha atende à configuração padrão do sistema e o OpenID Connect é configurável.

| Camada | Tecnologia e responsabilidade | Referência |
| --- | --- | --- |
| Interface | React 19, TypeScript, Vite, Tailwind CSS e roteamento por hash. | [`src/app`](../src/app), [`src/features`](../src/features), [`src/ui`](../src/ui) |
| Dados da interface | TanStack Query para consultas, mutações e atualização do workspace. Cliente HTTP único para a API. | [`src/api/client.ts`](../src/api/client.ts), [`src/api/contract.ts`](../src/api/contract.ts) |
| Domínio compartilhado | Zod para validação de entradas e estado, React Hook Form nos formulários e regras compartilhadas de projetos, estrutura e acesso. | [`src/domain`](../src/domain) |
| Aplicação do servidor | NestJS com controladores, autenticação, autorização, serviços por área e driver `pg`. | [`server/src/main.ts`](../server/src/main.ts), [`server/src`](../server/src) |
| Persistência | PostgreSQL em `hammer_one`, com migrações SQL versionadas. | [`server/migrations`](../server/migrations) |
| Verificação | Vitest e integração de API, navegador e PostgreSQL. | [`server/test`](../server/test) |

### Modelo de dados do sistema

| Estrutura | Finalidade e relacionamentos |
| --- | --- |
| `units` | Hierarquia autorreferente de empresas, filiais, departamentos, centros de custo, cargos, equipes e projetos. Cada código é único, ignorando maiúsculas e minúsculas. |
| `users`, `profiles`, `user_profiles` | A conta tem unidade, status e um método de entrada. `user_profiles` permite vincular vários perfis. Cada perfil armazena regras em `jsonb`. |
| `sessions`, `oidc_flows` | Sessões revogáveis e tentativas temporárias de login corporativo. O banco armazena o hash do token de sessão. |
| `projects`, `tasks` | O projeto referencia o nó correspondente de `units` e pode ter um responsável. Cada tarefa pertence a um projeto e pode ter um responsável. |
| `project_hours` | Apontamento vinculado ao projeto e à conta titular. A duração é armazenada em centésimos inteiros de hora. |
| `work_records` | Registros gerenciais por área, com unidade, responsável e vínculo ao projeto quando aplicável. Inclui documentos, comunicados e metas. |
| `internal_requests`, `notification_reads` | Solicitações por conta e unidade, decisões com identificação do avaliador e marcador de leitura por conta. |
| `workspace_settings` | Nome e fuso horário do workspace, usados em exibições, auditoria e regras de vigência. |
| `import_batches`, `import_entries`, `service_catalog` | Resumo do lote, rastreio da linha importada e catálogo de serviços. |
| `audit_events`, `migrations` | Eventos de auditoria com autor e referências disponíveis ao registro alterado, além do controle das migrações aplicadas. |

As operações que geram auditoria gravam a mudança e o evento na mesma transação. As migrações `001` a `004` criam a base, acrescentam perfis, introduzem login corporativo e adicionam os apontamentos. A migração [`005`](../server/migrations/005-operations.sql) conecta os registros operacionais e os serviços corporativos do sistema. A API retorna até 200 eventos recentes para quem pode consultar a auditoria. Os requisitos de retenção, exportação e auditoria corporativa precisam de homologação.

## 5. Perfis, autenticação e acesso

**RBAC** associa permissões aos perfis vinculados à conta. **ABAC** restringe o alcance dessas permissões com atributos do registro e da conta. O avaliador concede a ação quando uma regra de um perfil ativo corresponde ao recurso, à ação, à vigência e a todos os atributos configurados. Uma regra sem atributos tem escopo global. A validade inclui a data final no fuso do workspace, inicialmente `America/Sao_Paulo`.

| Configuração | Comportamento do sistema |
| --- | --- |
| Administração | Perfil protegido. Deve permanecer atribuído a pelo menos uma conta ativa elegível para administrar. |
| Consulta da unidade | Perfil inicial para consultar projetos e tarefas da unidade vinculada e das subordinadas. O acesso a horas é concedido separadamente. |
| Perfis personalizados | A gestão de perfis permite criar, editar, duplicar, simular e desativar perfis via interface. O catálogo do sistema inclui visão geral, calendário, projetos, tarefas, registros operacionais, solicitações, aprovações, relatórios, importações e portal. |
| Escopos operacionais | As regras podem usar unidade e subordinadas, atributos da hierarquia ou responsável pelo registro nos recursos que admitem escopo. Tarefas, horas e registros de projeto também exigem acesso ao projeto. A edição de registros verifica os escopos atual e resultante. |
| Limites da configuração | A composição por múltiplos perfis está disponível. A hierarquia atual é organizacional. O fluxo de solicitações bloqueia a autoaprovação. Herança entre perfis, alçadas e demais regras de segregação por processo são itens de evolução. |

As contas de senha usam Argon2id e recebem sessão revogável de oito horas por cookie `HttpOnly`. Alterações de senha, e-mail, unidade, perfis atribuídos ou identidade corporativa revogam as sessões da conta, assim como a desativação. A API identifica o autor pela sessão e verifica permissões no servidor.

O login corporativo usa OpenID Connect com fluxo de código e PKCE S256. A administração vincula previamente a conta pelo par emissor e `sub`. O acesso à Hammer One continua regido pelos perfis atribuídos localmente. Os modos `password`, `hybrid` e `oidc` permitem ensaio local e migração gradual. Para iniciar em `oidc`, é necessário um administrador ativo com login corporativo confirmado. Consulte o [procedimento de configuração](../README.md#configurar-o-login-corporativo).

## 6. Contrato HTTP do sistema

As rotas abaixo são relativas a `/api`. As consultas de dados usam o cookie de sessão. As escritas esperam `Content-Type: application/json` e normalmente respondem `204`. A importação responde `200` com as contagens do lote. O frontend recarrega o workspace para obter o estado atualizado.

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

### Ambiente local

Com Node.js 22.12 ou superior, npm e um PostgreSQL acessível, copie `.env.example` para `.env.local`, informe `HAMMER_DATABASE_URL` e `HAMMER_ADMIN_PASSWORD` e execute:

```bash
npm ci
npm run dev
```

O comando compila a API, aplica as migrações, cria o primeiro administrador e sobe API e interface. Detalhes e variáveis opcionais estão no [README](../README.md#executar-localmente).

### Verificações

| Comando ou cenário | Verificação |
| --- | --- |
| `npm run typecheck` e `npm test` | Tipos e testes unitários da interface e do domínio. |
| `npm run api:build` | Compilação TypeScript da API. |
| `npm run build` | Build de produção da interface. |
| `npm run test:integration` | Testes com API, navegador e PostgreSQL para escopos, horas, registros operacionais, solicitações, importações, configurações, sessões e login corporativo com provedor local de teste. Configure `HAMMER_TEST_DATABASE_URL` para um banco descartável. |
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
