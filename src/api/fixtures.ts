import { areas, resources } from '../domain/catalog'
import type { DemoState } from '../domain/model'
import { projectTaskResource } from '../domain/projects'
import { demoRecords } from './record-fixtures'

export const viewerTools = ['tarefas', 'portal', 'documentos', 'conhecimento'] as const

export const demoAccounts = [
  { id: 'lucas', name: 'Lucas Almeida', label: 'Administrador demo', initials: 'LA', detail: 'Explore cadastros, perfis e configurações.' },
  { id: 'nina', name: 'Nina Costa', label: 'Consulta demo', initials: 'NC', detail: 'Consulte o workspace e envie suas próprias solicitações demo.' },
] as const

export const seed: DemoState = {
  version: 4,
  workRecords: demoRecords,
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
    description: 'Piloto fictício para organizar entregas e revisar a lista de materiais da Equipe Atlas.',
  }],
  projectTasks: [
    { id: 'task-01', projectId: 'project-01', title: 'Preparar lista de entregas', description: 'Registrar as entregas de exemplo do piloto.', assigneeId: 'andre', dueOn: '2026-12-02', status: 'done' },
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

export const financeSeries = [
  { month: 'Jan', income: 54, costs: 30 },
  { month: 'Fev', income: 65, costs: 41 },
  { month: 'Mar', income: 62, costs: 34 },
  { month: 'Abr', income: 80, costs: 49 },
  { month: 'Mai', income: 76, costs: 43 },
  { month: 'Jun', income: 90, costs: 55 },
  { month: 'Jul', income: 73, costs: 46 },
  { month: 'Ago', income: 87, costs: 51 },
  { month: 'Set', income: 78, costs: 50 },
  { month: 'Out', income: 95, costs: 58 },
  { month: 'Nov', income: 105, costs: 61 },
  { month: 'Dez', income: 122, costs: 69 },
]
