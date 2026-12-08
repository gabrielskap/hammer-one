import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { HammerApi } from './contract'
import { ApiIssue } from './errors'
import { workspaceApi } from './http-client'

export const api: HammerApi = workspaceApi
export const stateKey = ['workspace'] as const
export const auditKey = ['audit'] as const

/** `related` são as consultas próprias de um módulo (fora do workspace) que a escrita também desatualiza. */
export function useWorkspaceMutation<T, Result = void>(execute: (values: T) => Promise<Result>, related: readonly (readonly unknown[])[] = []) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: execute,
    networkMode: 'always',
    // Toda escrita gera evento de auditoria; as consultas paginadas da auditoria também ficam desatualizadas.
    onSuccess: () => Promise.all([stateKey, auditKey, ...related].map(queryKey => client.invalidateQueries({ queryKey }))),
    onError: error => {
      if (error instanceof ApiIssue && error.kind === 'session') return client.invalidateQueries({ queryKey: stateKey })
    },
  })
}
