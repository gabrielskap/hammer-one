# Hammer One · V0.1

Base do sistema interno da Hammer Consult em português do Brasil. A demonstração local permite revisar os módulos com dados fictícios. O piloto de Projetos e Tarefas também roda com API NestJS e PostgreSQL para homologação. A interface usa as versões oficiais colorida e branca da marca e a paleta `#04cd6c`, `#083c6b` e `#ffffff`.

## Executar localmente

Requisitos: Node.js 22.12 ou superior e npm.

```bash
npm ci
npm run dev
```

Abra o endereço local informado pelo Vite. Selecione **Administrador demo** para administrar o ambiente ou **Consulta demo** para experimentar a navegação restrita. As contas de demonstração entram sem senha. A tela de entrada oferece **Restaurar dados demo** para recuperar a configuração inicial e apagar as alterações locais, inclusive quando uma conta ou seu perfil estiver desativado.

## Executar o piloto com PostgreSQL

Crie um banco PostgreSQL para homologação e configure as variáveis em um arquivo local `.env.pilot`. A migração cria o schema `hammer_pilot` nesse banco. Use dados e senhas fictícios durante a validação.

| Variável | Valor |
| --- | --- |
| `HAMMER_DATABASE_URL` | URL de conexão do banco PostgreSQL de homologação, gravada no ambiente local |
| `HAMMER_PILOT_ADMIN_PASSWORD` | Senha fictícia para `admin@piloto.hammer.example` |
| `HAMMER_PILOT_VIEWER_PASSWORD` | Outra senha fictícia para `consulta@piloto.hammer.example` |
| `VITE_HAMMER_PILOT` | `1` para habilitar o login do piloto |
| `HAMMER_PILOT_PORT` | Opcional. Porta da API em `127.0.0.1`, com padrão `4300` |
| `HAMMER_PILOT_PROXY_URL` | Opcional. URL da API para o Vite quando a porta for alterada |
| `HAMMER_PILOT_COOKIE_SECURE` | Use `1` em homologação com HTTPS |

As duas senhas precisam ter entre 12 e 128 caracteres. O preparo inicial é idempotente e preserva as senhas e os registros que já existem no banco.

```bash
npm ci
npm run api:build
npm run api:migrate
npm run api:seed
npm run api:start
```

Em outro terminal, execute `npm run dev -- --mode pilot`. O Vite encaminha `/api/pilot` à API local. Na publicação de um build do piloto, sirva a interface e encaminhe esse caminho para a API na mesma origem.

Entre como administrador, cadastre um projeto vinculado à **Equipe Atlas · Piloto**, crie uma tarefa e mova-a para **Concluídas**. Confira a **Visão geral** e a **Auditoria**. Depois, saia e entre como consulta. Essa conta lê somente os projetos da sua unidade e das unidades subordinadas. O exemplo **Projeto interno da Administração** ajuda a conferir o isolamento.

## API do piloto

- `POST /api/pilot/auth/login` recebe `{ email, password }` e abre uma sessão por cookie. `POST /api/pilot/auth/logout` revoga a sessão.
- `GET /api/pilot/workspace` devolve o identificador da conta autenticada e o recorte permitido de organização, projetos, tarefas e auditoria.
- `POST /api/pilot/projects` e `PUT /api/pilot/projects/:projectId` criam e editam projetos.
- `POST /api/pilot/projects/:projectId/tasks`, `PUT /api/pilot/projects/:projectId/tasks/:taskId` e `PATCH /api/pilot/projects/:projectId/tasks/:taskId/status` operam as tarefas. Os formulários e a API compartilham as validações de entrada.

O servidor identifica o autor pelo cookie e grava mudanças em transações no PostgreSQL. O piloto usa senhas protegidas com Argon2id, sessão revogável de oito horas e registro de autoria das alterações. Os perfis do piloto são **administração** e **consulta da unidade**. A organização fica disponível para consulta administrativa nessa fase.

