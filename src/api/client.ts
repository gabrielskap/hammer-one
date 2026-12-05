import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { HammerApi } from './contract'
import { createMockApi } from './mock'
import { ApiIssue, createHttpDemoApi } from './http-demo'
import { pilotWorkspaceApi } from './pilot-client'
import { expireSession } from '../app/session'

const demoUrl = String(import.meta.env.VITE_HAMMER_DEMO_API_URL ?? '').trim()
export const pilotMode = import.meta.env.VITE_HAMMER_PILOT === '1'
export const api: HammerApi = pilotMode ? pilotWorkspaceApi : demoUrl ? createHttpDemoApi(demoUrl, fetch, expireSession) : createMockApi(window.localStorage)
export const stateKey = ['workspace'] as const

export function useWorkspace(enabled: boolean) {
  return useQuery({ queryKey: stateKey, queryFn: api.getState, enabled, networkMode: 'always' })
}

export function useDemoMutation<T, Result = void>(execute: (values: T) => Promise<Result>) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: execute,
    networkMode: 'always',
    onSuccess: () => client.invalidateQueries({ queryKey: stateKey }),
    onError: error => {
      if (pilotMode && error instanceof ApiIssue && error.kind === 'session') return client.invalidateQueries({ queryKey: stateKey })
    },
  })
}
