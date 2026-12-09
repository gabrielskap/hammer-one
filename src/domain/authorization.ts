import { z } from 'zod'
import { bookResource, projectBooks, projectHoursBook, workspaceBooks } from './books'
import { recordActions } from './catalog'
import type { Action } from './catalog'

export const adminProfileId = 'admin'
const adminActions = ['read', 'create', 'update', 'deactivate'] as const

export const profileActions: Readonly<Record<string, readonly Action[] | undefined>> = {
  dashboard: ['read'],
  users: adminActions,
  profiles: adminActions,
  settings: ['read', 'update'],
  audit: ['read'],
  tarefas: ['read'],
  projetos: ['read', 'create', 'update'],
  'projetos.tarefas': ['read', 'create', 'update'],
  [projectHoursBook]: ['read', 'create', 'update', 'approve'],
  'projetos.medicoes': ['read', 'create', 'update', 'approve'],
  'projetos.custo-hora': ['read', 'update'],
  ...Object.fromEntries([
    ...workspaceBooks,
    ...projectBooks.filter(book => book !== projectHoursBook && book !== 'projetos.medicoes'),
    'relatorios.metas' as const,
  ].map(book => [bookResource(book), recordActions])),
  financeiro: ['read'],
  'financeiro.lancamentos': ['read', 'create', 'update', 'approve', 'execute', 'export'],
  'compras.pedidos': ['read', 'create', 'update', 'approve'],
  'contratos.modelos': ['read', 'update'],
  'contratos.documentos': ['read', 'create', 'update', 'approve'],
  'comercial.crm': ['read', 'create', 'update'],
  'rh-dp.colaboradores': ['read', 'create', 'update'],
  'rh-dp.ferias': ['read', 'approve'],
  'rh-dp.remuneracao': ['read', 'update'],
  'rh-dp.folha': ['read', 'approve', 'export'],
  solicitacoes: ['read', 'create'],
  approvals: ['read', 'approve'],
  relatorios: ['read', 'export'],
  importacoes: ['read', 'create', 'execute'],
  'importacoes.unidades': ['read', 'create'],
  'relatorios.unidades': ['read'],
  portal: ['read'],
}

const scopedResources = new Set([
  'projetos',
  'projetos.tarefas',
  'approvals',
  'compras.pedidos',
  'contratos.documentos',
  'comercial.crm',
  'rh-dp.colaboradores',
  'rh-dp.ferias',
  'rh-dp.remuneracao',
  'rh-dp.folha',
  ...[...workspaceBooks, ...projectBooks, 'relatorios.metas' as const].map(bookResource),
])
export const scopableResource = (resource: string) => scopedResources.has(resource)

export const authenticationOptionsSchema = z.object({ password: z.boolean(), issuer: z.url().nullable() })
export type AuthenticationOptions = z.infer<typeof authenticationOptionsSchema>
