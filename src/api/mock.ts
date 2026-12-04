import { activeDate, orgAncestors, orgAttributes, userAccess } from '../domain/access'
import type { AccessRequest, Attributes } from '../domain/access'
import { legacyStateSchema, orgInputSchema, parentTypes, profileInputSchema, requestDecisionSchema, requestInputSchema, settingsSchema, stateSchema, userInputSchema } from '../domain/model'
import type { Activity, DemoState, Grant } from '../domain/model'
import { importHistoryStorageKey } from './import-history'
import type { HammerApi } from './contract'
import { financeSeries, projectSample, seed } from './fixtures'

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

function upgradeLegacyDemo(state: Omit<DemoState, 'version'>): DemoState {
  const admin = state.profiles.find(profile => profile.id === 'administrator')
  if (admin) {
    const hasAdminGrant = (resource: string, action: AccessRequest['action']) => admin.grants.some(grant =>
      grant.resource === resource && isGlobal(grant) && grant.actions.includes(action),
    )
    if (hasAdminGrant('settings', 'read') && hasAdminGrant('settings', 'update') && hasAdminGrant('users', 'create')) {
      for (const [resource, action] of newDemoActions) {
        const grants = admin.grants.filter(grant => grant.resource === resource)
        const grant = grants[0]
        if (grants.length === 1 && isGlobal(grant) && grant.actions.length === 1 && grant.actions[0] === 'read') {
          grant.actions.push(action)
        }
      }
    }
  }

  const viewer = state.profiles.find(profile => profile.id === 'viewer')
  const previousViewerResources = ['dashboard', 'projetos', 'approvals']
  const originalViewer = viewer && viewer.name === 'Consulta operacional' &&
    viewer.description === 'Visão geral, projetos e central de aprovações em modo de consulta.' &&
    viewer.grants.length === previousViewerResources.length &&
    previousViewerResources.every(resource => viewer.grants.some(grant =>
      grant.resource === resource && isGlobal(grant) && grant.actions.length === 1 && grant.actions[0] === 'read',
    ))
  if (originalViewer) {
    viewer.grants.push({ resource: 'solicitacoes', actions: ['read', 'create'], scope: [], expiresOn: '' })
    viewer.description = 'Visão geral, projetos, consulta de aprovações e envio de solicitações próprias.'
  }

  return { ...state, version: 2 }
}

export function createMockApi(storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>, latency = 140): HammerApi {
  function load(): DemoState {
    const raw = storage.getItem(storageKey)
    if (raw) {
      try {
        const json: unknown = JSON.parse(raw)
        const parsed = stateSchema.safeParse(json)
        if (parsed.success) return parsed.data
        const legacy = legacyStateSchema.safeParse(json)
        if (legacy.success) return upgradeLegacyDemo(legacy.data)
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

  return {
    async getState() { await delay(latency); return load() },
    async getDashboard() { await delay(latency); return structuredClone({ finance: financeSeries, projects: projectSample }) },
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
            else if (find(state.org, condition.value).type !== condition.dimension) throw new Error('O valor escolhido não corresponde ao atributo.')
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
