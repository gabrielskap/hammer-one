# Hammer One · V0.1

Sistema interno da Hammer Consult em português do Brasil. O aplicativo usa por padrão a API NestJS com PostgreSQL. A demonstração local, com dados fictícios no navegador, continua disponível como modo opcional. O ambiente conectado usa a API para operar projetos, registros de trabalho, solicitações, importações e administração do workspace. A interface usa as versões oficiais colorida e branca da marca e a paleta `#04cd6c`, `#083c6b` e `#ffffff`.

Consulte a [documentação funcional e técnica do Hammer One](docs/Documentacao_Hammer_One.md) para conhecer o escopo, os requisitos confirmados e o estado de cada módulo. O [plano de desenvolvimento](docs/Plano_de_Desenvolvimento.md) organiza o que falta em fases, com entregas, portões de homologação e decisões pendentes.

## Executar localmente

Requisitos: Node.js 22.12 ou superior e npm.

`npm run dev` e `npm run build` geram o **produto conectado**, que exige a API (veja a próxima seção). Para revisar a demonstração local sem servidor:

```bash
npm ci
npm run dev:demo
```

O build da demonstração é `npm run build:demo` (ou `VITE_HAMMER_DEMO=1`). O build padrão não inclui o código nem os dados da demonstração.

Abra o endereço local informado pelo Vite. Selecione **Administrador demo** para administrar o ambiente ou **Consulta demo** para experimentar a navegação restrita. As contas de demonstração entram sem senha. A tela de entrada oferece **Restaurar dados demo** para recuperar a configuração inicial e apagar as alterações locais, inclusive quando uma conta ou seu perfil estiver desativado.

## Executar o piloto com PostgreSQL

Crie um banco PostgreSQL para homologação e configure as variáveis em um arquivo local `.env.pilot`. A migração cria o schema `hammer_pilot` nesse banco. Use dados e senhas fictícios durante a validação.

| Variável | Valor |
| --- | --- |
| `HAMMER_DATABASE_URL` | URL de conexão do banco PostgreSQL de homologação, gravada no ambiente local |
| `HAMMER_PILOT_ADMIN_PASSWORD` | Senha fictícia para `admin@piloto.hammer.example` |
| `HAMMER_PILOT_VIEWER_PASSWORD` | Outra senha fictícia para `consulta@piloto.hammer.example` |
| `VITE_HAMMER_ENV_LABEL` | Opcional. Rótulo do ambiente no login, como `Homologação`. Deixe vazio em produção |
| `HAMMER_PILOT_PORT` | Opcional. Porta da API em `127.0.0.1`, com padrão `4300` |
| `HAMMER_PILOT_PROXY_URL` | Opcional. URL da API para o Vite quando a porta for alterada |
| `HAMMER_PILOT_COOKIE_SECURE` | Use `1` em homologação com HTTPS |

As duas senhas precisam ter entre 12 e 128 caracteres. O preparo inicial é idempotente e preserva as senhas, os vínculos e os registros que já existem no banco. Ao atualizar uma instalação do piloto, aplique as migrações antes de iniciar a API. A migração `002-access.sql` converte os acessos antigos em vínculos com os perfis iniciais. A migração `003-corporate-login.sql` acrescenta o vínculo corporativo e mantém as contas e sessões existentes no modo com senha.

A migração `004-project-hours.sql` cria a tabela de horas, vincula os apontamentos à auditoria e concede o recurso ao perfil protegido de administração. Se a API usa uma conta técnica dedicada, conceda a ela `SELECT`, `INSERT` e `UPDATE` em `hammer_pilot.project_hours` depois da migração.

```bash
npm ci
npm run api:build
npm run api:migrate
npm run api:seed
npm run api:start
```

Em outro terminal, execute `npm run dev -- --mode pilot` (o modo carrega `.env.pilot`) ou apenas `npm run dev`. O Vite encaminha `/api/pilot` à API local. Na publicação de um build do piloto, sirva a interface e encaminhe esse caminho para a API na mesma origem.

Para inicializar a homologação com apenas o administrador, configure `HAMMER_PILOT_ADMIN_PASSWORD` no arquivo local e execute `npm run api:seed -- --admin-only` após a migração. Essa opção prepara a unidade administrativa e a conta `admin@piloto.hammer.example`, sem carregar contas, projetos ou tarefas de exemplo.

