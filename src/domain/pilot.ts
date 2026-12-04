import type { Action } from './catalog'

export const pilotAdminId = 'admin'

export const pilotProfileActions: Readonly<Record<string, readonly Action[] | undefined>> = {
  dashboard: ['read'],
  tarefas: ['read'],
  projetos: ['read', 'create', 'update'],
  'projetos.tarefas': ['read', 'create', 'update'],
}

export const pilotScopeAllowed = (resource: string) => resource === 'projetos' || resource === 'projetos.tarefas'
