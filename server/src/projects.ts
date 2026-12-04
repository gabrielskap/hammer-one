import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common'
import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import { parentTypes, type Activity, type DemoState, type OrgUnit, type Profile, type ProjectInput, type ProjectPlan, type ProjectTask, type TaskInput, type TaskStatus, type User } from '../../src/domain/model'
import { Database, transaction } from './database'
import type { Actor } from './security'

type AccountRow = { id: string; name: string; email: string; organizationId: string; role: Actor['role']; active: boolean }
const profile = (role: Actor['role']): Profile => {
  const admin = role === 'admin'
  const projectActions = admin ? ['read', 'create', 'update'] as const : ['read'] as const
  return {
    id: role, name: admin ? 'Administração do piloto' : 'Consulta da unidade',
    description: admin ? 'Cadastra projetos e movimenta tarefas.' : 'Consulta os projetos da sua unidade.',
    active: true,
    grants: [
      { resource: 'dashboard', actions: ['read'], scope: [], expiresOn: '' },
      { resource: 'projetos', actions: [...projectActions], scope: [], expiresOn: '' },
      { resource: 'projetos.tarefas', actions: [...projectActions], scope: [], expiresOn: '' },
      { resource: 'tarefas', actions: ['read'], scope: [], expiresOn: '' },
      ...(admin ? [
        { resource: 'organization', actions: ['read' as const], scope: [], expiresOn: '' },
        { resource: 'audit', actions: ['read' as const], scope: [], expiresOn: '' },
      ] : []),
    ],
  }
}

const visibleTree = `
  WITH RECURSIVE permitted(id) AS (
    SELECT id FROM hammer_pilot.units WHERE $1::text = 'admin' OR id = $2
    UNION
    SELECT u.id FROM hammer_pilot.units u JOIN permitted p ON u.parent_id = p.id
  ), visible(id) AS (
    SELECT id FROM permitted
    UNION
    SELECT u.parent_id FROM hammer_pilot.units u JOIN visible v ON u.id = v.id WHERE u.parent_id IS NOT NULL
  )
`

@Injectable()
export class ProjectsService {
  constructor(private readonly database: Database) {}

  async workspace(actor: Actor): Promise<{ userId: string; state: DemoState }> {
    return transaction(this.database.pool, async db => {
      const { rows: org } = await db.query<OrgUnit>(`
        ${visibleTree}
        SELECT id, name, code, type, COALESCE(parent_id, '') AS "parentId", active
        FROM hammer_pilot.units WHERE id IN (SELECT id FROM visible)
        ORDER BY id
      `, [actor.role, actor.unitId])
      const projectIds = org.filter(unit => unit.type === 'project').map(unit => unit.id)
      const { rows: projectPlans } = await db.query<ProjectPlan>(`
        SELECT project_id AS "projectId", COALESCE(owner_id, '') AS "ownerId", COALESCE(to_char(starts_on, 'YYYY-MM-DD'), '') AS "startsOn",
          COALESCE(to_char(due_on, 'YYYY-MM-DD'), '') AS "dueOn", description
        FROM hammer_pilot.projects WHERE project_id = ANY($1::text[])
      `, [projectIds])
      const { rows: projectTasks } = await db.query<ProjectTask>(`
        SELECT id, project_id AS "projectId", title, description, COALESCE(assignee_id, '') AS "assigneeId",
          COALESCE(to_char(due_on, 'YYYY-MM-DD'), '') AS "dueOn", status
        FROM hammer_pilot.tasks WHERE project_id = ANY($1::text[]) ORDER BY id
      `, [projectIds])
      const accountIds = [actor.id, ...projectPlans.map(plan => plan.ownerId), ...projectTasks.map(task => task.assigneeId)].filter(Boolean)
      const { rows: accounts } = await db.query<AccountRow>(`
        SELECT id, name, email, unit_id AS "organizationId", role, active FROM hammer_pilot.users
        WHERE $1::text = 'admin' OR id = ANY($2::text[]) ORDER BY name
      `, [actor.role, accountIds])
      const users: User[] = accounts.map(account => ({
        id: account.id, name: account.name, email: account.email, active: account.active,
        organizationId: org.some(unit => unit.id === account.organizationId) ? account.organizationId : '',
        profileIds: [account.role],
      }))
      const activity = actor.role === 'admin' ? (await db.query<Omit<Activity, 'at'> & { at: Date }>(`
        SELECT e.id::text, e.title, e.detail || ' · ' || u.name AS detail, e.category, e.at
        FROM hammer_pilot.audit_events e JOIN hammer_pilot.users u ON e.actor_id = u.id ORDER BY e.id DESC LIMIT 200
      `)).rows.map(event => ({ ...event, at: event.at.toISOString() })) : []
      return {
        userId: actor.id,
        state: {
          version: 4, users, profiles: [profile(actor.role)], org, approvals: [],
          settings: { workspaceName: 'Hammer One · Piloto', timeZone: 'America/Sao_Paulo', enabledAreas: ['projetos', 'tarefas'] },
          activity, projectPlans, projectTasks, workRecords: [],
        },
      }
    }, true)
  }

