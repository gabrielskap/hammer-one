import { orgAttributes } from './access'
import type { Approval, DemoState } from './model'

export function requestTarget(state: Pick<DemoState, 'org' | 'users'>, request: Pick<Approval, 'ownerId' | 'organizationId'>) {
  const organizationId = request.organizationId ?? state.users.find(user => user.id === request.ownerId)?.organizationId ?? ''
  return { ...orgAttributes(organizationId, state.org), owner: request.ownerId }
}
