import { describe, expect, it } from 'vitest'
import { userAccess } from '../domain/access'
import type { ProjectInput, TaskInput } from '../domain/model'
import { projectProgress, projectTarget } from '../domain/projects'
import { projectBooks, workspaceBooks } from '../domain/books'
import { seed, viewerTools } from './fixtures'
import { createMockApi, storageKey } from './mock'

const project: ProjectInput = {
  name: 'Projeto Farol', code: 'FAROL', parentId: 'team-01', ownerId: 'nina',
  startsOn: '2026-12-03', dueOn: '2026-12-21', description: 'Plano fictício para revisar o calendário de entregas.',
}

const task: TaskInput = {
  title: 'Conferir entregas de exemplo', description: 'Consultar a lista fictícia de entregas.',
  assigneeId: 'nina', dueOn: '2026-12-22', status: 'todo',
}

function workspace(initial?: unknown) {
  const values = new Map<string, string>()
  if (initial) values.set(storageKey, JSON.stringify(initial))
  const api = createMockApi({
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value) },
    removeItem: key => { values.delete(key) },
  }, 0)
  return { api, values }
}

function legacyWorkspaceV2() {
  const state = structuredClone(seed)
  for (const profile of state.profiles) {
    profile.grants = profile.grants.filter(grant => !['projetos.tarefas', 'relatorios.metas', ...projectBooks.filter(book => book !== 'projetos.medicoes')].includes(grant.resource) &&
      (profile.id !== 'viewer' || !viewerTools.some(resource => resource === grant.resource)))
    for (const grant of profile.grants) {
      if (workspaceBooks.some(book => book === grant.resource)) grant.actions = ['read']
    }
    const projectGrant = profile.grants.find(grant => grant.resource === 'projetos')
    if (projectGrant) projectGrant.actions = ['read']
  }
  return { ...state, version: 2, projectPlans: undefined, projectTasks: undefined, workRecords: undefined }
}

