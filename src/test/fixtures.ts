import { areas, resources } from '../domain/catalog'
import type { WorkspaceState, WorkRecord } from '../domain/model'
import { projectTaskResource } from '../domain/projects'

/** Estado de workspace usado apenas pelos testes de domínio. Não é carregado pelo aplicativo. */
const defaults = { projectId: '', ownerId: 'lucas', date: '2026-12-09', reference: '', number: '', status: 'tracking', updatedAt: '2026-12-04T12:00:00Z' } as const

const records: WorkRecord[] = [
  { ...defaults, id: 'record-finance', book: 'financeiro', title: 'Licença demonstrativa de ferramentas', kind: 'Conta a pagar', ownerId: 'marina', number: '180.00', detail: 'Lançamento fictício para acompanhar uma despesa de exemplo.' },
  { ...defaults, id: 'record-receivable', book: 'financeiro', title: 'Parcela de serviço demonstrativo', kind: 'Conta a receber', ownerId: 'marina', date: '2026-12-18', number: '1200.00', detail: 'Recebimento previsto de um contrato fictício.' },
  { ...defaults, id: 'record-crm', book: 'comercial', title: 'Proposta para Empresa Exemplo', kind: 'Oportunidade', number: '4500.00', detail: 'Oportunidade fictícia para experimentar a carteira comercial.' },
  { ...defaults, id: 'record-agreement', book: 'contratos', title: 'Termo de prestação demonstrativo', kind: 'Prestação de serviço', reference: 'CTR-DEMO-01', number: '4500.00', detail: 'Cadastro de exemplo para acompanhamento de vigência.' },
  { ...defaults, id: 'record-purchase', book: 'compras', title: 'Cotação de material de escritório', kind: 'Cotação', number: '240.00', detail: 'Registro fictício para acompanhar uma cotação.' },
  { ...defaults, id: 'record-people', book: 'rh-dp', title: 'Planejamento de férias da conta demo', kind: 'Férias', ownerId: 'nina', detail: 'Exemplo de acompanhamento interno sem cálculo de folha.' },
  { ...defaults, id: 'record-doc', book: 'documentos', title: 'Guia da demonstração', kind: 'Guia', reference: '1.0', detail: 'Bem-vindo ao Hammer One.\n\nUse as contas de demonstração para explorar projetos, solicitações e cadastros fictícios.' },
  { ...defaults, id: 'record-news', book: 'conhecimento', title: 'Módulo de Projetos disponível', kind: 'Comunicado', detail: 'Consulte suas tarefas no Portal do colaborador ou em Tarefas e calendário.' },
  { ...defaults, id: 'record-hours', book: 'projetos.horas', projectId: 'project-01', title: 'Revisão dos materiais do projeto', kind: 'Revisão', ownerId: 'nina', number: '2.50', detail: 'Apontamento de horas de exemplo.' },
  { ...defaults, id: 'record-measure', book: 'projetos.medicoes', projectId: 'project-01', title: 'Revisão da lista de entregas', kind: 'Entrega', reference: 'itens', number: '3', detail: 'Medição demonstrativa da entrega.' },
  { ...defaults, id: 'record-cost', book: 'projetos.custos', projectId: 'project-01', title: 'Material de referência do projeto', kind: 'Material', number: '120.00', detail: 'Custo fictício associado ao projeto.' },
  { ...defaults, id: 'record-billing', book: 'projetos.faturamento', projectId: 'project-01', title: 'Previsão de faturamento do projeto', kind: 'Previsão', number: '1200.00', detail: 'Previsão fictícia para conferência do fluxo de tela.' },
  { ...defaults, id: 'record-goal', book: 'relatorios.metas', title: 'Concluir 75% das tarefas do projeto', kind: 'Conclusão de tarefas', number: '75', detail: 'Meta fictícia para testar o indicador de conclusão.' },
]

const viewerTools = ['tarefas', 'portal', 'documentos', 'conhecimento'] as const

