import { orgAttributes } from './access'
import type { Attributes } from './access'
import type { WorkspaceState, OrgUnit, ProjectTask, TaskStatus } from './model'

export const projectTaskResource = 'projetos.tarefas'
export const taskStatuses = { todo: 'A fazer', inProgress: 'Em andamento', done: 'Concluída' } as const satisfies Record<TaskStatus, string>

export function projectTarget(state: Pick<WorkspaceState, 'org' | 'projectPlans'>, projectId: string, ownerId?: string): Attributes {
  const owner = ownerId ?? state.projectPlans.find(plan => plan.projectId === projectId)?.ownerId
  return { ...orgAttributes(projectId, state.org), owner: owner || undefined }
}

export function draftProjectTarget(id: string, parentId: string, org: OrgUnit[], ownerId: string): Attributes {
  const parent = orgAttributes(parentId, org)
  return { ...parent, project: id || undefined, unit: id || parent.unit, unitPath: id ? [id, ...(parent.unitPath ?? [])] : parent.unitPath,
    owner: ownerId || undefined }
}

export function projectProgress(tasks: readonly Pick<ProjectTask, 'status'>[]) {
  const total = tasks.length
  const done = tasks.filter(task => task.status === 'done').length
  const status: 'planned' | 'inProgress' | 'done' = total > 0 && done === total
    ? 'done' : tasks.some(task => task.status !== 'todo') ? 'inProgress' : 'planned'
  return { total, done, percent: total ? Math.floor(100 * done / total) : 0, status }
}