describe('API do piloto de projetos', () => {
  it('registra projeto e planejamento juntos e acompanha a execução da tarefa', async () => {
    const { api } = workspace()
    await api.saveProject('lucas', project)

    const created = await api.getState()
    const row = created.org.find(unit => unit.code === project.code)!
    expect(row).toMatchObject({ type: 'project', name: project.name, parentId: project.parentId, active: true })
    expect(created.projectPlans.find(plan => plan.projectId === row.id)).toMatchObject({
      ownerId: project.ownerId, startsOn: project.startsOn, dueOn: project.dueOn, description: project.description,
    })
    expect(created.activity[0].category).toBe('projects')
    expect(projectTarget(created, row.id)).toMatchObject({ project: row.id, team: 'team-01', owner: 'nina' })
    expect(projectTarget(created, row.id, '').owner).toBeUndefined()

    await api.saveProjectTask('lucas', row.id, task)
    const current = (await api.getState()).projectTasks.find(item => item.projectId === row.id)!
    expect(current).toMatchObject(task)
    await api.moveProjectTask('lucas', row.id, current.id, 'inProgress')

    const underway = await api.getState()
    expect(projectProgress(underway.projectTasks.filter(item => item.projectId === row.id))).toEqual({
      total: 1, done: 0, percent: 0, status: 'inProgress',
    })
    await api.saveProjectTask('lucas', row.id, { ...task, status: 'done', title: 'Entregas conferidas' }, current.id)
    const complete = await api.getState()
    expect(complete.projectTasks.find(item => item.id === current.id)).toMatchObject({
      projectId: row.id, title: 'Entregas conferidas', status: 'done',
    })
    expect(projectProgress(complete.projectTasks.filter(item => item.projectId === row.id))).toEqual({
      total: 1, done: 1, percent: 100, status: 'done',
    })
    expect(complete.activity[0].category).toBe('tasks')
  })

  it('rejeita dados inválidos e preserva vínculos na edição de tarefas e projetos', async () => {
    const { api } = workspace()
    await expect(api.saveProject('lucas', { ...project, code: ' hzt ' })).rejects.toThrow()
    await expect(api.saveProject('lucas', { ...project, dueOn: '2026-12-02' })).rejects.toThrow()
    await expect(api.saveProject('lucas', { ...project, parentId: 'analyst' })).rejects.toThrow()
    await expect(api.saveProject('lucas', { ...project, ownerId: 'beatriz' })).rejects.toThrow()
    expect((await api.getState()).org).toEqual(seed.org)

    await api.saveProject('lucas', project)
    const state = await api.getState()
    const row = state.org.find(unit => unit.code === project.code)!
    const original = state.projectTasks.find(item => item.projectId === 'project-01')!
    await expect(api.saveProjectTask('lucas', row.id, { ...task, assigneeId: 'beatriz' })).rejects.toThrow()
    await expect(api.saveProjectTask('lucas', row.id, task, original.id)).rejects.toThrow()
    await expect(api.moveProjectTask('lucas', row.id, original.id, 'done')).rejects.toThrow()
    await expect(api.saveProject('lucas', project, 'team-01')).rejects.toThrow()
    expect((await api.getState()).projectTasks).toEqual(state.projectTasks)

    await api.setUnitActive('lucas', row.id, false)
    await expect(api.saveProject('lucas', { ...project, name: 'Projeto atualizado' }, row.id)).rejects.toThrow()
    await expect(api.saveProjectTask('lucas', row.id, task)).rejects.toThrow()
  })

  it('revalida escopos do cadastro atual e do novo destino ao reatribuir', async () => {
    const { api } = workspace()
    await api.saveProfile('lucas', {
      name: 'Piloto por responsável',
      description: '',
      grants: [
        { resource: 'projetos', actions: ['read'], scope: [], expiresOn: '' },
        { resource: 'projetos', actions: ['create', 'update'], scope: [
          { dimension: 'owner', mode: 'subject' },
          { dimension: 'department', mode: 'value', value: 'operations' },
        ], expiresOn: '' },
        { resource: 'projetos.tarefas', actions: ['read', 'create', 'update'], scope: [
          { dimension: 'owner', mode: 'subject' },
        ], expiresOn: '' },
      ],
    })
    const withProfile = await api.getState()
    const profile = withProfile.profiles.find(item => item.name === 'Piloto por responsável')!
    const nina = withProfile.users.find(user => user.id === 'nina')!
    await api.saveUser('lucas', { ...nina, profileIds: [profile.id] }, nina.id)

    await expect(api.saveProject('nina', { ...project, ownerId: 'andre' })).rejects.toThrow(/perfil atual/)
    await api.saveProject('nina', project)
    const row = (await api.getState()).org.find(unit => unit.code === project.code)!
    await expect(api.saveProject('nina', { ...project, parentId: 'finance' }, row.id)).rejects.toThrow(/perfil atual/)

    await expect(api.saveProjectTask('nina', row.id, { ...task, assigneeId: '' })).rejects.toThrow(/perfil atual/)
    await api.saveProjectTask('nina', row.id, task)
    const current = (await api.getState()).projectTasks.find(item => item.projectId === row.id)!
    await expect(api.saveProjectTask('nina', row.id, { ...task, assigneeId: 'andre' }, current.id)).rejects.toThrow(/perfil atual/)
    await api.saveProjectTask('lucas', row.id, { ...task, assigneeId: 'andre' }, current.id)
    await expect(api.saveProjectTask('nina', row.id, task, current.id)).rejects.toThrow(/perfil atual/)
    await expect(api.moveProjectTask('nina', row.id, current.id, 'done')).rejects.toThrow(/perfil atual/)

    const denied = await api.getState()
    expect(denied.projectTasks.find(item => item.id === current.id)).toMatchObject({ status: 'todo', assigneeId: 'andre' })
    expect(denied.org.find(unit => unit.id === row.id)?.parentId).toBe(project.parentId)
    expect(userAccess(denied, denied.users.find(user => user.id === 'nina')!, {
      resource: 'projetos.tarefas', action: 'read', target: projectTarget(denied, row.id, 'andre'),
    })).toBe(false)
  })

  it('bloqueia operações quando o módulo está desabilitado', async () => {
    const { api } = workspace()
    const state = await api.getState()
    const existing = state.projectTasks.find(item => item.projectId === 'project-01')!
    await api.saveSettings('lucas', { ...state.settings, enabledAreas: state.settings.enabledAreas.filter(id => id !== 'projetos') })
    await expect(api.saveProject('lucas', project)).rejects.toThrow()
    await expect(api.saveProjectTask('lucas', 'project-01', task)).rejects.toThrow()
    await expect(api.moveProjectTask('lucas', 'project-01', existing.id, 'done')).rejects.toThrow()
    const disabled = await api.getState()
    expect(disabled.org).toEqual(state.org)
    expect(disabled.projectTasks).toEqual(state.projectTasks)
  })
})

