import { describe, expect, it } from 'vitest'
import { portfolioMetrics, portfolioProjects, projectDeadline } from './portfolioModel'
import { seed } from '../../test/fixtures'

describe('portfólio de projetos', () => {
  it('distingue entregas vencidas, próximas, futuras e sem data no fuso do workspace', () => {
    const today = '2026-12-11'
    expect(projectDeadline('2026-12-06', today, true).key).toBe('overdue')
    expect(projectDeadline('2026-12-11', today, true).label).toBe('Vence hoje')
    expect(projectDeadline('2026-12-18', today, true).key).toBe('soon')
    expect(projectDeadline('2026-12-19', today, true).key).toBe('onTime')
    expect(projectDeadline('', today, true).label).toBe('Entrega a definir')
    expect(projectDeadline('2026-12-06', today, false).key).toBe('closed')
  })

  it('calcula o andamento com tarefas visíveis e exclui projetos arquivados da saúde operacional', () => {
    const source = structuredClone(seed)
    const project = source.org.find(unit => unit.type === 'project')!
    const example = source.projectTasks.find(task => task.projectId === project.id)!
    source.org = source.org.filter(unit => unit.type !== 'project' || unit.id === project.id)
    source.projectTasks = Array.from({ length: 6 }, (_, index) => ({ ...example, id: `task-${index}`, status: index ? 'todo' : 'done' }))
    source.projectPlans = source.projectPlans.map(plan => ({ ...plan, dueOn: '2026-12-06' }))
    const rows = portfolioProjects({ state: source, can: () => true }, '2026-12-11')
    expect(rows[0].progress).toMatchObject({ done: 1, total: 6, percent: 17 })
    expect(portfolioMetrics(rows)).toMatchObject({ active: 1, done: 1, tasks: 6, overdue: 1, onTime: 0 })
    const scoped = portfolioProjects({ state: source, can: resource => resource !== 'projetos.tarefas' }, '2026-12-11')
    expect(scoped[0]).toMatchObject({ canReadTasks: false, status: 'active', tasks: [] })
    expect(portfolioMetrics(scoped).done).toBe(0)
    expect(portfolioProjects({ state: source, can: () => false }, '2026-12-11')).toEqual([])
    project.active = false
    expect(portfolioMetrics(portfolioProjects({ state: source, can: () => true }, '2026-12-11'))).toMatchObject({ active: 0, overdue: 0, tasks: 0 })
  })
})
