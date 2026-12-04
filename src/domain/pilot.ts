import { z } from 'zod'
import { projectHoursBook } from './books'
import type { Action } from './catalog'

export const pilotAdminId = 'admin'

export const pilotProfileActions: Readonly<Record<string, readonly Action[] | undefined>> = {
  dashboard: ['read'],
  tarefas: ['read'],
  projetos: ['read', 'create', 'update'],
  'projetos.tarefas': ['read', 'create', 'update'],
  [projectHoursBook]: ['read', 'create', 'update'],
}

export const pilotScopeAllowed = (resource: string) => resource === 'projetos' || resource === 'projetos.tarefas' || resource === projectHoursBook

export const pilotAuthenticationSchema = z.object({ password: z.boolean(), issuer: z.url().nullable() })
export type PilotAuthentication = z.infer<typeof pilotAuthenticationSchema>
