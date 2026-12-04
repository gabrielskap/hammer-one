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

export function canReadWorkRecord(state: DemoState, can: Can, input: WorkRecordInput) {
  const target = workRecordTarget(state, input)
  const resource = bookResource(input.book)
  return state.settings.enabledAreas.includes(bookArea(input.book)) && can(bookArea(input.book), 'read') &&
    can(resource, 'read', target) && (!bookDefinition(input.book).publication || input.status === 'tracking' ||
      can(resource, 'update', target))
}
