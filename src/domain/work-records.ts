import { orgAttributes } from './access'
import type { Attributes } from './access'
import { bookArea, bookDefinition, bookResource } from './books'
import type { DemoState, WorkRecordInput } from './model'
import { projectTarget } from './projects'

type Can = (resource: string, action: 'read' | 'update', target?: Attributes) => boolean

export function workRecordTarget(state: DemoState, input: Pick<WorkRecordInput, 'ownerId' | 'projectId'>): Attributes {
  if (input.projectId) return projectTarget(state, input.projectId, input.ownerId)
  const owner = state.users.find(user => user.id === input.ownerId)
  return { ...orgAttributes(owner?.organizationId ?? '', state.org), owner: owner?.id }
}

export function canReadWorkRecord(state: DemoState, can: Can, input: WorkRecordInput, mode: 'demo' | 'pilot' = 'demo') {
  const target = workRecordTarget(state, input)
  const resource = bookResource(input.book)
  const area = bookArea(input.book)
  const areaTarget = mode === 'pilot' && input.projectId ? projectTarget(state, input.projectId) : undefined
  return state.settings.enabledAreas.includes(area) && can(area, 'read', areaTarget) &&
    can(resource, 'read', target) && (!bookDefinition(input.book).publication || input.status === 'tracking' ||
      can(resource, 'update', target))
}
