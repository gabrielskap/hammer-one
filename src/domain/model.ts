import { z } from 'zod'
import { actions, resourceById } from './catalog'
import { bookDefinition, bookIds, recordStatuses } from './books'
import { importHistorySchema } from './imports'
import { companyProfileSchema, lgpdPromptSchema } from './settings-modules'

export const orgTypes = {
  company: 'Empresa',
  branch: 'Filial',
  department: 'Departamento',
  costCenter: 'Centro de custo',
  position: 'Cargo',
  team: 'Equipe',
  project: 'Projeto',
} as const

export type OrgType = keyof typeof orgTypes
export const scopeLabels = { ...orgTypes, unit: 'Unidade e subordinadas', owner: 'Responsável pelo registro' }
export type Dimension = keyof typeof scopeLabels
export const orgTypeList = Object.keys(orgTypes) as OrgType[]
export const dimensions = Object.keys(scopeLabels) as Dimension[]
export const parentTypes: Record<OrgType, OrgType[]> = {
  company: [],
  branch: ['company'],
  department: ['company', 'branch', 'department'],
  costCenter: ['company', 'branch', 'department', 'costCenter'],
  position: ['company', 'department'],
  team: ['company', 'branch', 'department'],
  project: ['company', 'branch', 'department', 'team'],
}

const id = z.string().min(1)
const name = z.string().trim().min(2, 'Informe ao menos 2 caracteres.').max(80, 'Use até 80 caracteres.')
const description = z.string().trim().max(240, 'Use até 240 caracteres.')
const assignment = z.object({
  organizationId: z.string(),
  profileIds: z.array(id),
})
const periodEnd = z.union([z.literal(''), z.iso.date('Informe uma data válida.')])
const accountEmail = z.string().trim().toLowerCase().max(254).pipe(z.email('Informe um e-mail válido.'))
export const corporateSubjectSchema = z.string().regex(/^[\x21-\x7E]{1,255}$/, 'Informe o identificador sub exato do provedor, sem espaços.')


export const accountPasswordSchema = z.string().min(12, 'Use pelo menos 12 caracteres.').max(128, 'Use até 128 caracteres.')
/** Troca da própria senha local. A senha atual é conferida no servidor. */
export const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1, 'Informe a senha atual.').max(128),
  newPassword: accountPasswordSchema,
}).refine(input => input.newPassword !== input.currentPassword, { path: ['newPassword'], message: 'Escolha uma senha diferente da atual.' })
export type PasswordChange = z.infer<typeof passwordChangeSchema>
export const accountInputSchema = assignment.extend({
  name,
  email: accountEmail,
  profileIds: z.array(id).min(1, 'Selecione pelo menos um perfil.'),
  organizationId: z.string().min(1, 'Selecione a unidade vinculada.'),
  password: accountPasswordSchema.or(z.literal('')).optional(),
  identitySubject: corporateSubjectSchema.or(z.literal('')).optional(),
})

export const conditionSchema = z.discriminatedUnion('mode', [
  z.object({ dimension: z.enum(dimensions), mode: z.literal('subject') }),
  z.object({ dimension: z.enum(dimensions), mode: z.literal('value'), value: id }),
])

export const grantSchema = z.object({
  resource: id,
  actions: z.array(z.enum(Object.keys(actions) as (keyof typeof actions)[])).min(1, 'Marque ao menos uma ação.'),
  scope: z.array(conditionSchema),
  expiresOn: periodEnd,
}).superRefine((grant, context) => {
  const resource = resourceById.get(grant.resource)
  if (!resource || grant.actions.some(action => !resource.actions.includes(action))) {
    context.addIssue({ code: 'custom', path: ['actions'], message: 'Selecione ações válidas para o recurso.' })
  }
  if (new Set(grant.scope.map(item => item.dimension)).size !== grant.scope.length) {
    context.addIssue({ code: 'custom', path: ['scope'], message: 'Cada atributo pode aparecer uma vez por regra.' })
  }
})

