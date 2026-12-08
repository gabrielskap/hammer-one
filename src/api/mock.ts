import { activeDate, orgAncestors, orgAttributes, userAccess } from '../domain/access'
import type { AccessRequest, Attributes } from '../domain/access'
import { bookArea, bookDefinition, bookResource, projectBooks, workspaceBooks } from '../domain/books'
import {
  legacyStateSchema, orgInputSchema, parentTypes, profileInputSchema, projectInputSchema, projectStateSchema,
  requestDecisionSchema, requestInputSchema, settingsSchema, stateSchema, taskInputSchema, taskStatusSchema, userInputSchema, workRecordFields,
} from '../domain/model'
import type { Activity, DemoState, Grant } from '../domain/model'
import { projectTarget, projectTaskResource } from '../domain/projects'
import { workRecordTarget } from '../domain/work-records'
import { importHistoryStorageKey } from './import-history'
import type { HammerApi } from './contract'
import { financeSeries, seed, viewerTools } from './fixtures'

export const storageKey = 'hammer-one:workspace:v1'
const delay = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))
const newDemoActions = [
  ['importacoes', 'create'],
  ['relatorios', 'export'],
  ['solicitacoes', 'create'],
] as const

function isGlobal(grant: Grant) {
  return !grant.scope.length && !grant.expiresOn
}

function globalReadOnly(grants: Grant[], resource: string) {
  const matches = grants.filter(grant => grant.resource === resource)
  const grant = matches[0]
  return matches.length === 1 && isGlobal(grant) && grant.actions.length === 1 && grant.actions[0] === 'read' ? grant : undefined
}

function upgradeLegacyDemo(state: ReturnType<typeof legacyStateSchema.parse>): ReturnType<typeof projectStateSchema.parse> {
  const admin = state.profiles.find(profile => profile.id === 'administrator')
  if (admin) {
    const hasAdminGrant = (resource: string, action: AccessRequest['action']) => admin.grants.some(grant =>
      grant.resource === resource && isGlobal(grant) && grant.actions.includes(action),
    )
    if (hasAdminGrant('settings', 'read') && hasAdminGrant('settings', 'update') && hasAdminGrant('users', 'create')) {
      if (state.version === 1) {
        for (const [resource, action] of newDemoActions) {
          globalReadOnly(admin.grants, resource)?.actions.push(action)
        }
      }
      const projectGrant = globalReadOnly(admin.grants, 'projetos')
      if (projectGrant && !admin.grants.some(grant => grant.resource === projectTaskResource)) {
        projectGrant.actions.push('create', 'update')
        admin.grants.push({ resource: projectTaskResource, actions: ['read', 'create', 'update'], scope: [], expiresOn: '' })
      }
    }
  }

  const viewer = state.profiles.find(profile => profile.id === 'viewer')
  const previousViewerResources = ['dashboard', 'projetos', 'approvals']
  const oldViewerDescription = 'Visão geral, projetos e central de aprovações em modo de consulta.'
  const viewerDescription = 'Visão geral, projetos, consulta de aprovações e envio de solicitações próprias.'
  const originalViewer = viewer && viewer.name === 'Consulta operacional' &&
    previousViewerResources.every(resource => globalReadOnly(viewer.grants, resource)) &&
    (state.version === 1
      ? viewer.description === oldViewerDescription && viewer.grants.length === previousViewerResources.length
      : viewer.description === viewerDescription && viewer.grants.length === previousViewerResources.length + 1 &&
        viewer.grants.some(grant => grant.resource === 'solicitacoes' && isGlobal(grant) && grant.actions.length === 2 &&
          grant.actions.includes('read') && grant.actions.includes('create')))
  if (originalViewer) {
    if (state.version === 1) viewer.grants.push({ resource: 'solicitacoes', actions: ['read', 'create'], scope: [], expiresOn: '' })
    viewer.grants.push({ resource: projectTaskResource, actions: ['read'], scope: [], expiresOn: '' })
    viewer.description = viewerDescription
  }

  const demoProject = state.org.find(unit => unit.id === 'project-01')
  const usesExample = demoProject?.type === 'project' && demoProject.active && demoProject.name === 'Projeto Horizonte' &&
    demoProject.code === 'HZT' && demoProject.parentId === 'team-01' && ['nina', 'andre'].every(id => state.users.some(user => user.id === id))
  return {
    ...state, version: 3,
    projectPlans: usesExample ? structuredClone(seed.projectPlans) : [],
    projectTasks: usesExample ? structuredClone(seed.projectTasks) : [],
  }
}

