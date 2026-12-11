import type { WorkspaceContext } from '../../app/context'
import { orgAncestors } from '../../domain/access'
import type { OrgUnit, ProjectPlan, ProjectTask } from '../../domain/model'
import { projectProgress, projectTarget, projectTaskResource } from '../../domain/projects'

export const portfolioStatuses = {
  planned: 'Planejamento', inProgress: 'Em andamento', done: 'Concluído', active: 'Ativo', archived: 'Arquivado',
} as const

const dateFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'UTC' })
export const shortProjectDate = (date: string) => dateFormat.format(new Date(date))
export const portfolioRoute = (operation: string, query: Record<string, string> = {}) =>
  `/setores/projetos?${new URLSearchParams({ operacao: operation, ...query })}`

export function projectDeadline(dueOn: string, today: string, open: boolean) {
  if (!dueOn) return { key: 'undated', label: 'Entrega a definir', tone: 'neutral' } as const
  if (!open) return { key: 'closed', label: 'Entrega prevista', tone: 'neutral' } as const
  const days = (Date.parse(dueOn) - Date.parse(today)) / 86_400_000
  if (days < 0) return { key: 'overdue', label: 'Atrasado', tone: 'danger' } as const
  if (days <= 7) return { key: 'soon', label: days === 0 ? 'Vence hoje' : 'Prazo próximo', tone: 'amber' } as const
  return { key: 'onTime', label: 'No prazo', tone: 'green' } as const
}

export type PortfolioProject = {
  project: OrgUnit; plan?: ProjectPlan; team?: OrgUnit; areas: OrgUnit[]; tasks: ProjectTask[]; canReadTasks: boolean
  status: keyof typeof portfolioStatuses; open: boolean; progress: ReturnType<typeof projectProgress>; deadline: ReturnType<typeof projectDeadline>
}

export function portfolioProjects({ state, can }: Pick<WorkspaceContext, 'state' | 'can'>, today: string): PortfolioProject[] {
  const plans = new Map(state.projectPlans.map(plan => [plan.projectId, plan]))
  const tasksByProject = new Map<string, ProjectTask[]>()
  for (const task of state.projectTasks) {
    if (!can(projectTaskResource, 'read', projectTarget(state, task.projectId, task.assigneeId))) continue
    const rows = tasksByProject.get(task.projectId) ?? []
    rows.push(task)
    tasksByProject.set(task.projectId, rows)
  }

  return state.org.filter(project => project.type === 'project' && can('projetos', 'read', projectTarget(state, project.id))).map(project => {
    const plan = plans.get(project.id)
    const ancestors = orgAncestors(project.parentId, state.org)
    const team = ancestors[0]
    const areas = ancestors.filter(unit => unit.id === team?.id || unit.type !== 'company')
    const tasks = tasksByProject.get(project.id) ?? []
    const canReadTasks = tasks.length > 0 || can(projectTaskResource, 'read', projectTarget(state, project.id, ''))
    const progress = projectProgress(tasks)
    const status = !project.active ? 'archived' : canReadTasks ? progress.status : 'active'
    const open = project.active && status !== 'done'
    return { project, plan, team, areas, tasks, canReadTasks, status, open,
      progress: { ...progress, percent: progress.total ? Math.round(100 * progress.done / progress.total) : 0 },
      deadline: projectDeadline(plan?.dueOn ?? '', today, open) }
  })
}

export function portfolioMetrics(rows: PortfolioProject[]) {
  const open = rows.filter(row => row.open)
  const active = rows.filter(row => row.project.active)
  const done = active.reduce((sum, row) => sum + row.progress.done, 0)
  const tasks = active.reduce((sum, row) => sum + row.progress.total, 0)
  const overdue = open.filter(row => row.deadline.key === 'overdue').length
  const undated = open.filter(row => row.deadline.key === 'undated').length
  const soon = open.filter(row => row.deadline.key === 'soon').length
  return { active: open.length, done, tasks, percent: tasks ? Math.round(100 * done / tasks) : 0,
    onTime: open.length - overdue - undated, overdue, undated, soon }
}