### Validar os acessos na homologação

1. Entre como administrador. Em **Estrutura organizacional**, crie duas unidades subordinadas à empresa do piloto. Cadastre um projeto em cada uma.
2. Em **Usuários**, crie duas contas fictícias com senhas diferentes e e-mails no domínio `.example`. Vincule cada conta a uma unidade e atribua o perfil **Consulta da unidade**.
3. Abra cada conta em uma sessão de navegador separada. Em **Projetos e Operações**, cada conta deve consultar apenas o projeto da própria unidade. Acesse também o endereço direto de um projeto da outra unidade e confirme a mensagem de indisponibilidade.
4. Em **Perfis e permissões**, duplique o perfil de consulta para experimentar as ações **Cadastrar** e **Editar** com escopo. Acrescente, se necessário, o atributo **Responsável pelo registro**. Vincule o novo perfil a uma conta e teste após entrar novamente.
5. Desative uma conta pela tela **Usuários** enquanto a sessão dela estiver aberta. A API passa a rejeitar a sessão imediatamente. A aba ativa retorna ao login na próxima verificação periódica. Confira o autor da desativação na **Auditoria**.

### Validar o apontamento de horas

1. Em **Perfis e permissões**, dê ao operador acesso ao projeto da própria unidade e permissão para consultar, criar e editar apontamentos no escopo **Responsável pelo registro** igual ao usuário. Dê ao gestor permissão de consulta de projetos e horas no escopo **Unidade e subordinadas**.
2. Entre como operador, abra a ficha do projeto e use **Apontamentos de horas** para registrar uma atividade com data e duração. Corrija a duração e confira o total. Use o filtro de período para confirmar quais registros compõem o total exibido.
3. Entre como gestor da mesma unidade e confira o registro. Em uma conta de outra unidade, confirme que o projeto e seus apontamentos ficam indisponíveis. Na **Auditoria**, selecione **Horas** e confira o autor de cada operação.

A API vincula o lançamento à conta autenticada e mantém o responsável original nas correções. Cada lançamento aceita uma duração decimal de 0,01 a 24 horas. O total soma os apontamentos visíveis no recorte escolhido. A Hammer ainda precisa validar as regras de aprovação, o limite diário acumulado e as integrações com folha e faturamento.

### Operações conectadas

Após aplicar `005-operations.sql`, o ambiente conectado grava os registros operacionais, as solicitações e decisões, as leituras de notificações, as configurações e os lotes de importação. Se a API usa uma conta técnica dedicada, atualize as permissões sobre as tabelas novas antes de reiniciá-la.

- As telas de Financeiro, Comercial, Contratos, Compras e RH/DP cadastram e acompanham registros conforme as permissões do perfil. Projetos têm horas, medições, custos e previsões de faturamento. Documentos de texto, comunicados e metas também são gravados. A API aplica o escopo e registra alterações na auditoria.
- Uma solicitação do portal pode ser aprovada ou devolvida por outra conta autorizada. A decisão aparece no histórico e no sino do solicitante. Uma conta só vê os registros permitidos pelo seu perfil.
- Importações aceitam CSV ou JSON. Selecione o destino, mapeie as colunas e gere a prévia antes de confirmar. A API verifica linhas válidas, códigos duplicados e permissões. O lote confirmado aparece no histórico e os registros entram no catálogo de serviços ou na estrutura organizacional.
- O painel financeiro apresenta contas a receber e a pagar em aberto por mês de vencimento. Relatórios e exportações usam o recorte de dados acessível à conta. Folha de pagamento, emissão fiscal e integrações com bancos ou outros sistemas dependem da definição dos respectivos processos.

### Configurar a API de produção

Use `hammer_one_producao` e uma conta técnica com acesso restrito a esse banco. Aplique as migrações com a conta de manutenção. Configure `.env.production-server` no servidor de produção e mantenha o arquivo e a senha fora do repositório.

