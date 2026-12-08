import { describe, expect, it } from 'vitest'
import { currentGroup, financeGroupId, rhDpGroupId, visibleGroups } from './sectors'
import type { NavItem } from './navigation'
import type { WorkspaceState } from '../domain/model'

describe('navegação de setores com submenus', () => {
  it('expõe os 6 submenus de RH e DP e resolve cada rota corretamente', () => {
    const links: NavItem[] = [{ id: 'rh-dp', path: '/setores/rh-dp', name: 'RH e DP', icon: 'people' }]
    const state = {
      settings: { workspaceName: 'Hammer One', timeZone: 'America/Sao_Paulo', enabledAreas: ['rh-dp'] },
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
      settings: { workspaceName: 'Hammer One', timeZone: 'America/Sao_Paulo', enabledAreas: ['financeiro'] },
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
