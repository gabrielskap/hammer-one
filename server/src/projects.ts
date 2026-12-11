import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import { orgAncestors } from '../../src/domain/access'
import { projectHoursBook } from '../../src/domain/books'
import { parentTypes, type Activity, type WorkspaceState, type ProjectInput, type ProjectPlan, type ProjectTask, type TaskInput, type TaskStatus, type WorkRecord } from '../../src/domain/model'
import { hundredthsOfHour, type ProjectHoursInput } from '../../src/domain/project-hours'
import { draftProjectTarget, projectTarget, projectTaskResource, taskStatuses } from '../../src/domain/projects'
import { Database, transaction } from './database'
import { assignable, audit, authorize, readDirectory, requireAccess, requireSession, writeWithAccess, type DirectoryAccess } from './directory'
import { readImports } from './imports'
import { readOperations } from './operations'
import { readCompanyProfile, readLgpdPrompt } from './settings-modules'
import { dailyHoursLimit, hoursRecordStatus, type HoursReviewStatus } from '../../src/domain/billing'
import { requireCurrentVersion } from './concurrency'
import { activeProject } from './project-access'
import type { Actor } from './security'

async function hasHoursTaskLinks(db: PoolClient) {
  const { rows: [result] } = await db.query<{ enabled: boolean }>(`
    SELECT to_regclass('hammer_one.project_hours_task_links') IS NOT NULL AS enabled
  `)
  return result.enabled
}

@Injectable()
export class ProjectsService {
  constructor(private readonly database: Database) {}

