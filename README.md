# Hammer One · V0.1

Sistema interno da Hammer Consult em português do Brasil. A interface React conversa com uma API NestJS sobre PostgreSQL para operar projetos, registros de trabalho, solicitações, importações e administração do workspace. A interface usa as versões oficiais colorida e branca da marca e a paleta `#04cd6c`, `#083c6b` e `#ffffff`.

Consulte a [documentação funcional e técnica do Hammer One](docs/Documentacao_Hammer_One.md) para conhecer o escopo, os requisitos confirmados e o estado de cada módulo. O [plano de desenvolvimento](docs/Plano_de_Desenvolvimento.md) organiza o que falta em fases, com entregas, portões de homologação e decisões pendentes.

## Executar localmente

Requisitos: Node.js 22.12 ou superior, npm e um PostgreSQL acessível (instalado na máquina, em contêiner ou o banco de homologação).

1. Crie um banco vazio para desenvolvimento, por exemplo `hammer_one_dev`. Nunca aponte o ambiente local para `hammer_one_producao`.
2. Copie `.env.example` para `.env.local` e preencha `HAMMER_DATABASE_URL` e `HAMMER_ADMIN_PASSWORD` (12 a 128 caracteres). O arquivo fica fora do Git.
3. Rode:

```bash
npm ci
npm run dev
```

O `npm run dev` compila a API, aplica as migrações, cria o primeiro administrador (se ainda não existir) e sobe a API e a interface juntas. Entre com `HAMMER_ADMIN_EMAIL` (padrão `admin@hammer.local`) e a senha inicial; troque-a em **Minha conta**. Para subir só uma das partes, use `npm run dev:api` ou `npm run dev:web`. Sem a API, a interface mostra **Hammer One indisponível** com a orientação acima.

| Variável em `.env.local` | Valor |
| --- | --- |
| `HAMMER_DATABASE_URL` | URL do PostgreSQL de desenvolvimento ou homologação |
| `HAMMER_ADMIN_NAME`, `HAMMER_ADMIN_EMAIL` | Opcionais. Nome e e-mail do primeiro administrador |
| `HAMMER_ADMIN_PASSWORD` | Senha inicial do primeiro administrador. `HAMMER_ADMIN_PASSWORD` continua aceita |
| `VITE_HAMMER_ENV_LABEL` | Opcional. Rótulo do ambiente no login, como `Homologação`. Deixe vazio em produção |
| `HAMMER_PORT` | Opcional. Porta da API em `127.0.0.1`, com padrão `4300` |
| `HAMMER_PROXY_URL` | Opcional. URL da API para o Vite quando a porta for alterada |
| `HAMMER_COOKIE_SECURE` | Use `1` com HTTPS |

O preparo inicial (`npm run api:seed`) é idempotente: cria a empresa, a unidade administrativa e o administrador, e preserva o que já existe. Não carrega contas, projetos nem tarefas de exemplo. Ao atualizar uma instalação, aplique as migrações antes de iniciar a API. Se a API usa uma conta técnica dedicada, conceda a ela `SELECT`, `INSERT` e `UPDATE` nas tabelas novas e `USAGE` nas sequências depois de cada migração.

A migração `015-audit-metadata.sql` prepara os detalhes das novas operações de auditoria. Aplique-a antes de iniciar a API atualizada.

A migração `016-retire-workspace-availability.sql` remove o controle global de disponibilidade dos módulos e converte as permissões de unidades usadas por Importações e Relatórios. A hierarquia, o nome e o fuso do workspace são preservados.

Na publicação, sirva a interface (`npm run build`, saída em `dist/`) e encaminhe `/api` para a API na mesma origem.

### Transição da nomenclatura "piloto"

O sistema deixou de usar o nome da fase piloto. Ao atualizar um servidor existente:

- **Banco:** `npm run api:migrate` renomeia o schema `hammer_pilot` para `hammer_one` automaticamente (tabelas, dados, gatilhos e permissões são preservados) e aplica a migração `013`, que troca o nome do perfil protegido para **Administração**. Atualize as rotinas externas (DBeaver, backups agendados) para o schema novo.
- **Variáveis:** use `HAMMER_*` no lugar de `HAMMER_PILOT_*` (por exemplo, `HAMMER_PORT`, `HAMMER_AUTH_MODE`, `HAMMER_OIDC_ISSUER`). Os nomes antigos continuam aceitos durante a transição.
- **Rotas:** a API responde em `/api`. As chamadas a `/api/pilot/*` continuam atendidas como apelido. Se o cliente OpenID Connect foi registrado com `/api/pilot/auth/corporate/callback`, atualize o cadastro no provedor para `/api/auth/corporate/callback` ou defina `HAMMER_OIDC_CALLBACK_PATH=/api/pilot/auth/corporate/callback` até fazer isso.
- **Sessões:** o cookie passou a se chamar `hammer_session`; quem estiver conectado precisa entrar de novo uma vez.
- **Arquivo local:** renomeie `.env.pilot` para `.env.local`.
- **IDs internos** já gravados (como `pilot-admin`) permanecem; não aparecem para os usuários.