function upgradeProjectDemo(state: ReturnType<typeof projectStateSchema.parse>): DemoState {
  const admin = state.profiles.find(profile => profile.id === 'administrator')
  const unrestricted = (grants: Grant[], resource: string, action: AccessRequest['action']) =>
    grants.some(grant => grant.resource === resource && isGlobal(grant) && grant.actions.includes(action))

  if (admin && unrestricted(admin.grants, 'settings', 'update') && unrestricted(admin.grants, 'users', 'create')) {
    for (const book of workspaceBooks) {
      if (bookResource(book) === book) globalReadOnly(admin.grants, book)?.actions.push('create', 'update')
    }
    for (const resource of [...projectBooks, 'relatorios.metas'] as const) {
      const area = bookArea(resource)
      const management = area === 'projetos' ? 'update' : 'export'
      if (unrestricted(admin.grants, area, 'read') && unrestricted(admin.grants, area, management) &&
        !admin.grants.some(grant => grant.resource === resource)) {
        admin.grants.push({ resource, actions: ['read', 'create', 'update'], scope: [], expiresOn: '' })
      }
    }
  }

  const viewer = state.profiles.find(profile => profile.id === 'viewer')
  const priorViewer = seed.profiles.find(profile => profile.id === 'viewer')!
  const priorGrants = priorViewer.grants.filter(grant => !viewerTools.some(id => id === grant.resource))
  if (viewer && viewer.name === priorViewer.name && viewer.description === priorViewer.description &&
    viewer.grants.length === priorGrants.length && priorGrants.every(expected => viewer.grants.some(grant =>
      grant.resource === expected.resource && isGlobal(grant) && grant.actions.length === expected.actions.length &&
      expected.actions.every(action => grant.actions.includes(action)),
    ))) {
    viewer.grants.push(...viewerTools.map(resource => ({ resource, actions: ['read' as const], scope: [], expiresOn: '' })))
  }
  const sampleProject = state.org.some(unit => unit.id === 'project-01' && unit.type === 'project' && unit.name === 'Projeto Horizonte' && unit.code === 'HZT')
  return { ...state, version: 4, workRecords: structuredClone(seed.workRecords.filter(row => !row.projectId || sampleProject)) }
}

