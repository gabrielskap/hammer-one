import { describe, expect, it } from 'vitest'
import { crmGroupId, currentGroup, financeGroupId, groupOperations, projectsGroupId, rhDpGroupId, settingsGroupId, visibleGroups } from './sectors'
import { seed } from '../test/fixtures'
import { companySettingsPath, visibleLinks } from './navigation'
import type { NavItem } from './navigation'
import type { WorkspaceState } from '../domain/model'

describe('navegação de setores com submenus', () => {
  it('agrupa as cinco operações no setor Projetos e Operações e preserva a rota de horas', () => {
    const path = '/setores/projetos'
    const links: NavItem[] = [{ id: 'projetos', path, name: 'Projetos e Operações', icon: 'briefcase' }]
    const groups = visibleGroups(links, seed, () => true)
    const operations = groupOperations(groups.find(group => group.id === projectsGroupId)!)
    expect(operations.map(operation => operation.sidebarName ?? operation.name)).toEqual([
      'Visão Geral', 'Projetos', 'Tarefas e Entregas', 'Apontamento de Horas', 'Squads e Alocação',
    ])
    expect(currentGroup(groups, path, '?projeto=projeto-teste')?.operation?.name).toBe('Lista de projetos')
    expect(currentGroup(groups, path, '?operacao=horas')?.operation?.projectBook).toBe('projetos.horas')
    expect(groupOperations(visibleGroups(links, seed, () => false)[0]).some(operation => operation.slug === 'horas')).toBe(false)
  })
  it('resolve os cinco submenus do CRM e mantém o funil na rota principal', () => {
    const path = '/setores/comercial'
    const groups = visibleGroups([{ id: 'comercial', path, name: 'Comercial e CRM', icon: 'handshake' }], seed, () => true)
    const crm = groups.find(group => group.id === crmGroupId)!
    expect(groupOperations(crm).map(operation => operation.name)).toEqual([
      'Visão Geral', 'Funil de Vendas', 'Clientes e Contas', 'Propostas Comerciais', 'Atividades e Follow-ups',
    ])
    expect(currentGroup(groups, path, '')?.operation?.name).toBe('Funil de Vendas')
    expect(currentGroup(groups, path, '?operacao=atividades')?.operation?.kind).toBe('atividades')
    expect(visibleGroups([], seed, () => true)).toEqual([])
  })
  it('lista as seis operações de Configurações e aplica as permissões dos setores', () => {
    const [admin, viewer] = seed.users
    const adminLinks = visibleLinks(seed, admin)
    const groups = visibleGroups(adminLinks, seed, () => true)
    const settings = groups.find(group => group.id === settingsGroupId)!
    expect(groupOperations(settings).map(item => item.name)).toEqual([
      'Empresa', 'Integrações', 'LGPD', 'Usuários', 'Perfis e permissões', 'Auditoria',
    ])
    expect(groupOperations(settings)[0].path).toBe(companySettingsPath)
    expect(adminLinks.some(item => item.id === 'financeiro')).toBe(true)
    expect(visibleLinks(seed, viewer).some(item => item.id === 'financeiro')).toBe(false)
  })

  it('expõe os 6 submenus de RH e DP e resolve cada rota corretamente', () => {
    const links: NavItem[] = [{ id: 'rh-dp', path: '/setores/rh-dp', name: 'RH e DP', icon: 'people' }]
    const state = {
      settings: { workspaceName: 'Hammer One', timeZone: 'America/Sao_Paulo' },
      org: [],
      users: [],
      profiles: [],
      projectPlans: [],
      projectTasks: [],
      workRecords: [],
      approvals: [],
      activity: [],
      serviceCatalog: [],
      importHistory: [],
    } as unknown as WorkspaceState

    const groups = visibleGroups(links, state, () => true)
    const rhGroup = groups.find(group => group.id === rhDpGroupId)!
    const rhOps = rhGroup.subdivisions.flatMap(sub => sub.operations.filter(op => op.id === 'rh-dp'))

    expect(rhOps.map(op => op.name)).toEqual([
      'Visão geral',
      'Colaboradores',
      'Admissões',
      'Férias e ausências',
      'Folha e notas fiscais (PJ)',
      'Desligamentos',
    ])

    expect(currentGroup(groups, '/setores/rh-dp', '')?.operation?.name).toBe('Visão geral')
    expect(currentGroup(groups, '/setores/rh-dp', '?operacao=colaboradores')?.operation?.kind).toBe('colaboradores')
    expect(currentGroup(groups, '/setores/rh-dp', '?operacao=admissoes')?.operation?.kind).toBe('admissoes')
    expect(currentGroup(groups, '/setores/rh-dp', '?operacao=ferias')?.operation?.kind).toBe('ferias')
    expect(currentGroup(groups, '/setores/rh-dp', '?operacao=folha-nf')?.operation?.kind).toBe('folha-nf')
    expect(currentGroup(groups, '/setores/rh-dp', '?operacao=desligamentos')?.operation?.kind).toBe('desligamentos')
  })

  it('expõe os 6 submenus do Financeiro e resolve cada rota corretamente', () => {
    const links: NavItem[] = [{ id: 'financeiro', path: '/setores/financeiro', name: 'Financeiro', icon: 'wallet' }]
    const state = {
      settings: { workspaceName: 'Hammer One', timeZone: 'America/Sao_Paulo' },
      org: [],
      users: [],
      profiles: [],
      projectPlans: [],
      projectTasks: [],
      workRecords: [],
      approvals: [],
      activity: [],
      serviceCatalog: [],
      importHistory: [],
    } as unknown as WorkspaceState

    const groups = visibleGroups(links, state, () => true)
    const financeGroup = groups.find(group => group.id === financeGroupId)!
    const financeOps = financeGroup.subdivisions.flatMap(sub => sub.operations.filter(op => op.id === 'financeiro'))

    expect(financeOps.map(op => op.name)).toEqual([
      'Visão geral (Fluxo de caixa)',
      'Todos os lançamentos',
      'Contas a pagar',
      'Contas a receber',
      'Conciliação bancária',
      'Centros de custo e categorias',
    ])

    expect(currentGroup(groups, '/setores/financeiro', '')?.operation?.name).toBe('Visão geral (Fluxo de caixa)')
    expect(currentGroup(groups, '/setores/financeiro', '?operacao=todos-os-lancamentos')?.operation?.kind).toBe('todos-os-lancamentos')
    expect(currentGroup(groups, '/setores/financeiro', '?operacao=contas-a-pagar')?.operation?.kind).toBe('contas-a-pagar')
    expect(currentGroup(groups, '/setores/financeiro', '?operacao=contas-a-receber')?.operation?.kind).toBe('contas-a-receber')
    expect(currentGroup(groups, '/setores/financeiro', '?operacao=conciliacao-bancaria')?.operation?.kind).toBe('conciliacao-bancaria')
    expect(currentGroup(groups, '/setores/financeiro', '?operacao=centros-custo-categorias')?.operation?.kind).toBe('centros-custo-categorias')
  })
})
