import { z } from 'zod'
import { auditPageSchema } from '../domain/audit'
import { projectFinanceSchema, type BillingTerms, type CostRate } from '../domain/billing'
import { projectHoursBook } from '../domain/books'
import { financeSeries } from '../domain/finance'
import { importSummarySchema, type ImportBatchInput } from '../domain/imports'
import { pilotStateSchema } from '../domain/model'
import { pilotAuthenticationSchema } from '../domain/pilot'
import { projectHoursData } from '../domain/project-hours'
import type { HammerApi } from './contract'
import { ApiIssue } from './http-demo'

const workspaceSchema = z.object({ userId: z.string().min(1), state: pilotStateSchema, auth: pilotAuthenticationSchema })
const messageSchema = z.object({ message: z.string().max(300) })

async function request(path: string, method = 'GET', body?: unknown) {
  let response: Response
  try {
    response = await fetch(`/api/pilot/${path}`, {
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
  const data = pilotAuthenticationSchema.safeParse(await response.json().catch(() => undefined))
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

async function outsidePilot(): Promise<never> {
  throw new ApiIssue('forbidden', 'Este cadastro fica no ambiente de demonstração.')
}

const project = (id: string) => `projects/${encodeURIComponent(id)}`
const task = (projectId: string, taskId: string) => `${project(projectId)}/tasks/${encodeURIComponent(taskId)}`
type Collection = 'users' | 'profiles' | 'units'
const directoryPath = (collection: Collection, id?: string) =>
  id ? `directory/${collection}/${encodeURIComponent(id)}` : `directory/${collection}`
const saveDirectory = (collection: Collection, input: unknown, id?: string) => write(directoryPath(collection, id), id ? 'PUT' : 'POST', input)
const setDirectoryActive = (collection: Collection, id: string, active: boolean) =>
  write(`${directoryPath(collection, id)}/active`, 'PATCH', { active })

function auditSearch(query: Partial<Record<'category' | 'from' | 'to' | 'before', string>>) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) if (value) params.set(key, value)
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

export const pilotClient = {
  workspace,
  auditPage,
  readJson,
  write,
  projectFinance: (projectId: string) => readJson(`${project(projectId)}/finance`, projectFinanceSchema, 'o faturamento do projeto'),
  saveBillingTerms: (projectId: string, terms: BillingTerms) => write(`${project(projectId)}/billing`, 'PUT', terms),
  reviewHours: (projectId: string, hoursId: string, status: 'approved' | 'returned') =>
    write(`${project(projectId)}/hours/${encodeURIComponent(hoursId)}/review`, 'PATCH', { status }),
  approveMeasurement: (recordId: string) => write(`records/${encodeURIComponent(recordId)}/approve`, 'PATCH', {}),
  costRates: () => readJson('cost-rates', costRatesSchema, 'o custo-hora'),
  saveCostRate: (rate: CostRate) => write('cost-rates', 'PUT', rate),
  auditExportUrl: (query: Parameters<typeof auditSearch>[0]) => `/api/pilot/audit/export?${auditSearch({ ...query, before: undefined })}`,
  authentication,
  corporateStart: '/api/pilot/auth/corporate/start',
  executeImport,
  markNotifications: (seenThrough: string) => write('notifications/read', 'PUT', { seenThrough }),
  login: (email: string, password: string) => write('auth/login', 'POST', { email, password }),
  logout: () => write('auth/logout', 'POST', {}),
  changePassword: (currentPassword: string, newPassword: string) => write('auth/password', 'POST', { currentPassword, newPassword }),
}

export const pilotWorkspaceApi: HammerApi = {
  getState: async () => (await workspace()).state,
  getDashboard: async () => ({ finance: financeSeries((await workspace()).state) }),
  saveProject: (_actor, input, id) => write(id ? project(id) : 'projects', id ? 'PUT' : 'POST', input),
  saveProjectTask: (_actor, projectId, input, taskId) => write(
    taskId ? task(projectId, taskId) : `${project(projectId)}/tasks`, taskId ? 'PUT' : 'POST', input,
  ),
  moveProjectTask: (_actor, projectId, taskId, status) => write(`${task(projectId, taskId)}/status`, 'PATCH', { status }),
  saveUser: (_actor, input, id) => saveDirectory('users', input, id),
  setUserActive: (_actor, id, active) => setDirectoryActive('users', id, active),
  saveProfile: (_actor, input, id) => saveDirectory('profiles', input, id),
  setProfileActive: (_actor, id, active) => setDirectoryActive('profiles', id, active),
  saveUnit: (_actor, input, id) => saveDirectory('units', input, id),
  setUnitActive: (_actor, id, active) => setDirectoryActive('units', id, active),
  saveSettings: (_actor, input) => write('settings', 'PUT', input),
  createRequest: (_actor, input) => write('requests', 'POST', input),
  reviewApproval: (_actor, id, status) => write(`requests/${encodeURIComponent(id)}/decision`, 'PATCH', { status }),
  saveWorkRecord: (_actor, input, id, expectedUpdatedAt) => {
    const version = id && expectedUpdatedAt ? { expectedUpdatedAt } : {}
    if (input.book !== projectHoursBook) {
      return write(id ? `records/${encodeURIComponent(id)}` : 'records', id ? 'PUT' : 'POST', { ...input, ...version })
    }
    if (!input.projectId) return outsidePilot()
    const path = `${project(input.projectId)}/hours`
    return write(id ? `${path}/${encodeURIComponent(id)}` : path, id ? 'PUT' : 'POST', { ...projectHoursData(input), ...version })
  },
  archiveWorkRecord: (_actor, record) => record.book === projectHoursBook
    ? write(`${project(record.projectId)}/hours/${encodeURIComponent(record.id)}`, 'DELETE', undefined)
    : write(`records/${encodeURIComponent(record.id)}`, 'DELETE', undefined),
  archiveProjectTask: (_actor, projectId, taskId) => write(task(projectId, taskId), 'DELETE', undefined),
  resetDemo: outsidePilot,
}
