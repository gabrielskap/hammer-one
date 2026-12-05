import { createContext, useContext } from 'react'
import type { DemoState, User } from '../domain/model'
import type { PilotAuthentication } from '../domain/pilot'
import type { Action } from '../domain/catalog'
import type { Attributes } from '../domain/access'
import type { NavItem } from './navigation'
import type { VisibleGroup } from './sectors'

export type WorkspaceContext = {
  mode: 'demo' | 'pilot'
  pilotAuth?: PilotAuthentication
  state: DemoState
  user: User
  links: NavItem[]
  navigation: VisibleGroup[]
  can: (resource: string, action: Action, target?: Attributes) => boolean
}

export const Workspace = createContext<WorkspaceContext | null>(null)

export function useApp() {
  const context = useContext(Workspace)
  if (!context) throw new Error('Esta página precisa estar dentro do ambiente de trabalho.')
  return context
}
