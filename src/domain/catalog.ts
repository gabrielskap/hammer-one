import { books, projectBooks } from './books'

export const areas = [
  { id: 'diretoria', name: 'Diretoria', icon: 'chart', group: 'Gestão', description: 'Indicadores consolidados, metas e planejamento estratégico.', next: ['Definir indicadores, responsáveis e fontes de dados.', 'Validar a periodicidade das análises executivas.'] },
  { id: 'financeiro', name: 'Financeiro', icon: 'wallet', group: 'Operação', description: 'Contas a pagar e receber, orçamento, fluxo de caixa e controladoria.', next: ['Mapear os processos financeiros e a origem dos dados.', 'Validar alçadas de aprovação, conciliação e fechamento.'] },
  { id: 'rh-dp', name: 'RH e DP', icon: 'people', group: 'Operação', description: 'Gestão de pessoas e Departamento Pessoal em um único módulo.', next: ['Levantar admissão, jornada, benefícios, férias e desligamento.', 'Especificar o motor próprio de folha com regras, vigência, versionamento e homologação.'] },
  { id: 'comercial', name: 'Comercial e CRM', icon: 'handshake', group: 'Operação', description: 'Relacionamento com clientes, oportunidades e propostas.', next: ['Validar funis, etapas, precificação e comissões.'] },
  { id: 'licitacoes', name: 'Licitações', icon: 'gavel', group: 'Operação', description: 'Acompanhamento de editais, propostas, certidões e prazos.', next: ['Confirmar a aplicabilidade e os processos de participação.'] },
  { id: 'projetos', name: 'Projetos e Operações', icon: 'briefcase', group: 'Operação', description: 'Cadastre projetos, distribua tarefas e acompanhe as entregas.', next: ['Mapear a execução dos serviços, os custos, as medições e os critérios de faturamento.'] },
  { id: 'compras', name: 'Compras e Fornecedores', icon: 'cart', group: 'Operação', description: 'Solicitações, cotações, pedidos e recebimentos.', next: ['Validar homologação de fornecedores e alçadas de compra.'] },
  { id: 'contratos', name: 'Contratos', icon: 'file', group: 'Operação', description: 'Vigências, aditivos, reajustes, renovações e medições.', next: ['Levantar tipos de contrato, responsáveis e regras de medição.'] },
  { id: 'logistica', name: 'Logística', icon: 'truck', group: 'Operação', description: 'Viagens, veículos, deslocamentos e prestação de contas.', next: ['Identificar quais operações logísticas fazem parte da rotina.'] },
  { id: 'patrimonio', name: 'Patrimônio', icon: 'box', group: 'Operação', description: 'Inventário, responsáveis, movimentações e manutenção.', next: ['Definir o inventário inicial e a origem dos dados de ativos.'] },
  { id: 'estoque', name: 'Estoque', icon: 'layers', group: 'Operação', description: 'Entradas, saídas, reservas e inventário.', next: ['Identificar itens, unidades e regras de movimentação.'] },
  { id: 'ti', name: 'TI', icon: 'monitor', group: 'Operação', description: 'Chamados, níveis de serviço, equipamentos e licenças.', next: ['Levantar as categorias de chamados e prazos de atendimento.'] },
  { id: 'juridico', name: 'Jurídico', icon: 'scale', group: 'Operação', description: 'Processos, pareceres, documentos e prazos.', next: ['Mapear os processos jurídicos acompanhados internamente.'] },
  { id: 'compliance', name: 'Compliance', icon: 'shield', group: 'Operação', description: 'Políticas, riscos, incidentes e controles internos.', next: ['Validar a classificação de riscos e as responsabilidades.'] },
  { id: 'fiscal', name: 'Fiscal e Contábil', icon: 'calculator', group: 'Operação', description: 'Documentos fiscais, plano de contas e controles.', next: ['Definir a relação com a contabilidade e identificar as fontes de dados.'] },
  { id: 'importacoes', name: 'Importações e Integrações', icon: 'upload', group: 'Corporativo', description: 'Mapeie campos, valide os dados e consulte o histórico de importações.', next: ['Identificar origens, formatos e a fonte oficial de cada entidade.'] },
  { id: 'solicitacoes', name: 'Solicitações internas', icon: 'inbox', group: 'Corporativo', description: 'Envie solicitações e acompanhe a decisão da equipe de análise.', next: ['Definir tipos de solicitação e seus responsáveis.'] },
  { id: 'documentos', name: 'Documentos', icon: 'folder', group: 'Corporativo', description: 'Central de documentos e modelos de texto.', next: ['Validar classificação, guarda, vencimentos e assinaturas.'] },
  { id: 'portal', name: 'Portal do colaborador', icon: 'people', group: 'Corporativo', description: 'Acesso do colaborador a serviços, documentos e comunicados.', next: ['Definir os serviços e dados disponíveis no portal.'] },
  { id: 'tarefas', name: 'Tarefas e calendário', icon: 'calendar', group: 'Corporativo', description: 'Agenda de entregas e prazos das tarefas disponíveis para sua conta.', next: ['Mapear eventos internos.'] },
  { id: 'conhecimento', name: 'Conhecimento e comunicados', icon: 'book', group: 'Corporativo', description: 'Repositório de conhecimento e avisos internos.', next: ['Definir grupos, publicação e organização do conteúdo.'] },
  { id: 'automacoes', name: 'Automações e formulários', icon: 'workflow', group: 'Corporativo', description: 'Gatilhos, condições, ações e formulários personalizáveis.', next: ['Identificar fluxos reais antes de especificar parametrizações.'] },
  { id: 'relatorios', name: 'Relatórios e metas', icon: 'chart', group: 'Gestão', description: 'Consulte e exporte relatórios sobre cadastros e aprovações.', next: ['Definir métricas e metas para os processos reais.'] },
  { id: 'marketing', name: 'Marketing', icon: 'megaphone', group: 'Evolução', description: 'Demanda, conteúdo, campanhas e marca.', next: ['Confirmar se o setor entra no escopo e quais rotinas serão registradas.'] },
  { id: 'sucesso', name: 'Sucesso e Atendimento', icon: 'headphones', group: 'Evolução', description: 'Suporte, implantação e acompanhamento de clientes.', next: ['Confirmar se o setor entra no escopo, os níveis de suporte e os indicadores de carteira.'] },
  { id: 'portais', name: 'Portais de clientes e fornecedores', icon: 'layers', group: 'Evolução', description: 'Acompanhamento e troca de informações com públicos externos.', next: ['Levantar os casos de uso e as fronteiras de acesso externo.'] },
  { id: 'assistente', name: 'Assistente corporativo', icon: 'sparkles', group: 'Evolução', description: 'Apoio futuro à consulta de informações corporativas.', next: ['Validar casos de uso, qualidade dos dados e controles de acesso.'] },
] as const

