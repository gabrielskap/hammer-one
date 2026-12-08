import { areas, isAvailableArea, type AreaId } from '../domain/catalog'
import { activeDate, userAccess } from '../domain/access'
import type { WorkspaceState, User } from '../domain/model'
import { scopableResource } from '../domain/authorization'
import type { icons } from '../ui/icons'

export type NavItem = { path: string; name: string; icon: keyof typeof icons; id: string }

export function areaPath(id: string) { return `/setores/${id}` }

const areaLinks: NavItem[] = areas.map(area => ({ path: areaPath(area.id), name: area.name, icon: area.icon, id: area.id }))
export const home: NavItem = { path: '/', name: 'Visão geral', icon: 'home', id: 'dashboard' }
export const approvals: NavItem = { path: '/aprovacoes', name: 'Aprovações', icon: 'approvals', id: 'approvals' }
const adminLinks: NavItem[] = [
  { path: '/usuarios', name: 'Usuários', icon: 'people', id: 'users' },
  { path: '/perfis', name: 'Perfis e permissões', icon: 'shield', id: 'profiles' },
  { path: '/organizacao', name: 'Estrutura organizacional', icon: 'org', id: 'organization' },
  { path: '/auditoria', name: 'Auditoria', icon: 'audit', id: 'audit' },
  { path: '/configuracoes', name: 'Configurações', icon: 'settings', id: 'settings' },
]
export const projectsPath = areaPath('projetos')

export function projectPath(id: string) {
  return `${projectsPath}?${new URLSearchParams({ projeto: id })}`
}

export function visibleLinks(state: WorkspaceState, user: User) {
  // Só aparecem as áreas habilitadas que já têm funcionalidade.
  const enabled = areaLinks.filter(item => state.settings.enabledAreas.some(id => item.id === id) && isAvailableArea(item.id as AreaId))
  const date = activeDate(state.settings.timeZone)
  const scopedReads = new Set(state.profiles.filter(profile => profile.active && user.profileIds.includes(profile.id))
    .flatMap(profile => profile.grants.filter(grant => scopableResource(grant.resource) && grant.actions.includes('read') &&
      (!grant.expiresOn || grant.expiresOn >= date)).map(grant => grant.resource)))
  return [home, approvals, ...adminLinks, ...enabled].filter(item =>
    scopedReads.has(item.id) || userAccess(state, user, { resource: item.id, action: 'read', target: {} }),
  )
}