export const seed: WorkspaceState = {
  version: 4,
  workRecords: records,
  org: [
    { id: 'hammer', name: 'Hammer Consult · Demo', code: 'HAM', type: 'company', parentId: '', active: true },
    { id: 'sao-paulo', name: 'São Paulo', code: 'SP', type: 'branch', parentId: 'hammer', active: true },
    { id: 'admin', name: 'Administração', code: 'ADM', type: 'department', parentId: 'sao-paulo', active: true },
    { id: 'operations', name: 'Operações', code: 'OPS', type: 'department', parentId: 'sao-paulo', active: true },
    { id: 'finance', name: 'Financeiro', code: 'FIN', type: 'department', parentId: 'sao-paulo', active: true },
    { id: 'cost-01', name: 'Operações corporativas', code: 'CC-01', type: 'costCenter', parentId: 'operations', active: true },
    { id: 'analyst', name: 'Analista', code: 'ANA', type: 'position', parentId: 'operations', active: true },
    { id: 'team-01', name: 'Equipe Atlas', code: 'ATLAS', type: 'team', parentId: 'operations', active: true },
    { id: 'project-01', name: 'Projeto Horizonte', code: 'HZT', type: 'project', parentId: 'team-01', active: true },
  ],
  users: [
    { id: 'lucas', name: 'Lucas Almeida', email: 'lucas@hammer.example', organizationId: 'admin', profileIds: ['administrator'], active: true },
    { id: 'nina', name: 'Nina Costa', email: 'nina@hammer.example', organizationId: 'operations', profileIds: ['viewer'], active: true },
    { id: 'marina', name: 'Marina Ribeiro', email: 'marina@hammer.example', organizationId: 'finance', profileIds: ['finance'], active: true },
    { id: 'andre', name: 'André Santos', email: 'andre@hammer.example', organizationId: 'team-01', profileIds: ['viewer'], active: true },
    { id: 'beatriz', name: 'Beatriz Lima', email: 'beatriz@hammer.example', organizationId: 'operations', profileIds: ['viewer'], active: false },
  ],
  profiles: [
    {
      id: 'administrator', name: 'Administração demo', description: 'Acesso amplo para explorar e configurar o ambiente de demonstração.', active: true,
      grants: resources.map(resource => ({ resource: resource.id, actions: [...resource.actions], scope: [], expiresOn: '' })),
    },
    {
      id: 'viewer', name: 'Consulta operacional', description: 'Visão geral, projetos, consulta de aprovações e envio de solicitações próprias.', active: true,
      grants: [
        ...['dashboard', 'projetos', projectTaskResource, 'approvals'].map(resource => ({ resource, actions: ['read' as const], scope: [], expiresOn: '' })),
        { resource: 'solicitacoes', actions: ['read', 'create'], scope: [], expiresOn: '' },
        ...viewerTools.map(resource => ({ resource, actions: ['read' as const], scope: [], expiresOn: '' })),
      ],
    },
    {
      id: 'finance', name: 'Analista financeiro', description: 'Consulta o módulo financeiro e exemplifica escopo por departamento.', active: true,
      grants: [
        { resource: 'dashboard', actions: ['read'], scope: [], expiresOn: '' },
        { resource: 'financeiro', actions: ['read'], scope: [], expiresOn: '' },
        { resource: 'financeiro.lancamentos', actions: ['read'], scope: [{ dimension: 'department', mode: 'subject' }], expiresOn: '' },
      ],
    },
  ],
  projectPlans: [{
    projectId: 'project-01', ownerId: 'andre', startsOn: '2026-11-30', dueOn: '2026-12-18',
    description: 'Projeto de exemplo para organizar entregas e revisar a lista de materiais da Equipe Atlas.',
  }],
  projectTasks: [
    { id: 'task-01', projectId: 'project-01', title: 'Preparar lista de entregas', description: 'Registrar as entregas de exemplo.', assigneeId: 'andre', dueOn: '2026-12-02', status: 'done' },
    { id: 'task-02', projectId: 'project-01', title: 'Revisar materiais de referência', description: 'Conferir o material fictício com a equipe.', assigneeId: 'nina', dueOn: '2026-12-09', status: 'inProgress' },
    { id: 'task-03', projectId: 'project-01', title: 'Consolidar as entregas', description: '', assigneeId: 'andre', dueOn: '2026-12-17', status: 'todo' },
  ],
  settings: { workspaceName: 'Hammer One', timeZone: 'America/Sao_Paulo', enabledAreas: areas.map(area => area.id) },
  approvals: [
    { id: 'req-101', title: 'Revisão do material de integração', description: 'Revisar o roteiro fictício de boas-vindas da equipe de Operações.', ownerId: 'nina', team: 'Operações', date: '2026-11-28', status: 'pending' },
    { id: 'req-102', title: 'Atualização do cadastro da equipe', description: 'Conferir a descrição de exemplo da equipe de Administração.', ownerId: 'lucas', team: 'Administração', date: '2026-11-26', status: 'pending' },
    { id: 'req-103', title: 'Conferência de documentos do projeto', description: 'Conferir o checklist fictício de documentos do Projeto Horizonte.', ownerId: 'andre', team: 'Equipe Atlas', date: '2026-11-24', status: 'pending' },
    { id: 'req-104', title: 'Revisão do cronograma demonstrativo', description: 'Validar o calendário de exemplo das reuniões da equipe de Financeiro.', ownerId: 'marina', team: 'Financeiro', date: '2026-11-20', status: 'approved' },
  ],
  activity: [
    { id: 'event-1', title: 'Usuário cadastrado', detail: 'Marina Ribeiro · Financeiro', at: '2026-11-28T14:15:00Z', category: 'users' },
    { id: 'event-2', title: 'Perfil atualizado', detail: 'Consulta operacional', at: '2026-11-27T16:40:00Z', category: 'profiles' },
    { id: 'event-3', title: 'Equipe cadastrada', detail: 'Equipe Atlas · Operações', at: '2026-11-26T13:30:00Z', category: 'organization' },
    { id: 'event-4', title: 'Solicitação aprovada', detail: 'Revisão do cronograma demonstrativo', at: '2026-11-20T12:00:00Z', category: 'approvals' },
  ],
}