export const profileInputSchema = z.object({
  name,
  description,
  grants: z.array(grantSchema),
})

const orgInputSchema = z.object({
  name,
  code: z.string().trim().min(1, 'Informe um código.').max(20, 'Use até 20 caracteres.'),
  type: z.enum(orgTypeList),
  parentId: z.string(),
})

const projectPlanFields = z.object({
  ownerId: z.string(),
  startsOn: periodEnd,
  dueOn: periodEnd,
  description: z.string().trim().max(600, 'Use até 600 caracteres.'),
})

const projectPlanSchema = projectPlanFields.extend({ projectId: id })

export const projectInputSchema = orgInputSchema.pick({ name: true, code: true }).extend({
  ...projectPlanFields.shape,
  parentId: z.string().min(1, 'Selecione a unidade superior.'),
}).refine(
  input => !input.startsOn || !input.dueOn || input.dueOn >= input.startsOn,
  { path: ['dueOn'], error: 'O prazo deve ser igual ou posterior à data de início.' },
)

export const taskStatusSchema = z.enum(['todo', 'inProgress', 'done'])
export const taskInputSchema = z.object({
  title: z.string().trim().min(2, 'Informe ao menos 2 caracteres.').max(100, 'Use até 100 caracteres.'),
  description: z.string().trim().max(600, 'Use até 600 caracteres.'),
  assigneeId: z.string(),
  dueOn: periodEnd,
  status: taskStatusSchema,
})

const projectTaskSchema = taskInputSchema.extend({ id, projectId: id })

const settingsSchema = z.object({
  workspaceName: name,
  timeZone: z.enum(['America/Sao_Paulo', 'America/Manaus', 'UTC']),
})

const userSchema = assignment.extend({
  id, name, email: accountEmail, active: z.boolean(),
  identity: z.object({ issuer: z.url(), subject: corporateSubjectSchema, confirmed: z.boolean() }).optional(),
})
const profileSchema = profileInputSchema.extend({ id, active: z.boolean() })
const orgSchema = orgInputSchema.extend({ id, active: z.boolean() })

export const requestStatuses = {
  pending: 'Pendente',
  approved: 'Aprovada',
  returned: 'Devolvida',
} as const

export const requestInputSchema = z.object({
  title: z.string().trim().min(4, 'Informe um título com pelo menos 4 caracteres.').max(100, 'Use até 100 caracteres.'),
  description: z.string().trim().min(10, 'Descreva a solicitação em pelo menos 10 caracteres.').max(600, 'Use até 600 caracteres.'),
})

export const requestDecisionSchema = z.enum(['approved', 'returned'])

export const workRecordInputSchema = z.object({
  book: z.enum(bookIds),
  projectId: z.string(),
  taskId: z.string().max(120).optional(),
  title: z.string().trim().min(2, 'Informe um título com pelo menos 2 caracteres.').max(100),
  kind: z.string(),
  ownerId: z.string(),
  date: periodEnd,
  reference: z.string().trim().max(100),
  number: z.string().trim().transform(value => value.replace(',', '.')),
  status: z.enum(recordStatuses),
  detail: z.string().trim().max(6000, 'Use até 6.000 caracteres.'),
})

export const workRecordFields = workRecordInputSchema.superRefine((input, context) => {
  const book = bookDefinition(input.book)
  if (input.taskId !== undefined && input.book !== 'projetos.horas') {
    context.addIssue({ code: 'custom', path: ['taskId'], message: 'Vincule tarefas apenas aos apontamentos de horas.' })
  }
  if (!book.kinds.includes(input.kind)) context.addIssue({ code: 'custom', path: ['kind'], message: 'Selecione um tipo de registro válido.' })
  if (book.publication && input.status === 'tracking' && !input.detail) {
    context.addIssue({ code: 'custom', path: ['detail'], message: 'Informe o conteúdo para publicar.' })
  }
  if (!book.number) return
  const value = Number(input.number)
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(input.number) || (book.number === 'percent' && value > 100) || (book.number === 'hours' && value <= 0)) {
    context.addIssue({ code: 'custom', path: ['number'], message: book.number === 'percent' ? 'Informe uma meta de 0 a 100.' : 'Informe um número válido com até duas casas decimais.' })
  }
})