| Variável no servidor | Valor |
| --- | --- |
| `HAMMER_DATABASE_URL` | URL de `hammer_one_producao` com `sslmode=verify-full` e certificado confiável, ou o endereço de uma rota privada configurada abaixo |
| `HAMMER_DATABASE_PASSWORD_FILE` | Opcional. Caminho de um arquivo privado com a senha da conta técnica quando a URL não inclui senha |
| `HAMMER_PRODUCTION_TUNNEL` | Use `1` quando a URL aponta para o loopback de um túnel confiável até o banco |
| `HAMMER_PRODUCTION_VPN` | Use `1` quando a URL usa o IPv4 privado do PostgreSQL pela VPN |
| `HAMMER_PILOT_COOKIE_SECURE` | `1` para acesso HTTPS |
| `HAMMER_PILOT_PORT` | Porta local da API, como `4301` |

Em um banco recém-migrado e sem usuários ou unidades, compile a API com `npm run api:build` e execute `npm run api:seed:production-admin` uma vez. Forneça `HAMMER_PRODUCTION_ADMIN_NAME`, `HAMMER_PRODUCTION_ADMIN_EMAIL` e `HAMMER_PRODUCTION_ADMIN_PASSWORD` por variáveis privadas do processo e descarte a variável da senha ao concluir. O comando cria a empresa, a unidade administrativa e a conta autorizada. Para login corporativo, siga a configuração da próxima seção.

Inicie com `npm run api:start:production`. Compile o frontend com `npm run build` e encaminhe `/api/pilot` pela mesma origem HTTPS da interface. Preserve arquivos de configuração diferentes para homologação e produção.

### Configurar o login corporativo

Registre um cliente web confidencial no provedor OpenID Connect da Hammer. Cadastre a URL de retorno exata `<origem-do-app>/api/pilot/auth/corporate/callback`. O cliente usa o fluxo de código com PKCE S256, resposta por query e token de identidade assinado. Sirva o frontend e a API no mesmo domínio.

| Variável no servidor | Valor |
| --- | --- |
| `HAMMER_PILOT_AUTH_MODE` | `password` para o modo padrão com contas de teste, `hybrid` para habilitar o login corporativo durante a transição ou `oidc` para aceitar somente o login corporativo |
| `HAMMER_PILOT_PUBLIC_ORIGIN` | Origem HTTPS do app, sem caminho, consulta ou fragmento |
| `HAMMER_PILOT_OIDC_ISSUER` | Identificador exato do emissor, igual ao campo `issuer` do documento de descoberta |
| `HAMMER_PILOT_OIDC_CLIENT_ID` | Identificador do cliente web |
| `HAMMER_PILOT_OIDC_CLIENT_SECRET` | Segredo do cliente guardado no servidor |
| `HAMMER_PILOT_OIDC_CLIENT_AUTH` | Opcional. `client_secret_basic` por padrão ou `client_secret_post` conforme o registro no provedor |
| `HAMMER_PILOT_COOKIE_SECURE` | `1` para o app HTTPS |

