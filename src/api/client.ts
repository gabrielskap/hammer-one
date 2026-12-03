import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { HammerApi } from './contract'
import { createMockApi } from './mock'

export const api: HammerApi = createMockApi(window.localStorage)
export const stateKey = ['workspace'] as const

export function useWorkspace() {
  return useQuery({ queryKey: stateKey, queryFn: api.getState })
}

export function useDemoMutation<T>(execute: (values: T) => Promise<void>) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: execute,
    onSuccess: () => client.invalidateQueries({ queryKey: stateKey }),
  })
}
