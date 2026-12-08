import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { HammerApi } from './contract'
import { createMockApi } from './mock'
import { ApiIssue, createHttpDemoApi } from './http-demo'
import { pilotWorkspaceApi } from './pilot-client'
import { expireSession } from '../app/session'

const demoUrl = String(import.meta.env.VITE_HAMMER_DEMO_API_URL ?? '').trim()
/**
 * O produto usa a API conectada por padrão. A demonstração local (dados fictícios no navegador) só entra no build
 * gerado com `--mode demo` ou `VITE_HAMMER_DEMO=1`. A constante é resolvida na compilação, então o build conectado
 * não inclui o código nem os dados da demonstração.
 */
export const pilotMode = !__HAMMER_DEMO__
export const api: HammerApi = pilotMode ? pilotWorkspaceApi : demoUrl ? createHttpDemoApi(demoUrl, fetch, expireSession) : createMockApi(window.localStorage)
export const stateKey = ['workspace'] as const
export const auditKey = ['audit'] as const

export function useWorkspace(enabled: boolean) {
  return useQuery({ queryKey: stateKey, queryFn: api.getState, enabled, networkMode: 'always' })
}

/** `related` são as consultas próprias de um módulo (fora do workspace) que a escrita também desatualiza. */
export function useDemoMutation<T, Result = void>(execute: (values: T) => Promise<Result>, related: readonly (readonly unknown[])[] = []) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: execute,
    networkMode: 'always',
    // Toda escrita gera evento de auditoria; as consultas paginadas da auditoria também ficam desatualizadas.
    onSuccess: () => Promise.all([stateKey, auditKey, ...related].map(queryKey => client.invalidateQueries({ queryKey }))),
    onError: error => {
      if (pilotMode && error instanceof ApiIssue && error.kind === 'session') return client.invalidateQueries({ queryKey: stateKey })
    },
  })
}