const workRecordSchema = workRecordFields.safeExtend({ id, updatedAt: z.iso.datetime(), scopeUnitId: id.optional(), taskLinkRestricted: z.boolean().optional() })

const approvalSchema = z.object({
  id, title: z.string(), description: z.string().optional(), ownerId: id, team: z.string(), date: z.iso.date(),
  status: z.enum(Object.keys(requestStatuses) as (keyof typeof requestStatuses)[]),
  reviewedAt: z.iso.datetime().optional(), organizationId: id.optional(),
})

export const auditActions = ['create', 'update', 'approve', 'remove', 'import', 'other'] as const
export const auditAuthorSchema = z.object({ id, name: z.string(), profile: z.string().optional() })
export const auditMetadataSchema = z.object({
  entityId: id.optional(),
  amount: z.number().optional(),
  changes: z.array(z.object({ field: z.string(), before: z.string(), after: z.string() })).optional(),
})
export type AuditMetadata = z.infer<typeof auditMetadataSchema>

export const eventSchema = auditMetadataSchema.extend({
  actor: auditAuthorSchema.optional(),
  description: z.string().optional(),
  action: z.enum(auditActions).optional(),
  id, title: z.string(), detail: z.string(), at: z.iso.datetime(),
  category: z.enum(['users', 'profiles', 'organization', 'settings', 'approvals', 'requests', 'projects', 'tasks', 'records', 'hours', 'imports',
    'finance', 'purchases', 'contracts', 'people', 'payroll']),
})

export const projectStateSchema = z.object({
  version: z.literal(3),
  users: z.array(userSchema),
  profiles: z.array(profileSchema),
  org: z.array(orgSchema),
  settings: settingsSchema,
  approvals: z.array(approvalSchema),
  activity: z.array(eventSchema),
  projectPlans: z.array(projectPlanSchema),
  projectTasks: z.array(projectTaskSchema),
})

export const stateSchema = projectStateSchema.extend({ version: z.literal(4), workRecords: z.array(workRecordSchema) })
export const workspaceStateSchema = stateSchema.extend({
  users: z.array(userSchema),
  importHistory: z.array(importHistorySchema).optional(),
  serviceCatalog: z.array(z.object({ code: z.string(), name: z.string(), description: z.string() })).optional(),
  notificationsSeenAt: z.iso.datetime().optional(),
  companyProfile: companyProfileSchema.optional(),
  lgpdPrompt: lgpdPromptSchema.optional(),
  projectHoursTaskLinks: z.boolean().optional(),
})

export type AccountInput = z.infer<typeof accountInputSchema>
export type ProfileInput = z.infer<typeof profileInputSchema>
export type Settings = z.infer<typeof settingsSchema>
export type Grant = z.infer<typeof grantSchema>
export type ProjectInput = z.infer<typeof projectInputSchema>
export type ProjectPlan = z.infer<typeof projectPlanSchema>
export type ProjectTask = z.infer<typeof projectTaskSchema>
export type WorkRecordInput = z.infer<typeof workRecordInputSchema>
export type WorkRecord = z.infer<typeof workRecordSchema>
export type TaskInput = z.infer<typeof taskInputSchema>
export type TaskStatus = z.infer<typeof taskStatusSchema>
export type ScopeCondition = z.infer<typeof conditionSchema>
export type User = z.infer<typeof userSchema>
export type Profile = z.infer<typeof profileSchema>
export type OrgUnit = z.infer<typeof orgSchema>
export type Approval = z.infer<typeof approvalSchema>
export type RequestInput = z.infer<typeof requestInputSchema>
export type RequestDecision = z.infer<typeof requestDecisionSchema>
export type Activity = z.infer<typeof eventSchema>
export type WorkspaceState = z.infer<typeof workspaceStateSchema>