export type AreaId = (typeof areas)[number]['id']
export type Area = (typeof areas)[number]

export const actions = {
  read: 'Visualizar',
  create: 'Criar',
  update: 'Editar',
  deactivate: 'Desativar',
  approve: 'Aprovar',
  execute: 'Executar',
  export: 'Exportar',
} as const

export type Action = keyof typeof actions
export type Resource = { id: string; name: string; group: string; actions: readonly Action[] }
const adminActions = ['read', 'create', 'update', 'deactivate'] as const
export const recordActions = ['read', 'create', 'update'] as const
const areaActions = {
  projetos: ['read', 'create', 'update'],
  importacoes: ['read', 'create', 'execute'],
  solicitacoes: ['read', 'create'],
  relatorios: ['read', 'export'],
  portal: ['read'],
  tarefas: ['read'],
  financeiro: ['read'],
  comercial: recordActions,
  contratos: recordActions,
  compras: recordActions,
  'rh-dp': recordActions,
  documentos: recordActions,
  conhecimento: recordActions,
} as const satisfies Partial<Record<AreaId, readonly Action[]>>

export type AvailableAreaId = keyof typeof areaActions

/** Áreas com funcionalidade implementada. As demais permanecem no catálogo para preservar permissões já gravadas. */
export function isAvailableArea(id: AreaId): id is AvailableAreaId {
  return Object.hasOwn(areaActions, id)
}

export const resources: readonly Resource[] = [
  { id: 'dashboard', name: 'Visão geral', group: 'Fundação', actions: ['read'] },
  { id: 'users', name: 'Usuários', group: 'Administração', actions: adminActions },
  { id: 'profiles', name: 'Perfis e permissões', group: 'Administração', actions: adminActions },
  { id: 'settings', name: 'Configurações', group: 'Administração', actions: ['read', 'update'] },
  { id: 'audit', name: 'Auditoria', group: 'Administração', actions: ['read'] },
  { id: 'approvals', name: 'Aprovações', group: 'Corporativo', actions: ['read', 'approve'] },
  ...areas.map(area => ({ ...area, actions: isAvailableArea(area.id) ? areaActions[area.id] : ['read'] as const })),
  { id: 'financeiro.lancamentos', name: 'Financeiro · Lançamentos', group: 'Operação', actions: ['read', 'create', 'update', 'approve', 'execute', 'export'] },
  { id: 'rh-dp.folha', name: 'RH e DP · Folha', group: 'Operação', actions: ['read', 'approve', 'export'] },
  { id: 'projetos.tarefas', name: 'Projetos · Tarefas', group: 'Operação', actions: ['read', 'create', 'update'] },
  ...projectBooks.map(id => ({ id, name: `Projetos · ${books[id].title}`, group: 'Operação',
    actions: id === 'projetos.medicoes' || id === 'projetos.horas' ? ['read', 'create', 'update', 'approve'] as const : recordActions })),
  { id: 'projetos.custo-hora', name: 'Projetos · Custo-hora das pessoas', group: 'Operação', actions: ['read', 'update'] },
  { id: 'compras.pedidos', name: 'Compras · Solicitações, cotações e pedidos', group: 'Operação', actions: ['read', 'create', 'update', 'approve'] },
  { id: 'contratos.modelos', name: 'Contratos · Modelos', group: 'Operação', actions: ['read', 'update'] },
  { id: 'contratos.documentos', name: 'Contratos · Emissão e assinatura', group: 'Operação', actions: ['read', 'create', 'update', 'approve'] },
  { id: 'comercial.crm', name: 'Comercial · Clientes e oportunidades', group: 'Operação', actions: ['read', 'create', 'update'] },
  { id: 'rh-dp.colaboradores', name: 'RH e DP · Cadastro funcional', group: 'Operação', actions: ['read', 'create', 'update'] },
  { id: 'rh-dp.ferias', name: 'RH e DP · Férias', group: 'Operação', actions: ['read', 'approve'] },
  { id: 'rh-dp.remuneracao', name: 'RH e DP · Remuneração (dado sensível)', group: 'Operação', actions: ['read', 'update'] },
  { id: 'importacoes.unidades', name: 'Importação de unidades', group: 'Operação', actions: ['read', 'create'] },
  { id: 'relatorios.unidades', name: 'Relatório de unidades', group: 'Gestão', actions: ['read'] },
  { id: 'relatorios.metas', name: books['relatorios.metas'].title, group: 'Gestão', actions: recordActions },
]

export const resourceById = new Map(resources.map(resource => [resource.id, resource]))