O backend está em `server/`, com NestJS, o driver `pg` e migração SQL versionada. Consulte os guias oficiais para preparar o ambiente. [NestJS](https://docs.nestjs.com/first-steps) · [PostgreSQL](https://www.postgresql.org/download/)

## O que está disponível

| Área | Funcionalidades da V0.1 |
| --- | --- |
| Workspace | Menu recolhível, navegação móvel, busca por páginas e registros permitidos (Ctrl/Cmd + K), tema claro e escuro, notificações locais e catálogo de módulos |
| Dashboard | Gráfico financeiro fictício, indicadores calculados dos projetos e tarefas locais, acessos rápidos e atividade recente conforme o acesso da conta |
| Usuários | Criar, editar, desativar e reativar, com múltiplos perfis, unidade vinculada, busca, filtro e paginação |
| Perfis | Criar, editar, duplicar, desativar, reativar e simular acesso por recurso, ação, atributos e data |
| Organização | Empresa, filial, departamento, centro de custo, cargo, equipe e projeto, com hierarquia, lista e edição |
| Configurações | Nome do workspace, fuso horário e disponibilidade dos módulos |
| Solicitações e aprovações | Envio e acompanhamento das próprias solicitações, aprovação ou devolução por outra conta autorizada, notificação local da decisão e histórico de alterações na auditoria |
| Importações e integrações | Exemplos e abertura local de CSV/JSON fictícios, separador configurável, mapeamento, prévia, validação, duplicidades e histórico do resumo |
| Relatórios e metas | Consulta e exportação filtrada de usuários, estrutura organizacional e aprovações. Metas demo editáveis, com comparação à conclusão de tarefas no recorte visível |
| Projetos e Operações | Diretório, quadro de tarefas, progresso, horas, medições, custos e previsões de faturamento demonstrativos por projeto |
| Ferramentas corporativas | Documentos de texto com prévia e download, comunicados com publicação, portal do colaborador e calendário com filtros de projeto, responsável e situação |
| Módulos operacionais | Cadastros e acompanhamento demo de contas a pagar e receber, oportunidades, contratos, cotações e registros de RH/DP |
| Outros módulos | Telas de planejamento para licitações, logística, patrimônio, estoque, TI, jurídico, compliance, fiscal e contábil, além das áreas evolutivas |

Para experimentar uma solicitação de ponta a ponta, envie-a como **Consulta demo**, troque para **Administrador demo** no mesmo navegador e analise-a em **Aprovações**. Ao voltar à conta solicitante, o sino oferece um atalho para a decisão.

Em **Importações e Integrações**, escolha um exemplo ou abra um arquivo fictício em UTF-8 de até 1 MB e 500 registros. Para CSV, escolha vírgula, ponto e vírgula ou tabulação antes de abrir. Para JSON, use uma lista de objetos com valores simples. **Registrar simulação** guarda a origem genérica e as contagens da prévia. O conteúdo do arquivo é usado apenas na simulação em memória.

Em **Projetos e Operações**, o **Administrador demo** pode cadastrar um projeto vinculado a uma unidade, criar tarefas para usuários fictícios e movimentá-las pelas situações do quadro. A conta **Consulta demo** pode explorar o piloto em modo de leitura. Ao voltar à **Visão geral**, os cartões e a lista de progresso mostram os dados disponíveis para a conta.

Na ficha do projeto, use **Registros do projeto** para cadastrar horas, medições, custos e previsões de faturamento. A **Visão geral** acompanha as tarefas. O **Portal do colaborador** reúne tarefas próprias, solicitações, documentos e comunicados publicados.

### Semântica do simulador de acesso

Uma conta pode ter vários perfis. Uma ação requer uma regra ativa correspondente. Uma regra sem atributos tem escopo global. Se houver atributos, todos precisam corresponder no registro simulado. O valor de cada atributo pode ser fixo ou derivado do usuário. Permissões temporárias incluem o dia de expiração no fuso do workspace. Perfis inativos deixam de conceder acesso e mantêm os vínculos. A autoaprovação é bloqueada mesmo com uma regra global.

As rotas e os cadastros gerais da demonstração exigem a permissão global correspondente. A central de aprovações também avalia as ações contra os atributos de cada solicitação. Recursos operacionais detalhados aparecem no catálogo do simulador e serão aplicados aos fluxos reais quando esses módulos forem implementados.

O piloto usa os projetos da estrutura organizacional como cadastro de referência. As ações sobre projetos respeitam o escopo do projeto e do responsável. As ações sobre tarefas avaliam o escopo organizacional do projeto e o responsável pela tarefa. O progresso divide o número de tarefas concluídas pelo total de tarefas que a conta pode consultar.

## Arquitetura

- `src/app` concentra rotas, sessão de demonstração, tema e navegação. O roteamento por hash suporta hospedagem estática sem regras de reescrita.
- `src/features` organiza as páginas por funcionalidade. A interface consulta e altera dados por TanStack Query.
- `src/ui` e `src/styles.css` contêm os componentes, tokens e padrões de layout. Tailwind CSS, Lucide e componentes locais com Radix Dialog seguem a composição do shadcn/ui.
- `src/domain` contém o catálogo de recursos e módulos, contratos Zod, hierarquia e avaliação RBAC/ABAC. Os formulários de cadastro usam React Hook Form e validação Zod. O editor de regras mantém o rascunho local até a validação completa.
- `src/api/contract.ts` define a interface consumida pela aplicação. O adaptador local mantém cadastros e migra versões anteriores. O histórico de importação fica no navegador e é apagado junto com o restante da demonstração em **Restaurar dados demo**.
- `public` guarda os PNGs oficiais fornecidos, preservados no formato original. A fonte também é servida localmente.

## Verificações

```bash
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Para testar o fluxo com o servidor, configure também `HAMMER_PILOT_TEST_DATABASE_URL` em `.env.pilot` apontando para um banco descartável. A suíte aplica a migração, prepara os exemplos e grava registros de teste. Execute `npm run test:pilot` com um navegador Playwright instalado ou `HAMMER_BROWSER_CHANNEL=msedge`. Ela verifica permissões, gravação, retomada após reiniciar a API e o percurso de criação e consulta pelo frontend.

O Playwright valida o build nas larguras de 1440 px e 390 px. No Windows com Microsoft Edge instalado, é possível usar o navegador existente:

```powershell
$env:HAMMER_BROWSER_CHANNEL = 'msedge'
npm.cmd run test:e2e
```

Para revisar o build localmente, execute `npm run preview` depois de `npm run build`. O diretório de saída é `dist/`.

## Contrato HTTP de demonstração

O modo padrão usa armazenamento local. Para testar a comunicação com um serviço de dados fictícios, configure `VITE_HAMMER_DEMO_API_URL` antes de iniciar ou compilar a aplicação. Use uma URL relativa servida na mesma origem ou um serviço de desenvolvimento autorizado. O protocolo desta opção é um contrato de teste para a interface.

| Operação | Contrato de teste |
| --- | --- |
| Carregar workspace | `GET /workspace` com o JSON validado por `stateSchema` em `src/domain/model.ts` |
| Carregar painel | `GET /dashboard` com `{ finance: [{ month, income, costs }] }` |
| Gravar alterações | `POST /commands/<método>` com o corpo `{ "args": [...] }` na ordem do método em `src/api/contract.ts`. Retorne sucesso 2xx ao concluir |
| Sessão e erros | 401 encaminha à entrada, 403 informa falta de acesso e falhas de rede ou 5xx oferecem nova tentativa nas consultas. A sessão demo expira após oito horas |

O adaptador HTTP é para homologação com dados fictícios. O serviço definitivo deverá estabelecer a identidade e validar cada permissão no servidor. O contrato, a autenticação e as fontes de produção dependem da API da Hammer.

## Limites e backlog

- O modo local usa dados de exemplo e sessão demo. O piloto grava no PostgreSQL e autentica duas contas de homologação. A operação corporativa ainda depende da validação de regras, fontes e identidade de produção.
- O Hammer One foi planejado para coexistir com os sistemas atuais. Identificar fontes, formatos e proprietários dos dados antes de adaptar a prévia demonstrativa a uma importação real com trilha de origem e reprocessamento.
- Definir tipos de solicitação, responsáveis e alçadas; escolher indicadores e metas corporativas; validar quais dados podem ser exportados.
- Homologar os campos, as etapas de aprovação e os valores de cada área. O piloto de projetos cobre lançamentos gerenciais fictícios. A operação oficial de medições e faturamento depende do levantamento.
- Levantar a operação da Hammer e os processos de contabilidade e Departamento Pessoal. Validar alçadas, segregação de funções, escopos organizacionais, cadastros e fontes de indicadores antes da homologação.
- Validar o piloto com a equipe e evoluir o modelo de permissões, identidade corporativa, administração de usuários e integração dos demais módulos.
- Desenvolver RH e DP como um módulo integrado. O motor próprio de folha ficará para uma fase posterior, com rubricas, parâmetros versionados, vigência, simulação e homologação. A V0.1 contém a tela de planejamento e dados demonstrativos, sem cálculos legais ou transmissões oficiais.
- Evoluir as áreas operacionais após o levantamento, começando por um fluxo real homologado e pelos cadastros transversais que ele utiliza.
