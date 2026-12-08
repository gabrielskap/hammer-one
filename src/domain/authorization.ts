import { z } from 'zod'
import { bookResource, projectBooks, projectHoursBook, workspaceBooks } from './books'
import { recordActions } from './catalog'
import type { Action } from './catalog'

export const adminProfileId = 'admin'

export const profileActions: Readonly<Record<string, readonly Action[] | undefined>> = {
  dashboard: ['read'],
  tarefas: ['read'],
  projetos: ['read', 'create', 'update'],
  'projetos.tarefas': ['read', 'create', 'update'],
  [projectHoursBook]: ['read', 'create', 'update'],
  ...Object.fromEntries([...workspaceBooks, ...projectBooks.filter(book => book !== projectHoursBook), 'relatorios.metas' as const]
    .map(book => [bookResource(book), recordActions])),
  financeiro: ['read'],
  solicitacoes: ['read', 'create'],
  approvals: ['read', 'approve'],
  relatorios: ['read', 'export'],
  importacoes: ['read', 'create', 'execute'],
  portal: ['read'],
}

const scopedResources = new Set(['projetos', 'projetos.tarefas', 'approvals',
  ...[...workspaceBooks, ...projectBooks, 'relatorios.metas' as const].map(bookResource)])
export const scopableResource = (resource: string) => scopedResources.has(resource)

export const authenticationOptionsSchema = z.object({ password: z.boolean(), issuer: z.url().nullable() })
export type AuthenticationOptions = z.infer<typeof authenticationOptionsSchema>
