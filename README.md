# Hammer One · Frontend V0.1

Base do sistema interno da Hammer Consult em português do Brasil. Esta versão permite validar a experiência do workspace e a administração corporativa com dados fictícios. A interface usa as versões oficiais colorida e branca da marca e a paleta `#04cd6c`, `#083c6b` e `#ffffff`.

## Executar localmente

Requisitos: Node.js 22.12 ou superior e npm.

```bash
npm ci
npm run dev
```

Abra o endereço local informado pelo Vite. Selecione **Administrador demo** para administrar o ambiente ou **Consulta demo** para experimentar a navegação restrita. As contas de demonstração entram sem senha. A tela de entrada oferece **Restaurar dados demo** para recuperar a configuração inicial e apagar as alterações locais, inclusive quando uma conta ou seu perfil estiver desativado.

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
| Importações e integrações | Simulação com exemplos CSV e JSON, mapeamento, prévia, validação, duplicidades e histórico local |
| Relatórios e metas | Consulta e exportação do recorte filtrado de usuários, estrutura organizacional e aprovações. A definição das metas fica em planejamento |
| Projetos e Operações | Piloto com diretório de projetos, vínculo à estrutura organizacional, responsável, datas, quadro de tarefas e progresso calculado pelas atividades concluídas |
| Demais módulos | Telas iniciais de planejamento para financeiro, RH e DP, CRM, licitações, contratos, compras e fornecedores, logística, patrimônio, estoque, TI, jurídico, compliance, fiscal e contábil, além dos demais módulos corporativos e evolutivos |

Para experimentar uma solicitação de ponta a ponta, envie-a como **Consulta demo**, troque para **Administrador demo** no mesmo navegador e analise-a em **Aprovações**. Ao voltar à conta solicitante, o sino oferece um atalho para a decisão.

Em **Importações e Integrações**, os exemplos acompanham o aplicativo. **Registrar simulação** salva o resumo da prévia no histórico. O destino é um cadastro fictício usado somente na simulação.

Em **Projetos e Operações**, o **Administrador demo** pode cadastrar um projeto vinculado a uma unidade, criar tarefas para usuários fictícios e movimentá-las pelas situações do quadro. A conta **Consulta demo** pode explorar o piloto em modo de leitura. Ao voltar à **Visão geral**, os cartões e a lista de progresso mostram os dados disponíveis para a conta.

### Semântica do simulador de acesso

Uma conta pode ter vários perfis. Uma ação requer uma regra ativa correspondente. Uma regra sem atributos tem escopo global. Se houver atributos, todos precisam corresponder no registro simulado. O valor de cada atributo pode ser fixo ou derivado do usuário. Permissões temporárias incluem o dia de expiração no fuso do workspace. Perfis inativos deixam de conceder acesso e mantêm os vínculos. A autoaprovação é bloqueada mesmo com uma regra global.

As rotas e os cadastros gerais da demonstração exigem a permissão global correspondente. A central de aprovações também avalia as ações contra os atributos de cada solicitação. Recursos operacionais detalhados aparecem no catálogo do simulador e serão aplicados aos fluxos reais quando esses módulos forem implementados.

O piloto usa os projetos da estrutura organizacional como cadastro de referência. As ações sobre projetos respeitam o escopo do projeto e do responsável. As ações sobre tarefas avaliam o escopo organizacional do projeto e o responsável pela tarefa. O progresso divide o número de tarefas concluídas pelo total de tarefas que a conta pode consultar.

## Arquitetura

- `src/app` concentra rotas, sessão de demonstração, tema e navegação. O roteamento por hash suporta hospedagem estática sem regras de reescrita.
- `src/features` organiza as páginas por funcionalidade. A interface consulta e altera dados por TanStack Query.
- `src/ui` e `src/styles.css` contêm os componentes, tokens e padrões de layout. Tailwind CSS, Lucide e componentes locais com Radix Dialog seguem a composição do shadcn/ui.
- `src/domain` contém o catálogo de recursos e módulos, contratos Zod, hierarquia e avaliação RBAC/ABAC. Os formulários de cadastro usam React Hook Form e validação Zod. O editor de regras mantém o rascunho local até a validação completa.
- `src/api/contract.ts` define a interface consumida pela aplicação. `src/api/mock.ts` implementa essa interface com persistência no navegador e migra os cadastros da versão anterior. A simulação de importação mantém histórico local próprio, apagado junto com o restante dos dados em **Restaurar dados demo**. Uma implementação HTTP futura pode substituir o adaptador selecionado em `src/api/client.ts`.
- `public` guarda os PNGs oficiais fornecidos, preservados no formato original. A fonte também é servida localmente.

## Verificações

```bash
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

O Playwright valida o build nas larguras de 1440 px e 390 px. No Windows com Microsoft Edge instalado, é possível usar o navegador existente:

```powershell
$env:HAMMER_BROWSER_CHANNEL = 'msedge'
npm.cmd run test:e2e
```

Para revisar o build localmente, execute `npm run preview` depois de `npm run build`. O diretório de saída é `dist/`.

## Limites e backlog

- A V0.1 roda no navegador com dados de exemplo e sessão local. Autenticação, autorização de produção, auditoria protegida, integrações e PostgreSQL serão implementados em etapas futuras.
- O Hammer One foi planejado para coexistir com os sistemas atuais. Identificar fontes, formatos e proprietários dos dados antes de adaptar a prévia demonstrativa a uma importação real com trilha de origem e reprocessamento.
- Definir tipos de solicitação, responsáveis e alçadas; escolher indicadores e metas corporativas; validar quais dados podem ser exportados.
- Levantar a execução real dos projetos, incluindo apontamentos, medições, custos e faturamento.
- Levantar a operação da Hammer e os processos de contabilidade e Departamento Pessoal. Validar alçadas, segregação de funções, escopos organizacionais, cadastros e fontes de indicadores antes da homologação.
- Projetar a API modular futura com NestJS, PostgreSQL e Prisma, além de autenticação, políticas de acesso no servidor, contratos de dados e auditoria persistente.
- Desenvolver RH e DP como um módulo integrado. O motor próprio de folha ficará para uma fase posterior, com rubricas, parâmetros versionados, vigência, simulação e homologação. A V0.1 contém a tela de planejamento e dados demonstrativos, sem cálculos legais ou transmissões oficiais.
- Evoluir as áreas operacionais após o levantamento, começando por um fluxo real homologado e pelos cadastros transversais que ele utiliza.