  async workspace(actor: Actor): Promise<{ userId: string; state: WorkspaceState }> {
    return transaction(this.database.pool, async db => {
      await requireSession(db, actor)
      const access = authorize(await readDirectory(db), actor)
      const { rows: plans } = await db.query<ProjectPlan>(`
        SELECT project_id AS "projectId", COALESCE(owner_id, '') AS "ownerId", COALESCE(to_char(starts_on, 'YYYY-MM-DD'), '') AS "startsOn",
          COALESCE(to_char(due_on, 'YYYY-MM-DD'), '') AS "dueOn", description
        FROM hammer_one.projects
      `)
      const targetState = { org: access.org, projectPlans: plans }
      const projectPlans = plans.filter(plan => access.can('projetos', 'read', projectTarget(targetState, plan.projectId, plan.ownerId)))
      const projectIds = new Set(projectPlans.map(plan => plan.projectId))
      const { rows: tasks } = await db.query<ProjectTask>(`
        SELECT id, project_id AS "projectId", title, description, COALESCE(assignee_id, '') AS "assigneeId",
          COALESCE(to_char(due_on, 'YYYY-MM-DD'), '') AS "dueOn", status
        FROM hammer_one.tasks WHERE project_id = ANY($1::text[]) AND archived_at IS NULL ORDER BY id
      `, [[...projectIds]])
      const projectTasks = tasks.filter(task => access.can(projectTaskResource, 'read', projectTarget(targetState, task.projectId, task.assigneeId)))
      const hours = access.hasAction(projectHoursBook, 'read') && projectIds.size ? (await db.query<
        Omit<WorkRecord, 'book' | 'status' | 'reference' | 'updatedAt'> & { updatedAt: Date; review: HoursReviewStatus }
      >(`
        SELECT id, project_id AS "projectId", owner_id AS "ownerId", title, kind, to_char(worked_on, 'YYYY-MM-DD') AS date,
          (duration_hundredths::numeric / 100)::numeric(4,2)::text AS number, detail, updated_at AS "updatedAt", review_status AS review
        FROM hammer_one.project_hours WHERE project_id = ANY($1::text[]) AND archived_at IS NULL ORDER BY worked_on DESC, updated_at DESC, id
      `, [[...projectIds]])).rows : []
      const visibleHours = hours.filter(row => access.can(projectHoursBook, 'read', projectTarget(targetState, row.projectId, row.ownerId)))
      const projectHoursTaskLinks = access.hasAction(projectHoursBook, 'read') && projectIds.size > 0 && await hasHoursTaskLinks(db)
      const { rows: links } = projectHoursTaskLinks && visibleHours.length ? await db.query<{ hoursId: string; taskId: string }>(`
        SELECT hours_id AS "hoursId", task_id AS "taskId" FROM hammer_one.project_hours_task_links WHERE hours_id = ANY($1::text[])
      `, [visibleHours.map(row => row.id)]) : { rows: [] }
      const taskLinks = new Map(links.map(link => [link.hoursId, link.taskId]))
      const visibleTaskIds = new Set(projectTasks.map(task => task.id))
      const workRecords: WorkRecord[] = visibleHours.map(({ review, ...row }) => {
        const linkedTaskId = taskLinks.get(row.id)
        const taskId = linkedTaskId && visibleTaskIds.has(linkedTaskId) ? linkedTaskId : undefined
        return { ...row, book: projectHoursBook, reference: '', status: hoursRecordStatus[review], updatedAt: row.updatedAt.toISOString(),
          taskId, taskLinkRestricted: Boolean(linkedTaskId && !taskId) }
      })
      const { records, approvals, selectable, notificationsSeenAt } = await readOperations(db, access, projectPlans)
      const imports = await readImports(db, access)
      const companyProfile = await readCompanyProfile(db)
      const lgpdPrompt = await readLgpdPrompt(db, access)

      const ownChain = orgAncestors(access.user.organizationId, access.org)
      const assignableUsers = access.users.filter(user => user.active && assignable(access, user))
      const possibleOwners = ['', ...assignableUsers.map(user => user.id)]
      const mayCreateOrEdit = access.hasAction('projetos', 'create') || access.hasAction('projetos', 'update')
      const unitIds = new Set(ownChain.map(unit => unit.id))
      for (const unitId of [...records.map(record => record.scopeUnitId), ...approvals.map(request => request.organizationId),
        ...selectable.map(owner => owner.organizationId)]) {
        if (unitId) for (const node of orgAncestors(unitId, access.org)) unitIds.add(node.id)
      }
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
      const accountIds = new Set([actor.id, ...projectPlans.map(plan => plan.ownerId), ...projectTasks.map(task => task.assigneeId),
        ...[...workRecords, ...records, ...approvals].map(row => row.ownerId),
        ...(canAssign ? assignableUsers.map(user => user.id) : []), ...selectable.map(owner => owner.id)])
      const newOwners = new Set([...(canAssign ? assignableUsers : []), ...selectable].map(owner => owner.id))
      const users = access.admin ? access.users : access.users.filter(user => accountIds.has(user.id)).map(({ identity, ...user }) =>
        user.id === actor.id ? user : {
          ...user, email: 'conta.restrita@hammer-one.invalid', organizationId: unitIds.has(user.organizationId) ? user.organizationId : '', profileIds: ['reference'],
          active: newOwners.has(user.id),
        })
      const activity = access.can('audit', 'read') ? (await db.query<Omit<Activity, 'at'> & { at: Date }>(`
        SELECT e.id::text, e.title, e.detail || ' · ' || u.name AS detail, e.category, e.at
        FROM hammer_one.audit_events e JOIN hammer_one.users u ON e.actor_id = u.id ORDER BY e.id DESC LIMIT 200
      `)).rows.map(event => ({ ...event, at: event.at.toISOString() })) : []
      return {
        userId: actor.id,
        state: {
          version: 4, users, profiles: access.admin ? access.profiles : access.assignedProfiles, org, approvals,
          settings: access.settings, companyProfile, lgpdPrompt,
          activity, projectPlans, projectTasks, projectHoursTaskLinks, workRecords: [...workRecords, ...records], notificationsSeenAt, ...imports,
        },
      }
    }, true)
  }

  private activeAssignee(access: DirectoryAccess, id: string, previous?: string | null) {
    if (!id || id === previous) return
    const user = access.users.find(item => item.id === id && item.active)
    if (!user || !assignable(access, user)) throw new BadRequestException('Selecione um responsável ativo disponível para sua conta.')
  }

