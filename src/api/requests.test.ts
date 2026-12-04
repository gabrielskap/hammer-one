import { describe, expect, it } from 'vitest'
import { projectBooks, workspaceBooks } from '../domain/books'
import { seed, viewerTools } from './fixtures'
import { createMockApi, storageKey } from './mock'

const requestInput = {
  title: 'Revisão do guia fictício',
  description: 'Conferir o exemplo do novo guia apresentado no ambiente demo.',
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

function legacyWorkspace() {
  const state = structuredClone(seed)
  const admin = state.profiles.find(profile => profile.id === 'administrator')!
  admin.grants = admin.grants.filter(grant => !['projetos.tarefas', 'relatorios.metas', ...projectBooks.filter(book => book !== 'projetos.medicoes')].includes(grant.resource))
  for (const grant of admin.grants) {
    if (['solicitacoes', 'importacoes', 'relatorios', 'projetos', ...workspaceBooks].includes(grant.resource)) grant.actions = ['read']
  }
  const viewer = state.profiles.find(profile => profile.id === 'viewer')!
  viewer.grants = viewer.grants.filter(grant => !['solicitacoes', 'projetos.tarefas', ...viewerTools].includes(grant.resource))
  viewer.description = 'Visão geral, projetos e central de aprovações em modo de consulta.'
  return { ...state, version: 1, projectPlans: undefined, projectTasks: undefined, workRecords: undefined }
}

describe('Solicitações na API de demonstração', () => {
  it('persiste a solicitação do usuário atual e registra a decisão da aprovação', async () => {
    const { api } = workspace()
    const payload = { ...requestInput, ownerId: 'lucas', status: 'approved' }
    await api.createRequest('nina', payload)
    const createdState = await api.getState()
    const request = createdState.approvals[0]
    expect(request).toMatchObject({ ...requestInput, ownerId: 'nina', team: 'Operações', status: 'pending' })
    expect(createdState.activity[0]).toMatchObject({ category: 'requests', detail: requestInput.title })

    await expect(api.reviewApproval('nina', request.id, 'approved')).rejects.toThrow(/perfil atual/)
    await api.reviewApproval('lucas', request.id, 'returned')
    await expect(api.reviewApproval('lucas', request.id, 'approved')).rejects.toThrow(/já foi analisada/)

    const decidedState = await api.getState()
    const decidedRequest = decidedState.approvals.find(item => item.id === request.id)
    expect(decidedRequest).toMatchObject({ status: 'returned', ownerId: 'nina' })
    expect(decidedRequest?.reviewedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    expect(decidedState.activity[0]).toMatchObject({ title: 'Solicitação devolvida', detail: requestInput.title })
  })

  it('valida o formulário e impede envios de contas sem acesso ao módulo', async () => {
    const { api } = workspace()
    await expect(api.createRequest('nina', { title: '  ', description: '' })).rejects.toThrow()
    await expect(api.createRequest('marina', requestInput)).rejects.toThrow(/perfil atual/)
    await expect(api.createRequest('beatriz', requestInput)).rejects.toThrow(/perfil atual/)

    const { settings } = await api.getState()
    await api.saveSettings('lucas', { ...settings, enabledAreas: settings.enabledAreas.filter(id => id !== 'solicitacoes') })
    await expect(api.createRequest('nina', requestInput)).rejects.toThrow(/módulo de solicitações está desativado/)
    expect((await api.getState()).approvals).toEqual(seed.approvals)
  })
})

describe('Migração local do workspace', () => {
  it('atualiza os perfis padrão sem perder cadastros, vínculos, escopos ou módulos desativados', async () => {
    const legacy = legacyWorkspace()
    const admin = legacy.profiles.find(profile => profile.id === 'administrator')!
    const editedReportGrant = admin.grants.find(grant => grant.resource === 'relatorios')!
    editedReportGrant.scope = [{ dimension: 'department', mode: 'subject' }]
    legacy.profiles.push({
      id: 'profile-demo-custom', name: 'Consulta de solicitações personalizada', description: '', active: true,
      grants: [{ resource: 'solicitacoes', actions: ['read'], scope: [], expiresOn: '' }],
    })
    legacy.users.push({
      id: 'user-demo-custom', name: 'Pessoa Fictícia', email: 'pessoa@hammer.example',
      organizationId: 'operations', profileIds: ['profile-demo-custom'], active: true,
    })
    legacy.settings.enabledAreas = legacy.settings.enabledAreas.filter(id => id !== 'importacoes')
    legacy.approvals[0].description = undefined
    const { api, values } = workspace(legacy)

    const migrated = await api.getState()
    const migratedAdmin = migrated.profiles.find(profile => profile.id === 'administrator')!
    const migratedViewer = migrated.profiles.find(profile => profile.id === 'viewer')!
    expect(migratedAdmin.grants.find(grant => grant.resource === 'solicitacoes')?.actions).toEqual(['read', 'create'])
    expect(migratedAdmin.grants.find(grant => grant.resource === 'importacoes')?.actions).toEqual(['read', 'create'])
    expect(migratedAdmin.grants.find(grant => grant.resource === 'relatorios')).toEqual(editedReportGrant)
    expect(migratedViewer.grants.find(grant => grant.resource === 'solicitacoes')?.actions).toEqual(['read', 'create'])
    expect(migrated.profiles.find(profile => profile.id === 'profile-demo-custom')).toEqual(legacy.profiles.at(-1))
    expect(migrated.users).toEqual(legacy.users)
    expect(migrated.settings).toEqual(legacy.settings)
    expect(migrated.approvals[0].description).toBeUndefined()

    await api.createRequest('nina', requestInput)
    expect(JSON.parse(values.get(storageKey)!)).toMatchObject({ version: 4 })
  })

  it('mantém privilégios antigos quando os perfis de demonstração foram reconfigurados', async () => {
    const legacy = legacyWorkspace()
    const admin = legacy.profiles.find(profile => profile.id === 'administrator')!
    admin.grants.find(grant => grant.resource === 'users')!.actions = ['read']
    const viewer = legacy.profiles.find(profile => profile.id === 'viewer')!
    viewer.grants = viewer.grants.filter(grant => grant.resource !== 'approvals')
    const { api } = workspace(legacy)

    const migrated = await api.getState()
    expect(migrated.profiles).toEqual(legacy.profiles)
    await expect(api.createRequest('lucas', requestInput)).rejects.toThrow(/perfil atual/)
    await expect(api.createRequest('nina', requestInput)).rejects.toThrow(/perfil atual/)
  })
})
