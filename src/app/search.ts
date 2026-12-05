import { orgTypes } from '../domain/model'
import { requestTarget } from '../domain/requests'
import { normalize } from '../ui/components'
import type { WorkspaceContext } from './context'
import { areaPath, projectPath } from './navigation'
import type { NavItem } from './navigation'

type SearchEntry = Pick<NavItem, 'path' | 'name' | 'icon'> & {
  detail?: string
  terms?: string
}

export function recordPath(path: string, id: string) {
  const params = new URLSearchParams({ registro: id })
  if (path === '/organizacao') params.set('exibicao', 'lista')
  return `${path}?${params}`
}

function availableRecords({ state, user, links, can, mode }: WorkspaceContext): SearchEntry[] {
  const visible = new Set(links.map(link => link.id))
  const entries: SearchEntry[] = []

  if (visible.has('users')) {
    entries.push(...state.users.map(item => ({
      path: recordPath('/usuarios', item.id), name: item.name, detail: `Usuário · ${item.email}`, icon: 'people' as const,
    })))
  }
  if (visible.has('profiles')) {
    entries.push(...state.profiles.map(item => ({
      path: recordPath('/perfis', item.id), name: item.name, detail: 'Perfil de acesso', terms: item.description, icon: 'shield' as const,
    })))
  }
  if (visible.has('organization')) {
    entries.push(...state.org.filter(item => item.type !== 'project' || !visible.has('projetos')).map(item => ({
      path: recordPath('/organizacao', item.id), name: item.name, detail: `${orgTypes[item.type]} · ${item.code}`, icon: 'org' as const,
    })))
  }
  if (visible.has('projetos')) {
    entries.push(...state.org.filter(item => item.type === 'project').map(item => ({
      path: projectPath(item.id), name: item.name, detail: `Projeto · ${item.code}`, icon: 'briefcase' as const,
    })))
  }

  for (const item of state.approvals) {
    if (visible.has('solicitacoes') && item.ownerId === user.id) {
      entries.push({ path: recordPath(areaPath('solicitacoes'), item.id), name: item.title, detail: 'Minha solicitação', terms: item.team, icon: 'inbox' })
    } else if (visible.has('approvals') && (mode === 'demo' || can('approvals', 'read', requestTarget(state, item)))) {
      entries.push({ path: recordPath('/aprovacoes', item.id), name: item.title, detail: 'Solicitação para análise', terms: item.team, icon: 'approvals' })
    }
  }

  return entries
}

export function findWorkspaceMatches(workspace: WorkspaceContext, input: string): SearchEntry[] {
  const query = normalize(input)
  const operations = workspace.navigation.flatMap(group => group.subdivisions.flatMap(subdivision => subdivision.operations.map(item => ({
    ...item, terms: [group.name, subdivision.name].filter(Boolean).join(' '),
  }))))
  const ids = new Set(operations.filter(item => !item.scope).map(item => item.id))
  const pages = new Map<string, SearchEntry>(workspace.links.filter(link => link.id === 'dashboard' || ids.has(link.id))
    .map(link => [link.path, link]))
  for (const item of operations) {
    const existing = pages.get(item.path)
    if (existing) pages.set(item.path, { ...existing, terms: `${item.name} ${item.terms}` })
    else pages.set(item.path, { ...item, detail: item.terms })
  }
  if (!query) return [...pages.values()].slice(0, 8)

  const words = query.split(/\s+/)
  const entries = [...pages.values(), ...availableRecords(workspace)]
  return entries.flatMap(entry => {
    const name = normalize(entry.name)
    const text = normalize([entry.name, entry.detail, entry.terms].filter(Boolean).join(' '))
    if (!words.every(word => text.includes(word))) return []
    const rank = name === query ? 0 : name.startsWith(query) ? 1 : name.includes(query) ? 2 : 3
    return [{ entry, rank }]
  }).sort((left, right) => left.rank - right.rank).slice(0, 16).map(match => match.entry)
}
