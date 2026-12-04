import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import { orgAncestors } from '../../src/domain/access'
import { projectHoursBook } from '../../src/domain/books'
import { parentTypes, type Activity, type DemoState, type ProjectInput, type ProjectPlan, type ProjectTask, type TaskInput, type TaskStatus, type User, type WorkRecord } from '../../src/domain/model'
import { hundredthsOfHour, type ProjectHoursInput } from '../../src/domain/project-hours'
import { draftProjectTarget, projectTarget, projectTaskResource } from '../../src/domain/projects'
import { Database, transaction } from './database'
import { audit, authorize, pilotTimeZone, readDirectory, requireAccess, requireSession, writeWithAccess, type DirectoryAccess } from './directory'
import type { Actor } from './security'

function assignable(access: DirectoryAccess, member: User) {
  return access.admin || orgAncestors(member.organizationId, access.org).some(unit => unit.id === access.user.organizationId)
}

@Injectable()
export class ProjectsService {
  constructor(private readonly database: Database) {}

  async workspace(actor: Actor): Promise<{ userId: string; state: DemoState }> {
    return transaction(this.database.pool, async db => {
      await requireSession(db, actor)
      const access = authorize(await readDirectory(db), actor)
      const { rows: plans } = await db.query<ProjectPlan>(`
        SELECT project_id AS "projectId", COALESCE(owner_id, '') AS "ownerId", COALESCE(to_char(starts_on, 'YYYY-MM-DD'), '') AS "startsOn",
          COALESCE(to_char(due_on, 'YYYY-MM-DD'), '') AS "dueOn", description
        FROM hammer_pilot.projects
      `)
      const targetState = { org: access.org, projectPlans: plans }
      const projectPlans = plans.filter(plan => access.can('projetos', 'read', projectTarget(targetState, plan.projectId, plan.ownerId)))
      const projectIds = new Set(projectPlans.map(plan => plan.projectId))
      const { rows: tasks } = await db.query<ProjectTask>(`
        SELECT id, project_id AS "projectId", title, description, COALESCE(assignee_id, '') AS "assigneeId",
          COALESCE(to_char(due_on, 'YYYY-MM-DD'), '') AS "dueOn", status
        FROM hammer_pilot.tasks WHERE project_id = ANY($1::text[]) ORDER BY id
      `, [[...projectIds]])
      const projectTasks = tasks.filter(task => access.can(projectTaskResource, 'read', projectTarget(targetState, task.projectId, task.assigneeId)))
      const hours = access.hasAction(projectHoursBook, 'read') && projectIds.size ? (await db.query<
        Omit<WorkRecord, 'book' | 'status' | 'reference' | 'updatedAt'> & { updatedAt: Date }
      >(`
        SELECT id, project_id AS "projectId", owner_id AS "ownerId", title, kind, to_char(worked_on, 'YYYY-MM-DD') AS date,
          (duration_hundredths::numeric / 100)::numeric(4,2)::text AS number, detail, updated_at AS "updatedAt"
        FROM hammer_pilot.project_hours WHERE project_id = ANY($1::text[]) ORDER BY worked_on DESC, updated_at DESC, id
      `, [[...projectIds]])).rows : []
      const workRecords: WorkRecord[] = hours.filter(row => access.can(projectHoursBook, 'read', projectTarget(targetState, row.projectId, row.ownerId)))
        .map(row => ({ ...row, book: projectHoursBook, reference: '', status: 'tracking', updatedAt: row.updatedAt.toISOString() }))

      const ownChain = orgAncestors(access.user.organizationId, access.org)
      const assignableUsers = access.users.filter(user => user.active && assignable(access, user))
      const possibleOwners = ['', ...assignableUsers.map(user => user.id)]
      const mayCreateOrEdit = access.hasAction('projetos', 'create') || access.hasAction('projetos', 'update')
      const unitIds = new Set(ownChain.map(unit => unit.id))
      let canAssignProject = false
      for (const projectId of projectIds) for (const node of orgAncestors(projectId, access.org)) unitIds.add(node.id)
      if (!access.admin && mayCreateOrEdit) {
        for (const unit of access.org) {
          if (!unit.active || !parentTypes.project.includes(unit.type)) continue
          const canCreate = possibleOwners.some(owner => {
            const target = draftProjectTarget('', unit.id, access.org, owner)
            return access.can('projetos', 'read', target) && access.can('projetos', 'create', target)
          })
          const canMove = projectPlans.some(plan => {
            const current = projectTarget(targetState, plan.projectId, plan.ownerId)
            return access.can('projetos', 'update', current) && [...possibleOwners, plan.ownerId].some(owner => {
              const target = draftProjectTarget(plan.projectId, unit.id, access.org, owner)
              return access.can('projetos', 'read', target) && access.can('projetos', 'update', target)
            })
          })
          if (canCreate || canMove) {
            canAssignProject = true
            for (const node of orgAncestors(unit.id, access.org)) unitIds.add(node.id)
          }
        }
      }
      const org = access.org.filter(unit => unit.type === 'project' ? projectIds.has(unit.id) : access.admin || unitIds.has(unit.id))
      const canAssign = canAssignProject || projectPlans.some(plan => {
        const target = projectTarget(targetState, plan.projectId, plan.ownerId)
        return possibleOwners.some(owner => {
          const assignment = { ...target, owner: owner || undefined }
          return access.can(projectTaskResource, 'read', assignment) &&
            (access.can(projectTaskResource, 'create', assignment) || access.can(projectTaskResource, 'update', assignment))
        })
      })
      const accountIds = new Set([actor.id, ...projectPlans.map(plan => plan.ownerId), ...projectTasks.map(task => task.assigneeId), ...workRecords.map(row => row.ownerId),
        ...(canAssign ? assignableUsers.map(user => user.id) : [])])
      const users = access.admin ? access.users : access.users.filter(user => accountIds.has(user.id)).map(({ identity, ...user }) =>
        user.id === actor.id ? user : {
          ...user, email: 'conta@piloto.hammer.example', organizationId: '', profileIds: ['reference'],
          active: canAssign && user.active && assignable(access, user),
        })
      const activity = access.can('audit', 'read') ? (await db.query<Omit<Activity, 'at'> & { at: Date }>(`
        SELECT e.id::text, e.title, e.detail || ' · ' || u.name AS detail, e.category, e.at
        FROM hammer_pilot.audit_events e JOIN hammer_pilot.users u ON e.actor_id = u.id ORDER BY e.id DESC LIMIT 200
      `)).rows.map(event => ({ ...event, at: event.at.toISOString() })) : []
      return {
        userId: actor.id,
        state: {
          version: 4, users, profiles: access.admin ? access.profiles : access.assignedProfiles, org, approvals: [],
          settings: { workspaceName: 'Hammer One · Piloto', timeZone: pilotTimeZone, enabledAreas: ['projetos', 'tarefas'] },
          activity, projectPlans, projectTasks, workRecords,
        },
      }
    }, true)
  }