describe('Migração para dados de projetos', () => {
  it('atualiza os perfis de demonstração e mantém os projetos e cadastros da versão anterior', async () => {
    const previous = legacyWorkspaceV2()
    previous.org.push({ id: 'legacy-project', name: 'Projeto anterior', code: 'PRJ-V2', parentId: 'operations', type: 'project', active: true })
    previous.approvals[0].title = 'Solicitação criada antes do piloto'
    const { api, values } = workspace(previous)
    const migrated = await api.getState()
    expect(migrated.version).toBe(4)
    expect(migrated.org).toEqual(previous.org)
    expect(migrated.users).toEqual(previous.users)
    expect(migrated.approvals).toEqual(previous.approvals)
    const admin = migrated.profiles.find(profile => profile.id === 'administrator')!
    expect(admin.grants.find(grant => grant.resource === 'projetos')?.actions).toEqual(['read', 'create', 'update'])
    expect(admin.grants.find(grant => grant.resource === 'projetos.tarefas')?.actions).toEqual(['read', 'create', 'update'])
    expect(migrated.profiles.find(profile => profile.id === 'viewer')?.grants.find(grant => grant.resource === 'projetos.tarefas')?.actions).toEqual(['read'])
    await api.saveProject('lucas', { ...project, name: 'Projeto anterior', code: 'PRJ-V2', parentId: 'operations' }, 'legacy-project')
    expect(JSON.parse(values.get(storageKey)!)).toMatchObject({ version: 4 })
    expect((await api.getState()).projectPlans.find(plan => plan.projectId === 'legacy-project')?.ownerId).toBe(project.ownerId)
  })

  it('preserva perfis personalizados e decisões de acesso que já eram salvas na V2', async () => {
    const previous = legacyWorkspaceV2()
    const admin = previous.profiles.find(profile => profile.id === 'administrator')!
    const existingProjectGrant = admin.grants.find(grant => grant.resource === 'projetos')!
    existingProjectGrant.scope = [{ dimension: 'department', mode: 'value', value: 'operations' }]
    admin.grants.find(grant => grant.resource === 'solicitacoes')!.actions = ['read']
    const viewer = previous.profiles.find(profile => profile.id === 'viewer')!
    viewer.grants = viewer.grants.filter(grant => grant.resource !== 'projetos')
    previous.profiles.push({
      id: 'custom-project-profile', name: 'Consulta de projetos por setor', description: '', active: true,
      grants: [{ ...existingProjectGrant }],
    })
    const { api } = workspace(previous)
    const migrated = await api.getState()
    const migratedAdmin = migrated.profiles.find(profile => profile.id === 'administrator')!
    expect(migratedAdmin.grants.find(grant => grant.resource === 'projetos')).toEqual(existingProjectGrant)
    expect(migratedAdmin.grants.find(grant => grant.resource === 'solicitacoes')?.actions).toEqual(['read'])
    expect(migratedAdmin.grants.some(grant => grant.resource === 'projetos.tarefas')).toBe(false)
    expect(migrated.profiles.find(profile => profile.id === 'viewer')).toEqual(viewer)
    expect(migrated.profiles.find(profile => profile.id === 'custom-project-profile')).toEqual(previous.profiles.at(-1))
    expect(migrated.settings).toEqual(previous.settings)
  })
})