### Validar os acessos na homologação

1. Entre como administrador. Em **Importações e Integrações**, importe duas unidades subordinadas à empresa para o teste. Cadastre um projeto em cada uma.
2. Em **Usuários**, crie duas contas com senhas diferentes. Vincule cada conta a uma unidade e atribua o perfil **Consulta da unidade**.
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
| `HAMMER_COOKIE_SECURE` | `1` para acesso HTTPS |
| `HAMMER_PORT` | Porta local da API, como `4301` |

Em um banco recém-migrado e sem usuários ou unidades, compile a API com `npm run api:build` e execute `npm run api:seed:production-admin` uma vez. Forneça `HAMMER_PRODUCTION_ADMIN_NAME`, `HAMMER_PRODUCTION_ADMIN_EMAIL` e `HAMMER_PRODUCTION_ADMIN_PASSWORD` por variáveis privadas do processo e descarte a variável da senha ao concluir. O comando cria a empresa, a unidade administrativa e a conta autorizada. Para login corporativo, siga a configuração da próxima seção.

Inicie com `npm run api:start:production`. Compile o frontend com `npm run build` e encaminhe `/api` pela mesma origem HTTPS da interface. Preserve arquivos de configuração diferentes para homologação e produção.

### Configurar o login corporativo

Registre um cliente web confidencial no provedor OpenID Connect da Hammer. Cadastre a URL de retorno exata `<origem-do-app>/api/auth/corporate/callback`. O cliente usa o fluxo de código com PKCE S256, resposta por query e token de identidade assinado. Sirva o frontend e a API no mesmo domínio.

| Variável no servidor | Valor |
| --- | --- |
| `HAMMER_AUTH_MODE` | `password` para o modo padrão com contas de teste, `hybrid` para habilitar o login corporativo durante a transição ou `oidc` para aceitar somente o login corporativo |
| `HAMMER_PUBLIC_ORIGIN` | Origem HTTPS do app, sem caminho, consulta ou fragmento |
| `HAMMER_OIDC_ISSUER` | Identificador exato do emissor, igual ao campo `issuer` do documento de descoberta |
| `HAMMER_OIDC_CLIENT_ID` | Identificador do cliente web |
| `HAMMER_OIDC_CLIENT_SECRET` | Segredo do cliente guardado no servidor |
| `HAMMER_OIDC_CLIENT_AUTH` | Opcional. `client_secret_basic` por padrão ou `client_secret_post` conforme o registro no provedor |
| `HAMMER_COOKIE_SECURE` | `1` para o app HTTPS |

