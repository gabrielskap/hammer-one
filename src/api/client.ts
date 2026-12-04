import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { HammerApi } from './contract'
import { createMockApi } from './mock'
import { createHttpDemoApi } from './http-demo'
import { expireSession } from '../app/session'

const demoUrl = String(import.meta.env.VITE_HAMMER_DEMO_API_URL ?? '').trim()
export const api: HammerApi = demoUrl ? createHttpDemoApi(demoUrl, fetch, expireSession) : createMockApi(window.localStorage)
export const stateKey = ['workspace'] as const

export function useWorkspace(enabled: boolean) {
  return useQuery({ queryKey: stateKey, queryFn: api.getState, enabled, networkMode: 'always' })
}

export function useDemoMutation<T>(execute: (values: T) => Promise<void>) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: execute,
    networkMode: 'always',
    onSuccess: () => client.invalidateQueries({ queryKey: stateKey }),
  })
}
