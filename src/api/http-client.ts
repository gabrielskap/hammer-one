import { z } from 'zod'
import { auditExportSchema, auditPageSchema, type AuditQuery } from '../domain/audit'
import { projectFinanceSchema, type BillingTerms, type CostRate } from '../domain/billing'
import { projectHoursBook } from '../domain/books'
import { importSummarySchema, type ImportBatchInput } from '../domain/imports'
import { workspaceStateSchema } from '../domain/model'
import { authenticationOptionsSchema } from '../domain/authorization'
import { projectHoursData } from '../domain/project-hours'
import {
  integrationTestResultSchema, integrationViewSchema, lgpdOverviewSchema,
  type CompanyProfile, type IntegrationId, type IntegrationInput, type LgpdPolicy,
} from '../domain/settings-modules'
import type { HammerApi } from './contract'
import { ApiIssue } from './errors'

const workspaceSchema = z.object({ userId: z.string().min(1), state: workspaceStateSchema, auth: authenticationOptionsSchema })
const messageSchema = z.object({ message: z.string().max(300) })

async function request(path: string, method = 'GET', body?: unknown) {
  let response: Response
  try {
    response = await fetch(`/api/${path}`, {
      method, credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(8000),
      headers: body === undefined ? { Accept: 'application/json' } : { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiIssue('connection', 'Não foi possível comunicar com o servidor do Hammer One. Verifique a conexão e tente novamente.')
  }
  if (response.status === 401) throw new ApiIssue('session', path === 'auth/login' ? 'E-mail ou senha inválidos.' : 'Sua sessão expirou.')
  if (response.status === 403) throw new ApiIssue('forbidden', 'A sua conta não pode executar esta operação.')
  if (!response.ok) {
    if (response.status >= 500) throw new ApiIssue('connection', 'O servidor do Hammer One está indisponível no momento. Tente novamente em instantes.')
    const body = messageSchema.safeParse(await response.json().catch(() => undefined))
    throw new ApiIssue('request', body.success ? body.data.message : 'Revise os dados e tente novamente.')
  }
  return response
}

async function workspace() {
  const response = await request('workspace')
  const data = workspaceSchema.safeParse(await response.json().catch(() => undefined))
  if (!data.success) throw new ApiIssue('response', 'O servidor retornou dados em um formato inesperado.')
  return data.data
}

async function authentication() {
  const response = await request('auth/options')
  const data = authenticationOptionsSchema.safeParse(await response.json().catch(() => undefined))
  if (!data.success) throw new ApiIssue('response', 'O servidor retornou opções de entrada inesperadas.')
  return data.data
}

async function write(path: string, method: string, values: unknown) {
  await request(path, method, values)
}

async function executeImport(input: ImportBatchInput) {
  const response = await request('imports', 'POST', input)
  const result = importSummarySchema.safeParse(await response.json().catch(() => undefined))
  if (!result.success) throw new ApiIssue('response', 'A API retornou um resumo de importação inválido.')
  return result.data
}

async function missingProject(): Promise<never> {
  throw new ApiIssue('request', 'Selecione o projeto do apontamento.')
}

const project = (id: string) => `projects/${encodeURIComponent(id)}`
const task = (projectId: string, taskId: string) => `${project(projectId)}/tasks/${encodeURIComponent(taskId)}`
type Collection = 'users' | 'profiles'
const directoryPath = (collection: Collection, id?: string) =>
  id ? `directory/${collection}/${encodeURIComponent(id)}` : `directory/${collection}`
const saveDirectory = (collection: Collection, input: unknown, id?: string) => write(directoryPath(collection, id), id ? 'PUT' : 'POST', input)
const setDirectoryActive = (collection: Collection, id: string, active: boolean) =>
  write(`${directoryPath(collection, id)}/active`, 'PATCH', { active })

function auditSearch(query: Partial<AuditQuery>) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (Array.isArray(value)) {
      if (value.length) params.set(key, value.join(','))
    } else if (value !== undefined && value !== '') {
      params.set(key, String(value))
    }
  }
  return params.toString()
}

async function auditPage(query: Parameters<typeof auditSearch>[0]) {
  const response = await request(`audit?${auditSearch(query)}`)
  const data = auditPageSchema.safeParse(await response.json().catch(() => undefined))
  if (!data.success) throw new ApiIssue('response', 'O servidor retornou a auditoria em um formato inesperado.')
  return data.data
}

async function readJson<T>(path: string, schema: z.ZodType<T>, what: string) {
  const response = await request(path)
  const data = schema.safeParse(await response.json().catch(() => undefined))
  if (!data.success) throw new ApiIssue('response', `O servidor retornou ${what} em um formato inesperado.`)
  return data.data
}

const costRatesSchema = z.object({
  rates: z.array(z.object({ userId: z.string(), userName: z.string(), validFrom: z.iso.date(), hourlyCost: z.string() })),
  canEdit: z.boolean(),
})

export const apiClient = {
  workspace,
  auditPage,
  auditCsv: async (query: Partial<AuditQuery>) =>
    (await request('audit/export?' + auditSearch(query))).blob(),
  auditPrintData: (query: Partial<AuditQuery>) =>
    readJson('audit/print?' + auditSearch(query), auditExportSchema, 'o relatório de auditoria'),
  readJson,
  write,
  projectFinance: (projectId: string) => readJson(`${project(projectId)}/finance`, projectFinanceSchema, 'o faturamento do projeto'),
  saveBillingTerms: (projectId: string, terms: BillingTerms) => write(`${project(projectId)}/billing`, 'PUT', terms),
  reviewHours: (projectId: string, hoursId: string, status: 'approved' | 'returned') =>
    write(`${project(projectId)}/hours/${encodeURIComponent(hoursId)}/review`, 'PATCH', { status }),
  approveMeasurement: (recordId: string) => write(`records/${encodeURIComponent(recordId)}/approve`, 'PATCH', {}),
  costRates: () => readJson('cost-rates', costRatesSchema, 'o custo-hora'),
  saveCostRate: (rate: CostRate) => write('cost-rates', 'PUT', rate),
  saveCompanyProfile: (input: CompanyProfile) => write('settings/company', 'PUT', input),
  integrations: () => readJson('settings/integrations', z.array(integrationViewSchema), 'as integrações'),
  saveIntegration: (input: IntegrationInput) => write(`settings/integrations/${encodeURIComponent(input.id)}`, 'PUT', input),
  testIntegration: async (id: IntegrationId) => {
    const response = await request(`settings/integrations/${encodeURIComponent(id)}/test`, 'POST', {})
    const data = integrationTestResultSchema.safeParse(await response.json().catch(() => undefined))
    if (!data.success) throw new ApiIssue('response', 'O servidor retornou o resultado do teste em formato inválido.')
    return data.data
  },
  lgpdOverview: () => readJson('settings/lgpd', lgpdOverviewSchema, 'a política LGPD'),
  saveLgpdPolicy: (input: LgpdPolicy) => write('settings/lgpd', 'PUT', input),
  acceptLgpd: () => write('lgpd/accept', 'POST', {}),
  authentication,
  corporateStart: '/api/auth/corporate/start',
  executeImport,
  markNotifications: (seenThrough: string) => write('notifications/read', 'PUT', { seenThrough }),
  login: (email: string, password: string) => write('auth/login', 'POST', { email, password }),
  logout: () => write('auth/logout', 'POST', {}),
  changePassword: (currentPassword: string, newPassword: string) => write('auth/password', 'POST', { currentPassword, newPassword }),
}

export const workspaceApi: HammerApi = {
  getState: async () => (await workspace()).state,
  saveProject: (input, id) => write(id ? project(id) : 'projects', id ? 'PUT' : 'POST', input),
  saveProjectTask: (projectId, input, taskId) => write(
    taskId ? task(projectId, taskId) : `${project(projectId)}/tasks`, taskId ? 'PUT' : 'POST', input,
  ),
  moveProjectTask: (projectId, taskId, status) => write(`${task(projectId, taskId)}/status`, 'PATCH', { status }),
  saveUser: (input, id) => saveDirectory('users', input, id),
  setUserActive: (id, active) => setDirectoryActive('users', id, active),
  saveProfile: (input, id) => saveDirectory('profiles', input, id),
  setProfileActive: (id, active) => setDirectoryActive('profiles', id, active),
  createRequest: (input) => write('requests', 'POST', input),
  reviewApproval: (id, status) => write(`requests/${encodeURIComponent(id)}/decision`, 'PATCH', { status }),
  saveWorkRecord: (input, id, expectedUpdatedAt) => {
    const version = id && expectedUpdatedAt ? { expectedUpdatedAt } : {}
    if (input.book !== projectHoursBook) {
      return write(id ? `records/${encodeURIComponent(id)}` : 'records', id ? 'PUT' : 'POST', { ...input, ...version })
    }
    if (!input.projectId) return missingProject()
    const path = `${project(input.projectId)}/hours`
    return write(id ? `${path}/${encodeURIComponent(id)}` : path, id ? 'PUT' : 'POST', { ...projectHoursData(input), ...version })
  },
  archiveWorkRecord: (record) => record.book === projectHoursBook
    ? write(`${project(record.projectId)}/hours/${encodeURIComponent(record.id)}`, 'DELETE', undefined)
    : write(`records/${encodeURIComponent(record.id)}`, 'DELETE', undefined),
  archiveProjectTask: (projectId, taskId) => write(task(projectId, taskId), 'DELETE', undefined),
}