1. Aplique a migração e inicie em `hybrid`. Entre com a conta administrativa de teste. Em **Usuários**, crie uma conta corporativa separada, atribua o perfil **Administração do piloto** e informe o `sub` dessa pessoa para este cliente. Obtenha o identificador pelo processo autorizado do provedor. O vínculo usa emissor e `sub`. O e-mail fica no cadastro. [Especificação OpenID Connect Core](https://openid.net/specs/openid-connect-core-1_0-errata2.html#ClaimStability)
2. Em outro navegador, entre com a conta corporativa. Confira se o primeiro acesso foi confirmado na tela **Usuários**. Faça o mesmo com uma conta de consulta e verifique o recorte permitido pela unidade e pelos perfis da Hammer One.
3. Após homologar, altere para `oidc` e reinicie a API. O servidor exige ao menos um administrador ativo com primeiro login corporativo confirmado. Nesse modo, sessões abertas por senha local perdem acesso e a tela exibe somente o login corporativo.

A administração concede os perfis e escopos da Hammer One. A troca do vínculo encerra as sessões da conta. O botão **Sair do piloto** encerra a sessão na aplicação. A sessão do provedor segue a política de saída configurada no próprio provedor. Para ensaio local, `HAMMER_PILOT_OIDC_ALLOW_LOOPBACK_HTTP=1` permite HTTP quando o app e o provedor estão em endereços de loopback.

### Módulos do piloto com regras provisórias

As migrações `006` a `012` acrescentam auditoria somente inserção, arquivamento, aprovação de horas, faturamento por medição, financeiro com parcelas e conciliação, compras, contratos por modelo, CRM e cadastro funcional CLT/PJ. As regras de negócio desses módulos são **provisórias** e estão descritas no início de cada arquivo em `src/domain` (`billing.ts`, `finance-titles.ts`, `purchasing.ts`, `contracts.ts`, `people.ts`). O andamento está no [plano de desenvolvimento](docs/Plano_de_Desenvolvimento.md#andamento-8-dez-2026).

- A migração `009` converte os lançamentos genéricos do Financeiro em títulos de parcela única e retira os originais do cadastro genérico.
- A migração `006` impede `UPDATE` e `DELETE` em `audit_events` por gatilho. Se a API usa conta técnica, conceda a ela `SELECT`, `INSERT` e `UPDATE` nas tabelas novas e `USAGE` nas sequências.
- Os anexos ficam em disco, em `HAMMER_STORAGE_DIR` (padrão `server/storage`). Inclua essa pasta na rotina de backup, junto do banco (`deploy/backup/`).

| Variável no servidor | Uso |
| --- | --- |
| `HAMMER_PILOT_HOST` | Endereço de escuta da API. Padrão `127.0.0.1`; use `0.0.0.0` só em contêiner |
| `HAMMER_PILOT_TRUST_PROXY` | `1` atrás de proxy reverso, para o limite de tentativas usar o IP real de cada cliente |
| `HAMMER_PILOT_LOGIN_LIMIT` | Tentativas de login por cliente a cada 10 minutos. Padrão `30` |
| `HAMMER_LOG_FORMAT` | `json` para logs estruturados (padrão em produção) |
| `HAMMER_STORAGE_DIR` | Pasta dos anexos |
| `HAMMER_SMTP_URL`, `HAMMER_SMTP_FROM` | Envio da fila de e-mails. Sem SMTP, os e-mails ficam na tabela `outbox` |

Para publicar em contêiner, veja `deploy/docker-compose.yml` (API + Caddy com HTTPS). A verificação de saúde fica em `GET /api/pilot/health`.

## API do piloto

- `POST /api/pilot/auth/login` recebe `{ email, password }` e abre uma sessão por cookie. `POST /api/pilot/auth/logout` revoga a sessão.
- `GET /api/pilot/auth/options` informa as opções de entrada. `GET /api/pilot/auth/corporate/start` encaminha ao provedor e `GET /api/pilot/auth/corporate/callback` conclui o fluxo. O servidor usa uma tentativa de cinco minutos, vinculada ao navegador e de uso único, para validar o retorno.
- `GET /api/pilot/workspace` devolve a conta autenticada, as opções de entrada e o recorte permitido do workspace, incluindo operações, solicitações, projetos, organização e auditoria.
- `POST /api/pilot/directory/:collection` cadastra usuários, perfis ou unidades (`users`, `profiles`, `units`). `PUT /api/pilot/directory/:collection/:id` edita o registro e `PATCH /api/pilot/directory/:collection/:id/active` recebe `{ active }`.
- `POST /api/pilot/projects` e `PUT /api/pilot/projects/:projectId` criam e editam projetos.
- `POST /api/pilot/projects/:projectId/tasks`, `PUT /api/pilot/projects/:projectId/tasks/:taskId` e `PATCH /api/pilot/projects/:projectId/tasks/:taskId/status` operam as tarefas. Os formulários e a API compartilham as validações de entrada.
- `POST /api/pilot/projects/:projectId/hours` e `PUT /api/pilot/projects/:projectId/hours/:hoursId` registram e corrigem horas. O formulário envia título, tipo, data, duração e observações. A API verifica as permissões do projeto e do apontamento.
- `POST /api/pilot/records` e `PUT /api/pilot/records/:id` cadastram e editam registros operacionais. `POST /api/pilot/requests` abre uma solicitação e `PATCH /api/pilot/requests/:id/decision` registra a decisão de outra conta autorizada.
- `POST /api/pilot/imports` valida e confirma um lote. `PUT /api/pilot/settings` atualiza as configurações e `PUT /api/pilot/notifications/read` registra leituras da conta autenticada.

- `POST /api/pilot/auth/password` recebe `{ currentPassword, newPassword }` e troca a senha local da própria conta. A senha atual é conferida com o limite de tentativas do login, as outras sessões da conta são encerradas e a troca entra na auditoria. Na interface, use o botão **Minha conta** no rodapé do menu.

Contas com senha local aceitam qualquer e-mail válido. Quem esquecer a senha pede à administração, que define uma nova em **Usuários**.

O servidor identifica o autor pelo cookie e grava mudanças em transações no PostgreSQL. O piloto usa senhas protegidas com Argon2id e sessões revogáveis de oito horas. Alterações de conta, perfil, estrutura, projeto e tarefa entram na auditoria. Alterar a senha, o e-mail, a unidade ou os perfis atribuídos encerra as sessões da conta. Reativar uma conta exige um novo login.

O perfil **Administração do piloto** é protegido e precisa permanecer atribuído a pelo menos uma conta ativa. Perfis personalizados podem conceder acesso à visão geral, ao calendário, a projetos e tarefas, a registros operacionais e aos serviços corporativos disponíveis no piloto. Nos recursos com escopo, a regra pode considerar a unidade e suas subordinadas, outros atributos da hierarquia ou o responsável. As regras podem ter data de validade. Cada tarefa também requer acesso ao seu projeto. Alterações em projetos, tarefas e registros operacionais precisam respeitar tanto o escopo atual quanto o resultante. Fora da administração, novas atribuições de responsável se limitam a contas ativas da própria unidade ou de suas subordinadas. A prévia avalia regras com atributos simulados.

O backend está em `server/`, com NestJS, o driver `pg` e migração SQL versionada. Consulte os guias oficiais para preparar o ambiente. [NestJS](https://docs.nestjs.com/first-steps) · [PostgreSQL](https://www.postgresql.org/download/)

## O que está disponível na demonstração local

| Área | Funcionalidades da V0.1 |
| --- | --- |
| Workspace | Menu recolhível com atalhos diretos por área, configurações com subtópicos, navegação móvel, busca por operações e registros permitidos (Ctrl/Cmd + K), tema claro e escuro e notificações locais |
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

Para testar o fluxo com o servidor, configure também `HAMMER_PILOT_TEST_DATABASE_URL` em `.env.pilot` apontando para um banco descartável. A suíte aplica as migrações, prepara os exemplos e grava registros de teste. Execute `npm run test:pilot` com um navegador Playwright instalado ou `HAMMER_BROWSER_CHANNEL=msedge`. Ela verifica escopos entre unidades, horas, registros operacionais, solicitações, importações, configurações, revogação de sessão e login com um provedor local que emite tokens assinados.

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

- O modo local usa dados de exemplo e sessão demo. O piloto grava no PostgreSQL e começa com duas contas de homologação. Contas adicionais podem ser cadastradas pela administração. A operação corporativa ainda depende da validação de regras, fontes e identidade de produção.
- O Hammer One foi planejado para coexistir com os sistemas atuais. Identificar fontes, formatos e proprietários dos dados antes de adaptar a prévia demonstrativa a uma importação real com trilha de origem e reprocessamento.
- Definir tipos de solicitação, responsáveis e alçadas; escolher indicadores e metas corporativas; validar quais dados podem ser exportados.
- Homologar os campos, as etapas de aprovação e os valores de cada área. O piloto persiste lançamentos gerenciais para homologação. A operação oficial de medições e faturamento depende do levantamento.
- Levantar a operação da Hammer e os processos de contabilidade e Departamento Pessoal. Validar alçadas, segregação de funções, escopos organizacionais, cadastros e fontes de indicadores antes da homologação.
- Validar com a equipe a hierarquia organizacional, os perfis de cada área e os limites de atribuição. Registrar o cliente no provedor corporativo da Hammer, homologar os vínculos e definir o processo de desligamento e sincronização de contas.
- Desenvolver RH e DP como um módulo integrado. O motor próprio de folha ficará para uma fase posterior, com rubricas, parâmetros versionados, vigência, simulação e homologação. A V0.1 contém a tela de planejamento e dados demonstrativos, sem cálculos legais ou transmissões oficiais.
- Evoluir as áreas operacionais após o levantamento, começando por um fluxo real homologado e pelos cadastros transversais que ele utiliza.
