import { areas } from '../domain/catalog'
import { activeDate, userAccess } from '../domain/access'
import type { DemoState, User } from '../domain/model'
import { pilotScopeAllowed } from '../domain/pilot'
import type { icons } from '../ui/icons'

export type NavItem = { path: string; name: string; icon: keyof typeof icons; id: string }

export const moduleLinks: NavItem[] = areas.map(area => ({ path: `/modulos/${area.id}`, name: area.name, icon: area.icon, id: area.id }))
export const home: NavItem = { path: '/', name: 'Visão geral', icon: 'home', id: 'dashboard' }
export const modules: NavItem = { path: '/modulos', name: 'Módulos', icon: 'layers', id: '' }
export const approvals: NavItem = { path: '/aprovacoes', name: 'Aprovações', icon: 'approvals', id: 'approvals' }
export const adminLinks: NavItem[] = [
  { path: '/usuarios', name: 'Usuários', icon: 'people', id: 'users' },
  { path: '/perfis', name: 'Perfis e permissões', icon: 'shield', id: 'profiles' },
  { path: '/organizacao', name: 'Estrutura organizacional', icon: 'org', id: 'organization' },
  { path: '/auditoria', name: 'Auditoria local', icon: 'audit', id: 'audit' },
  { path: '/configuracoes', name: 'Configurações', icon: 'settings', id: 'settings' },
]
export const allLinks = [home, modules, approvals, ...adminLinks, ...moduleLinks]

export const projectsPath = '/modulos/projetos'

export function projectPath(id: string) {
  return `${projectsPath}?${new URLSearchParams({ projeto: id })}`
}

export function visibleLinks(state: DemoState, user: User, mode: 'demo' | 'pilot' = 'demo') {
  const operational = moduleLinks.filter(item => state.settings.enabledAreas.some(id => item.id === id))
  const date = mode === 'pilot' ? activeDate(state.settings.timeZone) : ''
  const scopedReads = new Set(mode === 'pilot' ? state.profiles.filter(profile => profile.active && user.profileIds.includes(profile.id))
    .flatMap(profile => profile.grants.filter(grant => pilotScopeAllowed(grant.resource) && grant.actions.includes('read') &&
      (!grant.expiresOn || grant.expiresOn >= date)).map(grant => grant.resource)) : [])
  return [home, modules, approvals, ...adminLinks, ...operational].filter(item =>
    !item.id || scopedReads.has(item.id) || userAccess(state, user, { resource: item.id, action: 'read', target: {} }),
  ).map(item => mode === 'pilot' && item.id === 'audit' ? { ...item, name: 'Auditoria' } : item)
}