  private async edit<T>(actor: Actor, work: (db: PoolClient) => Promise<T>) {
    if (actor.role !== 'admin') throw new ForbiddenException('A conta tem acesso somente de consulta.')
    try {
      return await transaction(this.database.pool, async db => {
        const account = await db.query('SELECT id FROM hammer_pilot.users WHERE id = $1 AND active AND role = \'admin\' FOR SHARE', [actor.id])
        if (!account.rowCount) throw new ForbiddenException('A conta não pode alterar o piloto.')
        return work(db)
      })
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === '23505') {
        throw new ConflictException('Já existe um registro com este código.')
      }
      throw error
    }
  }

  private async activeProject(db: PoolClient, projectId: string) {
    const current = await db.query<{ name: string; active: boolean; ownerId: string | null }>(`
      SELECT u.name, u.active, p.owner_id AS "ownerId"
      FROM hammer_pilot.units u JOIN hammer_pilot.projects p ON p.project_id = u.id
      WHERE u.id = $1 AND u.type = 'project' FOR UPDATE OF u, p
    `, [projectId])
    const row = current.rows[0]
    if (!row) throw new NotFoundException('Projeto não encontrado.')
    if (!row.active) throw new BadRequestException('Projetos arquivados ficam disponíveis para consulta.')
    return row
  }

  private async activeAssignee(db: PoolClient, id: string, previous?: string | null) {
    if (!id || id === previous) return
    const found = await db.query('SELECT id FROM hammer_pilot.users WHERE id = $1 AND active FOR SHARE', [id])
    if (!found.rowCount) throw new BadRequestException('Selecione um responsável ativo.')
  }

  private async audit(db: PoolClient, actor: Actor, projectId: string, category: 'projects' | 'tasks', title: string, detail: string, taskId?: string) {
    await db.query(`
      INSERT INTO hammer_pilot.audit_events (actor_id, project_id, task_id, category, title, detail)
      VALUES ($1, $2, $3, $4, $5, $6)
    `, [actor.id, projectId, taskId ?? null, category, title, detail])
  }

  async saveProject(actor: Actor, input: ProjectInput, id?: string) {
    await this.edit(actor, async db => {
      const current = id ? await this.activeProject(db, id) : undefined
      const parent = (await db.query<{ type: OrgUnit['type'] }>('SELECT type FROM hammer_pilot.units WHERE id = $1 AND active FOR SHARE', [input.parentId])).rows[0]
      if (!parent || !parentTypes.project.includes(parent.type)) throw new BadRequestException('Selecione uma unidade superior ativa.')
      await this.activeAssignee(db, input.ownerId, current?.ownerId)
      const projectId = id ?? randomUUID()
      if (id) await db.query('UPDATE hammer_pilot.units SET name = $1, code = $2, parent_id = $3 WHERE id = $4',
        [input.name, input.code, input.parentId, projectId])
      else await db.query('INSERT INTO hammer_pilot.units (id, name, code, type, parent_id) VALUES ($1,$2,$3,\'project\',$4)',
        [projectId, input.name, input.code, input.parentId])
      await db.query(`
        INSERT INTO hammer_pilot.projects (project_id, owner_id, starts_on, due_on, description)
        VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (project_id) DO UPDATE SET owner_id = EXCLUDED.owner_id, starts_on = EXCLUDED.starts_on,
          due_on = EXCLUDED.due_on, description = EXCLUDED.description
      `, [projectId, input.ownerId || null, input.startsOn || null, input.dueOn || null, input.description])
      await this.audit(db, actor, projectId, 'projects', id ? 'Projeto atualizado' : 'Projeto cadastrado', input.name)
    })
  }

  private async currentTask(db: PoolClient, projectId: string, id: string) {
    const result = await db.query<{ title: string; status: TaskStatus; assigneeId: string | null }>(
      'SELECT title, status, assignee_id AS "assigneeId" FROM hammer_pilot.tasks WHERE id = $1 AND project_id = $2 FOR UPDATE',
      [id, projectId],
    )
    if (!result.rows[0]) throw new NotFoundException('Tarefa não encontrada neste projeto.')
    return result.rows[0]
  }

  async saveTask(actor: Actor, projectId: string, input: TaskInput, id?: string) {
    await this.edit(actor, async db => {
      const project = await this.activeProject(db, projectId)
      const current = id ? await this.currentTask(db, projectId, id) : undefined
      await this.activeAssignee(db, input.assigneeId, current?.assigneeId)
      const taskId = id ?? randomUUID()
      const data = [input.title, input.description, input.assigneeId || null, input.dueOn || null, input.status]
      if (id) await db.query(`
        UPDATE hammer_pilot.tasks SET title = $1, description = $2, assignee_id = $3, due_on = $4, status = $5
        WHERE id = $6 AND project_id = $7
      `, [...data, taskId, projectId])
      else await db.query(`
        INSERT INTO hammer_pilot.tasks (title, description, assignee_id, due_on, status, id, project_id) VALUES ($1,$2,$3,$4,$5,$6,$7)
      `, [...data, taskId, projectId])
      const title = input.status === 'done' && current?.status !== 'done' ? 'Tarefa concluída' : id ? 'Tarefa atualizada' : 'Tarefa cadastrada'
      await this.audit(db, actor, projectId, 'tasks', title, `${input.title} · ${project.name}`, taskId)
    })
  }

  async moveTask(actor: Actor, projectId: string, id: string, status: TaskStatus) {
    await this.edit(actor, async db => {
      const project = await this.activeProject(db, projectId)
      const task = await this.currentTask(db, projectId, id)
      if (task.status === status) return
      await db.query('UPDATE hammer_pilot.tasks SET status = $1 WHERE id = $2 AND project_id = $3', [status, id, projectId])
      await this.audit(db, actor, projectId, 'tasks', status === 'done' ? 'Tarefa concluída' : 'Situação da tarefa atualizada',
        `${task.title} · ${project.name}`, id)
    })
  }
}