export function createMockApi(storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>, latency = 140): HammerApi {
  function load(): DemoState {
    const raw = storage.getItem(storageKey)
    if (raw) {
      try {
        const json: unknown = JSON.parse(raw)
        const parsed = stateSchema.safeParse(json)
        if (parsed.success) return parsed.data
        const projectState = projectStateSchema.safeParse(json)
        if (projectState.success) return upgradeProjectDemo(projectState.data)
        const legacy = legacyStateSchema.safeParse(json)
        if (legacy.success) return upgradeProjectDemo(upgradeLegacyDemo(legacy.data))
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error
      }
    }
    return structuredClone(seed)
  }

  function find<T extends { id: string }>(items: T[], id: string) {
    const item = items.find(entry => entry.id === id)
    if (!item) throw new Error('Registro não encontrado.')
    return item
  }

  function requireAccess(state: DemoState, actor: string, resource: string, action: AccessRequest['action'], target: Attributes = {}) {
    const user = state.users.find(item => item.id === actor)
    if (!user || !userAccess(state, user, { resource, action, target })) {
      throw new Error('O perfil atual não permite esta operação no ambiente demo.')
    }
  }

  function write(change: (state: DemoState) => void) {
    const commit = () => {
      const state = load()
      change(state)
      storage.setItem(storageKey, JSON.stringify(state))
    }
    return navigatorLock(commit)
  }

  function record(state: DemoState, category: Activity['category'], title: string, detail: string) {
    state.activity.unshift({ id: crypto.randomUUID(), at: new Date().toISOString(), category, title, detail })
    state.activity = state.activity.slice(0, 200)
  }

  function ensureUnique<T extends { id: string }>(items: T[], text: string, getValue: (item: T) => string, id?: string) {
    if (items.some(item => item.id !== id && getValue(item).toLocaleLowerCase('pt-BR') === text.toLocaleLowerCase('pt-BR'))) {
      throw new Error('Já existe um registro com este identificador.')
    }
  }

  function requireProjectAccess(state: DemoState, actor: string) {
    if (!state.settings.enabledAreas.includes('projetos')) throw new Error('O módulo de projetos está desativado.')
    requireAccess(state, actor, 'projetos', 'read')
  }

  function editableProject(state: DemoState, id: string) {
    const project = state.org.find(item => item.id === id && item.type === 'project')
    if (!project) throw new Error('Projeto não encontrado.')
    if (!project.active) throw new Error('Projetos arquivados ficam disponíveis para consulta.')
    return project
  }

  function requireActiveAssignee(state: DemoState, userId: string, previousId?: string) {
    if (userId && userId !== previousId && !state.users.some(user => user.id === userId && user.active)) {
      throw new Error('Selecione um responsável ativo.')
    }
  }

  return {
    async getState() { await delay(latency); return load() },
    async getDashboard() { await delay(latency); return structuredClone({ finance: financeSeries }) },
    async saveUser(actor, input, id) {
      const values = userInputSchema.parse(input)
      await write(state => {
        requireAccess(state, actor, 'users', id ? 'update' : 'create')
        ensureUnique(state.users, values.email, user => user.email, id)
        const current = id ? find(state.users, id) : undefined
        if (values.organizationId) {
          const unit = find(state.org, values.organizationId)
          if (!unit.active && current?.organizationId !== unit.id) throw new Error('Selecione uma unidade ativa.')
        }
        for (const profileId of values.profileIds) {
          const profile = find(state.profiles, profileId)
          if (!profile.active && !current?.profileIds.includes(profileId)) throw new Error('Selecione perfis ativos.')
        }
        if (current) Object.assign(current, { ...values, profileIds: [...new Set(values.profileIds)] })
        else state.users.push({ ...values, profileIds: [...new Set(values.profileIds)], id: crypto.randomUUID(), active: true })
        record(state, 'users', id ? 'Usuário atualizado' : 'Usuário cadastrado', values.name)
      })
    },
    async setUserActive(actor, id, active) {
      await write(state => {
        requireAccess(state, actor, 'users', 'deactivate')
        const user = find(state.users, id)
        if (user.active === active) return
        if (active && !state.profiles.some(profile => profile.active && user.profileIds.includes(profile.id))) {
          throw new Error('Vincule um perfil ativo antes de reativar o usuário.')
        }
        if (active && user.organizationId && !find(state.org, user.organizationId).active) {
          throw new Error('Vincule uma unidade ativa antes de reativar o usuário.')
        }
        user.active = active
        record(state, 'users', active ? 'Usuário reativado' : 'Usuário desativado', user.name)
      })
    },
    async saveProfile(actor, input, id) {
      const values = profileInputSchema.parse(input)
      await write(state => {
        requireAccess(state, actor, 'profiles', id ? 'update' : 'create')
        ensureUnique(state.profiles, values.name, profile => profile.name, id)
        for (const grant of values.grants) {
          for (const condition of grant.scope) {
            if (condition.mode !== 'value') continue
            if (condition.dimension === 'owner') find(state.users, condition.value)
            else if (find(state.org, condition.value).type !== condition.dimension && condition.dimension !== 'unit') throw new Error('O valor escolhido não corresponde ao atributo.')
          }
        }
        if (id) Object.assign(find(state.profiles, id), values)
        else state.profiles.push({ ...values, id: crypto.randomUUID(), active: true })
        record(state, 'profiles', id ? 'Perfil atualizado' : 'Perfil cadastrado', values.name)
      })
    },
    async setProfileActive(actor, id, active) {
      await write(state => {
        requireAccess(state, actor, 'profiles', 'deactivate')
        const profile = find(state.profiles, id)
        if (profile.active === active) return
        profile.active = active
        record(state, 'profiles', active ? 'Perfil reativado' : 'Perfil desativado', profile.name)
      })
    },
    async saveUnit(actor, input, id) {
      const values = orgInputSchema.parse(input)
      await write(state => {
        requireAccess(state, actor, 'organization', id ? 'update' : 'create')
        ensureUnique(state.org, values.code, unit => unit.code, id)
        const current = id ? find(state.org, id) : undefined
        if (current && current.type !== values.type) throw new Error('O tipo de uma unidade existente é fixo.')
        if (values.type === 'company' && values.parentId) throw new Error('Empresas são o início da hierarquia.')
        if (values.type !== 'company') {
          const parent = find(state.org, values.parentId)
          if (!parentTypes[values.type].includes(parent.type)) throw new Error('Tipo de unidade superior incompatível.')
          if (!parent.active && current?.parentId !== parent.id) throw new Error('Selecione uma unidade superior ativa.')
          if (orgAncestors(parent.id, state.org).some(unit => unit.id === id)) throw new Error('A estrutura não pode conter ciclos.')
        }
        if (current) Object.assign(current, values)
        else state.org.push({ ...values, id: crypto.randomUUID(), active: true })
        record(state, 'organization', id ? 'Unidade atualizada' : 'Unidade cadastrada', values.name)
      })
    },
    async setUnitActive(actor, id, active) {
      await write(state => {
        requireAccess(state, actor, 'organization', 'deactivate')
        const unit = find(state.org, id)
        if (unit.active === active) return
        if (!active && state.org.some(item => item.parentId === id && item.active)) throw new Error('Desative as unidades subordinadas ativas primeiro.')
        if (!active && state.users.some(item => item.organizationId === id && item.active)) throw new Error('Mova ou desative os usuários ativos vinculados antes de desativar esta unidade.')
        if (active && unit.parentId && !find(state.org, unit.parentId).active) throw new Error('Reative a unidade superior primeiro.')
        unit.active = active
        record(state, 'organization', active ? 'Unidade reativada' : 'Unidade desativada', unit.name)
      })
    },
    async saveSettings(actor, input) {
      const values = settingsSchema.parse(input)
      await write(state => {
        requireAccess(state, actor, 'settings', 'update')
        state.settings = { ...values, enabledAreas: [...new Set(values.enabledAreas)] }
        record(state, 'settings', 'Configurações atualizadas', values.workspaceName)
      })
    },
    async createRequest(actor, input) {
      const values = requestInputSchema.parse(input)
      await write(state => {
        if (!state.settings.enabledAreas.includes('solicitacoes')) {
          throw new Error('O módulo de solicitações está desativado.')
        }
        requireAccess(state, actor, 'solicitacoes', 'read')
        requireAccess(state, actor, 'solicitacoes', 'create')
        const owner = find(state.users, actor)
        const team = state.org.find(unit => unit.id === owner.organizationId)?.name ?? 'Sem unidade'
        state.approvals.unshift({
          ...values, id: crypto.randomUUID(), ownerId: owner.id, team,
          date: activeDate(state.settings.timeZone), status: 'pending',
        })
        record(state, 'requests', 'Solicitação enviada', values.title)
      })
    },
    async reviewApproval(actor, id, status) {
      const decision = requestDecisionSchema.parse(status)
      await write(state => {
        const request = find(state.approvals, id)
        const owner = find(state.users, request.ownerId)
        requireAccess(state, actor, 'approvals', 'read')
        requireAccess(state, actor, 'approvals', 'approve', { ...orgAttributes(owner.organizationId, state.org), owner: owner.id })
        if (request.status !== 'pending') throw new Error('Esta solicitação já foi analisada.')
        request.status = decision
        request.reviewedAt = new Date().toISOString()
        record(state, 'approvals', decision === 'approved' ? 'Solicitação aprovada' : 'Solicitação devolvida', request.title)
      })
    },
    async saveProject(actor, input, id) {
      const { name, code, parentId, ownerId, startsOn, dueOn, description } = projectInputSchema.parse(input)
      await write(state => {
        requireProjectAccess(state, actor)
        const current = id ? editableProject(state, id) : undefined
        const projectId = current?.id ?? crypto.randomUUID()
        const plan = state.projectPlans.find(item => item.projectId === projectId)
        if (current) requireAccess(state, actor, 'projetos', 'update', projectTarget(state, projectId))
        const parent = state.org.find(unit => unit.id === parentId)
        if (!parent?.active || !parentTypes.project.includes(parent.type)) {
          throw new Error('Selecione uma unidade superior ativa e compatível.')
        }
        const target = { ...orgAttributes(parentId, state.org), project: projectId, owner: ownerId || undefined }
        requireAccess(state, actor, 'projetos', current ? 'update' : 'create', target)
        requireActiveAssignee(state, ownerId, plan?.ownerId)
        ensureUnique(state.org, code, unit => unit.code, projectId)
        if (current) Object.assign(current, { name, code, parentId })
        else state.org.push({ id: projectId, name, code, parentId, type: 'project', active: true })
        const values = { projectId, ownerId, startsOn, dueOn, description }
        if (plan) Object.assign(plan, values)
        else state.projectPlans.push(values)
        record(state, 'projects', current ? 'Projeto atualizado' : 'Projeto cadastrado', name)
      })
    },
    async saveProjectTask(actor, projectId, input, taskId) {
      const values = taskInputSchema.parse(input)
      await write(state => {
        requireProjectAccess(state, actor)
        const project = editableProject(state, projectId)
        const tasks = state.projectTasks.filter(task => task.projectId === projectId)
        const task = taskId ? find(tasks, taskId) : undefined
        if (task) {
          const currentTarget = projectTarget(state, projectId, task.assigneeId)
          requireAccess(state, actor, projectTaskResource, 'read', currentTarget)
          requireAccess(state, actor, projectTaskResource, 'update', currentTarget)
        }
        const target = projectTarget(state, projectId, values.assigneeId)
        requireAccess(state, actor, projectTaskResource, 'read', target)
        requireAccess(state, actor, projectTaskResource, task ? 'update' : 'create', target)
        requireActiveAssignee(state, values.assigneeId, task?.assigneeId)
        if (task) Object.assign(task, values)
        else state.projectTasks.push({ ...values, id: crypto.randomUUID(), projectId })
        record(state, 'tasks', task ? 'Tarefa atualizada' : 'Tarefa cadastrada', `${values.title} · ${project.name}`)
      })
    },
    async moveProjectTask(actor, projectId, taskId, status) {
      const nextStatus = taskStatusSchema.parse(status)
      await write(state => {
        requireProjectAccess(state, actor)
        const project = editableProject(state, projectId)
        const task = find(state.projectTasks.filter(item => item.projectId === projectId), taskId)
        const target = projectTarget(state, projectId, task.assigneeId)
        requireAccess(state, actor, projectTaskResource, 'read', target)
        requireAccess(state, actor, projectTaskResource, 'update', target)
        if (task.status === nextStatus) return
        task.status = nextStatus
        record(state, 'tasks', nextStatus === 'done' ? 'Tarefa concluída' : 'Situação da tarefa atualizada', `${task.title} · ${project.name}`)
      })
    },
    async archiveWorkRecord(actor, row) {
      await write(state => {
        const current = find(state.workRecords, row.id)
        const area = bookArea(current.book)
        if (!state.settings.enabledAreas.includes(area)) throw new Error('O módulo está desativado.')
        requireAccess(state, actor, area, 'read')
        if (current.projectId) editableProject(state, current.projectId)
        const target = workRecordTarget(state, current)
        requireAccess(state, actor, bookResource(current.book), 'read', target)
        requireAccess(state, actor, bookResource(current.book), 'update', target)
        state.workRecords = state.workRecords.filter(item => item.id !== current.id)
        record(state, 'records', 'Registro arquivado', `${bookDefinition(current.book).title} · ${current.title}`)
      })
    },
    async archiveProjectTask(actor, projectId, taskId) {
      await write(state => {
        requireProjectAccess(state, actor)
        const project = editableProject(state, projectId)
        const task = find(state.projectTasks.filter(item => item.projectId === projectId), taskId)
        const target = projectTarget(state, projectId, task.assigneeId)
        requireAccess(state, actor, projectTaskResource, 'read', target)
        requireAccess(state, actor, projectTaskResource, 'update', target)
        state.projectTasks = state.projectTasks.filter(item => item.id !== task.id)
        record(state, 'tasks', 'Tarefa arquivada', `${task.title} · ${project.name}`)
      })
    },
    async saveWorkRecord(actor, input, id, expectedUpdatedAt) {
      const values = workRecordFields.parse(input)
      const area = bookArea(values.book)
      const resource = bookResource(values.book)
      await write(state => {
        if (!state.settings.enabledAreas.includes(area)) throw new Error('O módulo está desativado.')
        requireAccess(state, actor, area, 'read')
        if (area === 'projetos') editableProject(state, values.projectId)
        else if (values.projectId) throw new Error('O vínculo com projetos é reservado aos registros do projeto.')
        const current = id ? find(state.workRecords, id) : undefined
        if (current && (current.book !== values.book || current.projectId !== values.projectId)) throw new Error('O vínculo do registro é fixo.')
        if (current && expectedUpdatedAt && current.updatedAt !== expectedUpdatedAt) {
          throw new Error('Outra pessoa alterou este registro. Feche o formulário e abra-o de novo para revisar a versão atual.')
        }
        if (current) requireAccess(state, actor, resource, 'update', workRecordTarget(state, current))
        const target = workRecordTarget(state, values)
        requireAccess(state, actor, resource, 'read', target)
        requireAccess(state, actor, resource, current ? 'update' : 'create', target)
        requireActiveAssignee(state, values.ownerId, current?.ownerId)
        const updatedAt = new Date().toISOString()
        if (current) Object.assign(current, values, { updatedAt })
        else state.workRecords.unshift({ ...values, id: crypto.randomUUID(), updatedAt })
        record(state, 'records', current ? 'Registro atualizado' : 'Registro cadastrado', `${bookDefinition(values.book).title} · ${values.title}`)
      })
    },
    async resetDemo() {
      await navigatorLock(() => navigatorLock(() => {
        storage.removeItem(importHistoryStorageKey)
        storage.removeItem(storageKey)
      }, importHistoryStorageKey))
    },
  }
}

async function navigatorLock(callback: () => void | Promise<void>, key = storageKey): Promise<void> {
  if (globalThis.navigator?.locks) await navigator.locks.request(key, async () => callback())
  else await callback()
}
