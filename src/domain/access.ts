import type { Action } from './catalog'
import type { WorkspaceState, Dimension, OrgUnit, Profile, User } from './model'

export type Attributes = Partial<Record<Dimension, string>> & { unitPath?: string[] }
export type AccessRequest = {
  resource: string
  action: Action
  target: Attributes
}

export function orgAncestors(id: string, units: OrgUnit[]): OrgUnit[] {
  const chain: OrgUnit[] = []
  const visited = new Set<string>()
  let unit = units.find(item => item.id === id)
  while (unit && !visited.has(unit.id)) {
    chain.push(unit)
    visited.add(unit.id)
    const parentId = unit.parentId
    unit = units.find(item => item.id === parentId)
  }
  return chain
}

export function orgAttributes(id: string, units: OrgUnit[]): Attributes {
  const result: Attributes = {}
  const chain = orgAncestors(id, units)
  if (chain.length) {
    result.unit = id
    result.unitPath = chain.map(unit => unit.id)
  }
  for (const unit of chain) result[unit.type] ??= unit.id
  return result
}

export function subjectAttributes(user: User, units: OrgUnit[]): Attributes {
  return { ...orgAttributes(user.organizationId, units), owner: user.id }
}

export function evaluateAccess(
  profiles: Profile[],
  request: AccessRequest,
  subject: Attributes,
  date: string,
  subjectActive = true,
) {
  if (!subjectActive) return { allowed: false, reason: 'Usuário inativo.', matched: [] }
  if (request.action === 'approve' && subject.owner && request.target.owner === subject.owner) {
    return { allowed: false, reason: 'Autoaprovação bloqueada na simulação.', matched: [] }
  }
  const matchingProfiles = profiles.filter(profile => profile.active && profile.grants.some(grant =>
    grant.resource === request.resource &&
    grant.actions.includes(request.action) &&
    (!grant.expiresOn || grant.expiresOn >= date) &&
    grant.scope.every(condition => {
      const expected = condition.mode === 'subject' ? subject[condition.dimension] : condition.value
      if (!expected) return false
      if (condition.dimension === 'unit' && request.target.unitPath) return request.target.unitPath.includes(expected)
      return request.target[condition.dimension] === expected
    }),
  ))
  if (matchingProfiles.length) {
    return { allowed: true, reason: 'Uma regra ativa corresponde ao recurso, à ação e ao escopo.', matched: matchingProfiles.map(profile => profile.name) }
  }
  return { allowed: false, reason: 'Nenhuma regra ativa corresponde à ação e aos atributos informados.', matched: [] }
}

export function activeDate(timeZone: string, date = new Date()) {
  const parts = new Intl.DateTimeFormat('en', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date)
  const part = (key: string) => parts.find(item => item.type === key)?.value
  return `${part('year')}-${part('month')}-${part('day')}`
}

export function userAccess(state: WorkspaceState, user: User, request: AccessRequest) {
  return evaluateAccess(
    state.profiles.filter(profile => user.profileIds.includes(profile.id)),
    request,
    subjectAttributes(user, state.org),
    activeDate(state.settings.timeZone),
    user.active,
  ).allowed
}
