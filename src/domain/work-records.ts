import { orgAttributes } from './access'
import type { Attributes } from './access'
import { bookArea, bookDefinition, bookResource, type BookId } from './books'
import type { DemoState, WorkRecordInput } from './model'
import { projectTarget } from './projects'

type Can = (resource: string, action: 'read' | 'update', target?: Attributes) => boolean

export function canReadProjectBook(state: Pick<DemoState, 'org' | 'users' | 'projectPlans'>, can: Can, projectId: string, book: BookId) {
  return ['', ...state.users.map(user => user.id)].some(owner => can(book, 'read', projectTarget(state, projectId, owner)))
}

export function workRecordTarget(state: Pick<DemoState, 'org' | 'users' | 'projectPlans'>, input: Pick<WorkRecordInput, 'ownerId' | 'projectId'> & { scopeUnitId?: string }): Attributes {
  if (input.projectId) return projectTarget(state, input.projectId, input.ownerId)
  const owner = state.users.find(user => user.id === input.ownerId)
  return { ...orgAttributes(input.scopeUnitId ?? owner?.organizationId ?? '', state.org), owner: input.ownerId || undefined }
}

export function canReadWorkRecord(state: Pick<DemoState, 'settings' | 'org' | 'users' | 'projectPlans'>,
  can: Can, input: WorkRecordInput & { scopeUnitId?: string }, mode: 'demo' | 'pilot' = 'demo') {
  const target = workRecordTarget(state, input)
  const resource = bookResource(input.book)
  const area = bookArea(input.book)
  const areaTarget = mode === 'pilot' ? (input.projectId ? projectTarget(state, input.projectId) : target) : undefined
  return state.settings.enabledAreas.includes(area) && can(area, 'read', areaTarget) &&
    can(resource, 'read', target) && (!bookDefinition(input.book).publication || input.status === 'tracking' ||
      can(resource, 'update', target))
}
