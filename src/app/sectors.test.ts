import { describe, expect, it } from 'vitest'
import { currentGroup, rhDpGroupId, visibleGroups } from './sectors'
import type { NavItem } from './navigation'
import type { WorkspaceState } from '../domain/model'

describe('navegação de RH e DP em setores', () => {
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
})