1. Aplique a migração e inicie em `hybrid`. Entre com a conta administrativa de teste. Em **Usuários**, crie uma conta corporativa separada, atribua o perfil **Administração** e informe o `sub` dessa pessoa para este cliente. Obtenha o identificador pelo processo autorizado do provedor. O vínculo usa emissor e `sub`. O e-mail fica no cadastro. [Especificação OpenID Connect Core](https://openid.net/specs/openid-connect-core-1_0-errata2.html#ClaimStability)
2. Em outro navegador, entre com a conta corporativa. Confira se o primeiro acesso foi confirmado na tela **Usuários**. Faça o mesmo com uma conta de consulta e verifique o recorte permitido pela unidade e pelos perfis da Hammer One.
3. Após homologar, altere para `oidc` e reinicie a API. O servidor exige ao menos um administrador ativo com primeiro login corporativo confirmado. Nesse modo, sessões abertas por senha local perdem acesso e a tela exibe somente o login corporativo.

A administração concede os perfis e escopos da Hammer One. A troca do vínculo encerra as sessões da conta. O botão **Sair** encerra a sessão na aplicação. A sessão do provedor segue a política de saída configurada no próprio provedor. Para ensaio local, `HAMMER_OIDC_ALLOW_LOOPBACK_HTTP=1` permite HTTP quando o app e o provedor estão em endereços de loopback.

### Módulos com regras provisórias

As migrações `006` a `012` acrescentam auditoria somente inserção, arquivamento, aprovação de horas, faturamento por medição, financeiro com parcelas e conciliação, compras, contratos por modelo, CRM e cadastro funcional CLT/PJ. As regras de negócio desses módulos são **provisórias** e estão descritas no início de cada arquivo em `src/domain` (`billing.ts`, `finance-titles.ts`, `purchasing.ts`, `contracts.ts`, `people.ts`). O andamento está no [plano de desenvolvimento](docs/Plano_de_Desenvolvimento.md#andamento-8-dez-2026).

- A migração `009` converte os lançamentos genéricos do Financeiro em títulos de parcela única e retira os originais do cadastro genérico.
- A migração `006` impede `UPDATE` e `DELETE` em `audit_events` por gatilho. Se a API usa conta técnica, conceda a ela `SELECT`, `INSERT` e `UPDATE` nas tabelas novas e `USAGE` nas sequências.
- Os anexos ficam em disco, em `HAMMER_STORAGE_DIR` (padrão `server/storage`). Inclua essa pasta na rotina de backup, junto do banco (`deploy/backup/`).

| Variável no servidor | Uso |
| --- | --- |
| `HAMMER_HOST` | Endereço de escuta da API. Padrão `127.0.0.1`; use `0.0.0.0` só em contêiner |
| `HAMMER_TRUST_PROXY` | `1` atrás de proxy reverso, para o limite de tentativas usar o IP real de cada cliente |
| `HAMMER_LOGIN_LIMIT` | Tentativas de login por cliente a cada 10 minutos. Padrão `30` |
| `HAMMER_LOG_FORMAT` | `json` para logs estruturados (padrão em produção) |
| `HAMMER_STORAGE_DIR` | Pasta dos anexos |
| `HAMMER_SMTP_URL`, `HAMMER_SMTP_FROM` | Envio da fila de e-mails. Sem SMTP, os e-mails ficam na tabela `outbox` |

Para publicar em contêiner, veja `deploy/docker-compose.yml` (API + Caddy com HTTPS). A verificação de saúde fica em `GET /api/health`.

## API

- `POST /api/auth/login` recebe `{ email, password }` e abre uma sessão por cookie. `POST /api/auth/logout` revoga a sessão.
- `GET /api/auth/options` informa as opções de entrada. `GET /api/auth/corporate/start` encaminha ao provedor e `GET /api/auth/corporate/callback` conclui o fluxo. O servidor usa uma tentativa de cinco minutos, vinculada ao navegador e de uso único, para validar o retorno.
- `GET /api/workspace` devolve a conta autenticada, as opções de entrada e o recorte permitido do workspace, incluindo operações, solicitações, projetos, organização e auditoria.
- `POST /api/directory/:collection` cadastra usuários ou perfis (`users`, `profiles`). `PUT /api/directory/:collection/:id` edita o registro e `PATCH /api/directory/:collection/:id/active` recebe `{ active }`.
- `POST /api/projects` e `PUT /api/projects/:projectId` criam e editam projetos.
- `POST /api/projects/:projectId/tasks`, `PUT /api/projects/:projectId/tasks/:taskId` e `PATCH /api/projects/:projectId/tasks/:taskId/status` operam as tarefas. Os formulários e a API compartilham as validações de entrada.
- `POST /api/projects/:projectId/hours` e `PUT /api/projects/:projectId/hours/:hoursId` registram e corrigem horas. O formulário envia título, tipo, data, duração e observações. A API verifica as permissões do projeto e do apontamento.
- `POST /api/records` e `PUT /api/records/:id` cadastram e editam registros operacionais. `POST /api/requests` abre uma solicitação e `PATCH /api/requests/:id/decision` registra a decisão de outra conta autorizada.
- `POST /api/imports` valida e confirma um lote. `PUT /api/notifications/read` registra leituras da conta autenticada.

- `POST /api/auth/password` recebe `{ currentPassword, newPassword }` e troca a senha local da própria conta. A senha atual é conferida com o limite de tentativas do login, as outras sessões da conta são encerradas e a troca entra na auditoria. Na interface, use o botão **Minha conta** no rodapé do menu.

Contas com senha local aceitam qualquer e-mail válido. Quem esquecer a senha pede à administração, que define uma nova em **Usuários**.

O servidor identifica o autor pelo cookie e grava mudanças em transações no PostgreSQL. O sistema usa senhas protegidas com Argon2id e sessões revogáveis de oito horas. Alterações de conta, perfil, estrutura, projeto e tarefa entram na auditoria. Alterar a senha, o e-mail, a unidade ou os perfis atribuídos encerra as sessões da conta. Reativar uma conta exige um novo login.

O perfil **Administração** é protegido e precisa permanecer atribuído a pelo menos uma conta ativa. Perfis personalizados podem conceder acesso à visão geral, ao calendário, a projetos e tarefas, a registros operacionais e aos serviços corporativos disponíveis. Nos recursos com escopo, a regra pode considerar a unidade e suas subordinadas, outros atributos da hierarquia ou o responsável. As regras podem ter data de validade. Cada tarefa também requer acesso ao seu projeto. Alterações em projetos, tarefas e registros operacionais precisam respeitar tanto o escopo atual quanto o resultante. Fora da administração, novas atribuições de responsável se limitam a contas ativas da própria unidade ou de suas subordinadas. A prévia avalia regras com atributos simulados.

O backend está em `server/`, com NestJS, o driver `pg` e migração SQL versionada. Consulte os guias oficiais para preparar o ambiente. [NestJS](https://docs.nestjs.com/first-steps) · [PostgreSQL](https://www.postgresql.org/download/)

### Semântica do simulador de acesso

Uma conta pode ter vários perfis. Uma ação requer uma regra ativa correspondente. Uma regra sem atributos tem escopo global. Se houver atributos, todos precisam corresponder no registro simulado. O valor de cada atributo pode ser fixo ou derivado do usuário. Permissões temporárias incluem o dia de expiração no fuso do workspace. Perfis inativos deixam de conceder acesso e mantêm os vínculos. A autoaprovação é bloqueada mesmo com uma regra global.

As rotas e os cadastros gerais exigem a permissão correspondente. A central de aprovações também avalia as ações contra os atributos de cada solicitação. O servidor repete todas as verificações; a interface apenas esconde o que a conta não pode usar.

O sistema usa os projetos da estrutura organizacional como cadastro de referência. As ações sobre projetos respeitam o escopo do projeto e do responsável. As ações sobre tarefas avaliam o escopo organizacional do projeto e o responsável pela tarefa. O progresso divide o número de tarefas concluídas pelo total de tarefas que a conta pode consultar.

## Arquitetura

- `src/app` concentra rotas, login, tema e navegação. O roteamento por hash suporta hospedagem estática sem regras de reescrita.
- `src/features` organiza as páginas por funcionalidade. A interface consulta e altera dados por TanStack Query.
- `src/ui` e `src/styles.css` contêm os componentes, tokens e padrões de layout. Tailwind CSS, Lucide e componentes locais com Radix Dialog seguem a composição do shadcn/ui.
- `src/domain` contém o catálogo de recursos e módulos, contratos Zod, hierarquia e avaliação RBAC/ABAC. Os formulários de cadastro usam React Hook Form e validação Zod. O editor de regras mantém o rascunho local até a validação completa.
- `src/api` contém o cliente HTTP da API (`http-client.ts`), o contrato usado pelas telas e a classificação de erros. `src/test` guarda dados usados apenas pelos testes de domínio.
- `public` guarda os PNGs oficiais fornecidos, preservados no formato original. A fonte também é servida localmente.

## Verificações

```bash
npm run lint
npm run typecheck
npm test
npm run api:build
npm run build
```

Para testar o fluxo completo, configure `HAMMER_TEST_DATABASE_URL`, `HAMMER_TEST_ADMIN_PASSWORD` e `HAMMER_TEST_VIEWER_PASSWORD` em `.env.local` apontando para um banco **descartável**. Execute `npm run test:integration` com um navegador Playwright instalado (`npx playwright install chromium`) ou `HAMMER_BROWSER_CHANNEL=msedge`. A suíte aplica as migrações, cria dados de exemplo próprios (`server/test/fixtures.mjs`) e verifica escopos entre unidades, horas, registros operacionais, solicitações, importações, configurações, troca de senha, revogação de sessão e login com um provedor local que emite tokens assinados. A CI executa tudo isso a cada push.

## Limites e backlog

- O sistema grava no PostgreSQL e começa apenas com o administrador inicial. As demais contas são cadastradas pela administração. A operação corporativa ainda depende da validação de regras, fontes e identidade de produção.
- O Hammer One foi planejado para coexistir com os sistemas atuais. Identificar fontes, formatos e proprietários dos dados antes de ampliar a importação com trilha de origem e reprocessamento.
- Definir tipos de solicitação, responsáveis e alçadas; escolher indicadores e metas corporativas; validar quais dados podem ser exportados.
- Homologar os campos, as etapas de aprovação e os valores de cada área. O sistema já grava os lançamentos gerenciais. A operação oficial de medições e faturamento depende do levantamento.
- Levantar a operação da Hammer e os processos de contabilidade e Departamento Pessoal. Validar alçadas, segregação de funções, escopos organizacionais, cadastros e fontes de indicadores antes da homologação.
- Validar com a equipe a hierarquia organizacional, os perfis de cada área e os limites de atribuição. Registrar o cliente no provedor corporativo da Hammer, homologar os vínculos e definir o processo de desligamento e sincronização de contas.
- Desenvolver RH e DP como um módulo integrado. O motor próprio de folha ficará para uma fase posterior, com rubricas, parâmetros versionados, vigência, simulação e homologação. A V0.1 não faz cálculos legais nem transmissões oficiais.
- Evoluir as áreas operacionais após o levantamento, começando por um fluxo real homologado e pelos cadastros transversais que ele utiliza.