  async saveProject(actor: Actor, input: ProjectInput, id?: string) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      const current = id ? await activeProject(db, access, id) : undefined
      if (current) requireAccess(access.can('projetos', 'update', current.target))
      else requireAccess(access.hasAction('projetos', 'create'))
      const parent = access.org.find(item => item.id === input.parentId && item.active)
      if (!parent || !parentTypes.project.includes(parent.type)) throw new BadRequestException('Selecione uma unidade superior ativa.')
      const projectId = id ?? randomUUID()
      const target = draftProjectTarget(projectId, parent.id, access.org, input.ownerId)
      requireAccess(access.can('projetos', 'read', target) && access.can('projetos', id ? 'update' : 'create', target))
      this.activeAssignee(access, input.ownerId, current?.ownerId)
      if (id) await db.query('UPDATE hammer_one.units SET name = $1, code = $2, parent_id = $3 WHERE id = $4',
        [input.name, input.code, input.parentId, projectId])
      else await db.query('INSERT INTO hammer_one.units (id, name, code, type, parent_id) VALUES ($1,$2,$3,\'project\',$4)',
        [projectId, input.name, input.code, input.parentId])
      await db.query(`
        INSERT INTO hammer_one.projects (project_id, owner_id, starts_on, due_on, description)
        VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (project_id) DO UPDATE SET owner_id = EXCLUDED.owner_id, starts_on = EXCLUDED.starts_on,
          due_on = EXCLUDED.due_on, description = EXCLUDED.description
      `, [projectId, input.ownerId || null, input.startsOn || null, input.dueOn || null, input.description])
      await audit(db, actor, 'projects', id ? 'Projeto atualizado' : 'Projeto cadastrado', input.name, { projectId })
    })
  }

  private async currentTask(db: PoolClient, access: DirectoryAccess, projectId: string, id: string) {
    const result = await db.query<{ title: string; status: TaskStatus; assigneeId: string | null }>(
      'SELECT title, status, assignee_id AS "assigneeId" FROM hammer_one.tasks WHERE id = $1 AND project_id = $2 AND archived_at IS NULL FOR UPDATE',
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
      const project = await activeProject(db, access, projectId)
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
        UPDATE hammer_one.tasks SET title = $1, description = $2, assignee_id = $3, due_on = $4, status = $5, updated_at = now()
        WHERE id = $6 AND project_id = $7
      `, [...data, taskId, projectId])
      else await db.query(`
        INSERT INTO hammer_one.tasks (title, description, assignee_id, due_on, status, id, project_id) VALUES ($1,$2,$3,$4,$5,$6,$7)
      `, [...data, taskId, projectId])
      const title = input.status === 'done' && current?.status !== 'done' ? 'Tarefa concluída' : id ? 'Tarefa atualizada' : 'Tarefa cadastrada'
      const changes = current && current.status !== input.status ?
        [{ field: 'Situação', before: taskStatuses[current.status], after: taskStatuses[input.status] }] : undefined
      await audit(db, actor, 'tasks', title, `${input.title} · ${project.name}`, { projectId, taskId }, { changes })
    })
  }

  async moveTask(actor: Actor, projectId: string, id: string, status: TaskStatus) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      const project = await activeProject(db, access, projectId)
      const task = await this.currentTask(db, access, projectId, id)
      const taskTarget = { ...project.target, owner: task.assigneeId ?? undefined }
      requireAccess(access.can(projectTaskResource, 'read', taskTarget) && access.can(projectTaskResource, 'update', taskTarget))
      if (task.status === status) return
      await db.query('UPDATE hammer_one.tasks SET status = $1, updated_at = now() WHERE id = $2 AND project_id = $3', [status, id, projectId])
      await audit(db, actor, 'tasks', status === 'done' ? 'Tarefa concluída' : 'Situação da tarefa atualizada',
        `${task.title} · ${project.name}`, { projectId, taskId: id },
        { changes: [{ field: 'Situação', before: taskStatuses[task.status], after: taskStatuses[status] }] })
    })
  }

  private async currentHours(db: PoolClient, access: DirectoryAccess, projectId: string, id: string) {
    const { rows: [current] } = await db.query<{ ownerId: string; title: string; updatedAt: Date }>(`
      SELECT owner_id AS "ownerId", title, updated_at AS "updatedAt" FROM hammer_one.project_hours
      WHERE id = $1 AND project_id = $2 AND archived_at IS NULL FOR UPDATE
    `, [id, projectId])
    if (!current) {
      requireAccess(access.admin)
      throw new NotFoundException('Apontamento não encontrado neste projeto.')
    }
    return current
  }

  async archiveTask(actor: Actor, projectId: string, id: string) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      const project = await activeProject(db, access, projectId)
      const task = await this.currentTask(db, access, projectId, id)
      const target = { ...project.target, owner: task.assigneeId ?? undefined }
      requireAccess(access.can(projectTaskResource, 'read', target) && access.can(projectTaskResource, 'update', target))
      await db.query('UPDATE hammer_one.tasks SET archived_at = now(), updated_at = now() WHERE id = $1 AND project_id = $2', [id, projectId])
      await audit(db, actor, 'tasks', 'Tarefa arquivada', `${task.title} · ${project.name}`, { projectId, taskId: id })
    })
  }

  async archiveHours(actor: Actor, projectId: string, id: string) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      const project = await activeProject(db, access, projectId)
      const current = await this.currentHours(db, access, projectId, id)
      const target = { ...project.target, owner: current.ownerId }
      requireAccess(access.can(projectHoursBook, 'read', target) && access.can(projectHoursBook, 'update', target))
      await db.query('UPDATE hammer_one.project_hours SET archived_at = now(), updated_at = now() WHERE id = $1 AND project_id = $2',
        [id, projectId])
      await audit(db, actor, 'hours', 'Apontamento arquivado', `${current.title} · ${project.name}`, { projectId, hoursId: id })
    })
  }

  async saveHours(actor: Actor, projectId: string, input: ProjectHoursInput, id?: string, expectedUpdatedAt?: string) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      const project = await activeProject(db, access, projectId)
      const current = id ? await this.currentHours(db, access, projectId, id) : undefined
      if (current) requireCurrentVersion(current.updatedAt, expectedUpdatedAt)
      const ownerId = current?.ownerId ?? actor.id
      const target = { ...project.target, owner: ownerId }
      requireAccess(access.can(projectHoursBook, 'read', target) && access.can(projectHoursBook, id ? 'update' : 'create', target))
      if (input.taskId !== undefined && !(await hasHoursTaskLinks(db))) {
        throw new BadRequestException('O vínculo com tarefas ainda não está disponível neste ambiente.')
      }
      if (input.taskId) {
        const task = await this.currentTask(db, access, projectId, input.taskId)
        requireAccess(access.can(projectTaskResource, 'read', { ...project.target, owner: task.assigneeId ?? undefined }))
      }

      const hoursId = id ?? randomUUID()
      const duration = hundredthsOfHour(input.number)
      const { rows: [day] } = await db.query<{ total: number }>(`
        SELECT COALESCE(SUM(duration_hundredths), 0)::int AS total FROM hammer_one.project_hours
        WHERE owner_id = $1 AND worked_on = $2 AND archived_at IS NULL AND review_status <> 'returned' AND id <> $3
      `, [ownerId, input.date, hoursId])
      if (day.total + duration > dailyHoursLimit * 100) {
        throw new BadRequestException(`O total do dia passaria de ${dailyHoursLimit} horas somando todos os projetos.`)
      }
      const fields = [input.title, input.kind, input.date, duration, input.detail, hoursId, projectId]
      // Uma correção volta para análise: a aprovação anterior valia para os dados anteriores.
      if (id) await db.query(`
        UPDATE hammer_one.project_hours SET title=$1, kind=$2, worked_on=$3, duration_hundredths=$4, detail=$5, updated_at=now(),
          review_status='pending', reviewed_by=NULL, reviewed_at=NULL
        WHERE id=$6 AND project_id=$7
      `, fields)
      else await db.query(`
        INSERT INTO hammer_one.project_hours (title,kind,worked_on,duration_hundredths,detail,id,project_id,owner_id)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
      `, [...fields, ownerId])
      if (input.taskId) await db.query(`
        INSERT INTO hammer_one.project_hours_task_links (hours_id, task_id) VALUES ($1, $2)
        ON CONFLICT (hours_id) DO UPDATE SET task_id = EXCLUDED.task_id
      `, [hoursId, input.taskId])
      else if (id && input.taskId === '') await db.query('DELETE FROM hammer_one.project_hours_task_links WHERE hours_id = $1', [hoursId])
      await audit(db, actor, 'hours', id ? 'Apontamento atualizado' : 'Horas registradas',
        `${input.title} · ${project.name}`, { projectId, hoursId })
    })
  }
}
