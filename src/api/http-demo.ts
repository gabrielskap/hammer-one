import { z } from 'zod'
import { stateSchema } from '../domain/model'
import type { HammerApi } from './contract'

export class ApiIssue extends Error {
  constructor(readonly kind: 'connection' | 'session' | 'forbidden' | 'request' | 'response', message: string) {
    super(message)
    this.name = 'ApiIssue'
  }
}

const dashboard = z.object({
  finance: z.array(z.object({ month: z.string(), income: z.number(), costs: z.number() })),
})

type Command = Exclude<keyof HammerApi, 'getState' | 'getDashboard'>

export function createHttpDemoApi(baseUrl: string, transport: typeof fetch = fetch, onExpired?: () => void): HammerApi {
  const base = baseUrl.replace(/\/+$/, '')

  async function call(path: string, init?: RequestInit) {
    let response: Response
    try {
      response = await transport(`${base}/${path}`, {
        ...init, signal: AbortSignal.timeout(8000),
        credentials: 'same-origin',
        headers: { Accept: 'application/json', ...init?.headers },
      })
    } catch {
      throw new ApiIssue('connection', 'Não foi possível comunicar com a API de demonstração. Tente novamente.')
    }
    if (response.status === 401) {
      onExpired?.()
      throw new ApiIssue('session', 'A sessão expirou. Entre novamente para continuar.')
    }
    if (response.status === 403) throw new ApiIssue('forbidden', 'A conta atual não tem acesso a esta operação.')
    if (!response.ok) {
      const unavailable = response.status >= 500 || response.status === 429
      throw new ApiIssue(unavailable ? 'connection' : 'request', unavailable
        ? 'A API de demonstração está indisponível. Tente novamente.'
        : 'A API recusou a operação. Confira o cadastro antes de tentar novamente.')
    }
    return response
  }

  async function read<T>(path: string, schema: z.ZodType<T>): Promise<T> {
    const response = await call(path)
    const data: unknown = await response.json().catch(() => undefined)
    const result = schema.safeParse(data)
    if (!result.success) throw new ApiIssue('response', 'A API retornou dados em um formato inesperado.')
    return result.data
  }

  async function command<K extends Command>(name: K, args: Parameters<HammerApi[K]>) {
    await call(`commands/${name}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ args }),
    })
  }

  return {
    getState: () => read('workspace', stateSchema),
    getDashboard: () => read('dashboard', dashboard),
    saveUser: (...args) => command('saveUser', args),
    setUserActive: (...args) => command('setUserActive', args),
    saveProfile: (...args) => command('saveProfile', args),
    setProfileActive: (...args) => command('setProfileActive', args),
    saveUnit: (...args) => command('saveUnit', args),
    setUnitActive: (...args) => command('setUnitActive', args),
    saveSettings: (...args) => command('saveSettings', args),
    createRequest: (...args) => command('createRequest', args),
    reviewApproval: (...args) => command('reviewApproval', args),
    saveProject: (...args) => command('saveProject', args),
    saveProjectTask: (...args) => command('saveProjectTask', args),
    moveProjectTask: (...args) => command('moveProjectTask', args),
    saveWorkRecord: (...args) => command('saveWorkRecord', args),
    archiveWorkRecord: (...args) => command('archiveWorkRecord', args),
    archiveProjectTask: (...args) => command('archiveProjectTask', args),
    resetDemo: () => command('resetDemo', []),
  }
}