  private async activeProject(db: PoolClient, access: DirectoryAccess, projectId: string) {
    const current = await db.query<{ name: string; active: boolean; ownerId: string | null }>(`
      SELECT u.name, u.active, p.owner_id AS "ownerId"
      FROM hammer_pilot.units u JOIN hammer_pilot.projects p ON p.project_id = u.id
      WHERE u.id = $1 AND u.type = 'project' FOR UPDATE OF u, p
    `, [projectId])
    const row = current.rows[0]
    if (!row) {
      requireAccess(access.admin)
      throw new NotFoundException('Projeto não encontrado.')
    }
    const target = projectTarget({ org: access.org, projectPlans: [] }, projectId, row.ownerId ?? '')
    requireAccess(access.can('projetos', 'read', target))
    if (!row.active) throw new BadRequestException('Projetos arquivados ficam disponíveis para consulta.')
    return { ...row, target }
  }

  private activeAssignee(access: DirectoryAccess, id: string, previous?: string | null) {
    if (!id || id === previous) return
    const user = access.users.find(item => item.id === id && item.active)
    if (!user || !assignable(access, user)) throw new BadRequestException('Selecione um responsável ativo disponível para sua conta.')
  }

  async saveProject(actor: Actor, input: ProjectInput, id?: string) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      const current = id ? await this.activeProject(db, access, id) : undefined
      if (current) requireAccess(access.can('projetos', 'update', current.target))
      else requireAccess(access.hasAction('projetos', 'create'))
      const parent = access.org.find(item => item.id === input.parentId && item.active)
      if (!parent || !parentTypes.project.includes(parent.type)) throw new BadRequestException('Selecione uma unidade superior ativa.')
      const projectId = id ?? randomUUID()
      const target = draftProjectTarget(projectId, parent.id, access.org, input.ownerId)
      requireAccess(access.can('projetos', 'read', target) && access.can('projetos', id ? 'update' : 'create', target))
      this.activeAssignee(access, input.ownerId, current?.ownerId)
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
      await audit(db, actor, 'projects', id ? 'Projeto atualizado' : 'Projeto cadastrado', input.name, { projectId })
    })
  }

  private async currentTask(db: PoolClient, access: DirectoryAccess, projectId: string, id: string) {
    const result = await db.query<{ title: string; status: TaskStatus; assigneeId: string | null }>(
      'SELECT title, status, assignee_id AS "assigneeId" FROM hammer_pilot.tasks WHERE id = $1 AND project_id = $2 FOR UPDATE',
      [id, projectId],
    )
    if (!result.rows[0]) {
      requireAccess(access.admin)
      throw new NotFoundException('Tarefa não encontrada neste projeto.')
    }
    return result.rows[0]
  }

  async saveTask(actor: Actor, projectId: string, input: TaskInput, id?: string) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      const project = await this.activeProject(db, access, projectId)
      const target = project.target
      const current = id ? await this.currentTask(db, access, projectId, id) : undefined
      if (current) {
        const currentTarget = { ...target, owner: current.assigneeId ?? undefined }
        requireAccess(access.can(projectTaskResource, 'read', currentTarget) && access.can(projectTaskResource, 'update', currentTarget))
      }
      const nextTarget = { ...target, owner: input.assigneeId || undefined }
      requireAccess(access.can(projectTaskResource, 'read', nextTarget) && access.can(projectTaskResource, id ? 'update' : 'create', nextTarget))
      this.activeAssignee(access, input.assigneeId, current?.assigneeId)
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
      await audit(db, actor, 'tasks', title, `${input.title} · ${project.name}`, { projectId, taskId })
    })
  }

  async moveTask(actor: Actor, projectId: string, id: string, status: TaskStatus) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      const project = await this.activeProject(db, access, projectId)
      const task = await this.currentTask(db, access, projectId, id)
      const taskTarget = { ...project.target, owner: task.assigneeId ?? undefined }
      requireAccess(access.can(projectTaskResource, 'read', taskTarget) && access.can(projectTaskResource, 'update', taskTarget))
      if (task.status === status) return
      await db.query('UPDATE hammer_pilot.tasks SET status = $1 WHERE id = $2 AND project_id = $3', [status, id, projectId])
      await audit(db, actor, 'tasks', status === 'done' ? 'Tarefa concluída' : 'Situação da tarefa atualizada',
        `${task.title} · ${project.name}`, { projectId, taskId: id })
    })
  }

  async saveHours(actor: Actor, projectId: string, input: ProjectHoursInput, id?: string) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      const project = await this.activeProject(db, access, projectId)
      const current = id ? (await db.query<{ ownerId: string }>(`
        SELECT owner_id AS "ownerId" FROM hammer_pilot.project_hours WHERE id = $1 AND project_id = $2 FOR UPDATE
      `, [id, projectId])).rows[0] : undefined
      if (id && !current) {
        requireAccess(access.admin)
        throw new NotFoundException('Apontamento não encontrado neste projeto.')
      }
      const ownerId = current?.ownerId ?? actor.id
      const target = { ...project.target, owner: ownerId }
      requireAccess(access.can(projectHoursBook, 'read', target) && access.can(projectHoursBook, id ? 'update' : 'create', target))

      const hoursId = id ?? randomUUID()
      const fields = [input.title, input.kind, input.date, hundredthsOfHour(input.number), input.detail, hoursId, projectId]
      if (id) await db.query(`
        UPDATE hammer_pilot.project_hours SET title=$1, kind=$2, worked_on=$3, duration_hundredths=$4, detail=$5, updated_at=now()
        WHERE id=$6 AND project_id=$7
      `, fields)
      else await db.query(`
        INSERT INTO hammer_pilot.project_hours (title,kind,worked_on,duration_hundredths,detail,id,project_id,owner_id)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
      `, [...fields, ownerId])
      await audit(db, actor, 'records', id ? 'Apontamento atualizado' : 'Horas registradas',
        `${input.title} · ${project.name}`, { projectId, hoursId })
    })
  }
}
