import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common'
import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import { activeDate } from '../../src/domain/access'
import { bookArea, bookDefinition, bookResource, projectHoursBook, workspaceBooks, projectBooks } from '../../src/domain/books'
import type { Approval, DemoState, RequestDecision, RequestInput, Settings, WorkRecord, WorkRecordInput } from '../../src/domain/model'
import { requestTarget } from '../../src/domain/requests'
import { canReadWorkRecord, workRecordTarget } from '../../src/domain/work-records'
import { projectTarget } from '../../src/domain/projects'
import { Database } from './database'
import { assignable, audit, requireAccess, requireArea, writeWithAccess, type DirectoryAccess } from './directory'
import { activeProject } from './project-access'
import type { Actor } from './security'

const books = [...workspaceBooks, ...projectBooks.filter(book => book !== projectHoursBook), 'relatorios.metas' as const]

export async function readOperations(db: PoolClient, access: DirectoryAccess, projectPlans: DemoState['projectPlans']) {
  const scope = { users: access.users, org: access.org, projectPlans, settings: access.settings }
  const visibleBooks = books.filter(book => access.settings.enabledAreas.includes(bookArea(book)) &&
    access.hasAction(bookArea(book), 'read') && access.hasAction(bookResource(book), 'read'))
  const { rows } = visibleBooks.length ? await db.query<Omit<WorkRecord, 'updatedAt'> & { updatedAt: Date }>(`
    SELECT id, book, COALESCE(project_id, '') AS "projectId", unit_id AS "scopeUnitId", owner_id AS "ownerId", title, kind,
      reference, COALESCE(to_char(record_date, 'YYYY-MM-DD'), '') AS date, COALESCE(amount::text, '') AS number, status,
      detail, updated_at AS "updatedAt"
    FROM hammer_pilot.work_records WHERE book = ANY($1::text[]) AND (project_id IS NULL OR project_id = ANY($2::text[]))
    ORDER BY updated_at DESC, id
  `, [visibleBooks, projectPlans.map(plan => plan.projectId)]) : { rows: [] }
  const records = rows.filter(row => canReadWorkRecord(scope, access.can, row, 'pilot'))
    .map(row => ({ ...row, updatedAt: row.updatedAt.toISOString() }))
  const writable = visibleBooks.filter(book => access.hasAction(bookResource(book), 'create') || access.hasAction(bookResource(book), 'update'))
  const activeProjects = projectPlans.filter(plan => access.org.some(unit => unit.id === plan.projectId && unit.active))
  const selectable = access.admin || !writable.length ? [] : access.users.filter(owner => owner.active && assignable(access, owner) &&
    writable.some(book => {
      const area = bookArea(book)
      const resource = bookResource(book)
      if (area === 'projetos') return activeProjects.some(project => {
        const target = projectTarget(scope, project.projectId, owner.id)
        return access.can(resource, 'read', target) && (access.can(resource, 'create', target) || access.can(resource, 'update', target))
      })
      const target = workRecordTarget(scope, { projectId: '', ownerId: owner.id })
      return access.can(area, 'read', target) && access.can(resource, 'read', target) &&
        (access.can(resource, 'create', target) || access.can(resource, 'update', target))
    }))

  const seeOwnRequests = access.settings.enabledAreas.includes('solicitacoes') && access.can('solicitacoes', 'read')
  const seeApprovals = access.hasAction('approvals', 'read')
  const { rows: requests } = seeOwnRequests || seeApprovals ?
    await db.query<Omit<Approval, 'reviewedAt'> & { reviewedAt: Date | null }>(`
      SELECT r.id, r.title, r.description, r.owner_id AS "ownerId", r.unit_id AS "organizationId", u.name AS team,
        to_char(r.opened_on, 'YYYY-MM-DD') AS date, r.status, r.reviewed_at AS "reviewedAt"
      FROM hammer_pilot.internal_requests r JOIN hammer_pilot.units u ON u.id = r.unit_id
      WHERE $1::boolean OR r.owner_id = $2
      ORDER BY r.created_at DESC, r.id
    `, [seeApprovals, access.user.id]) : { rows: [] }
  const approvals = requests.filter(row => (seeOwnRequests && row.ownerId === access.user.id) || access.can('approvals', 'read', requestTarget(scope, row)))
    .map(row => ({ ...row, reviewedAt: row.reviewedAt?.toISOString() }))
  const { rows: [seen] } = await db.query<{ at: Date }>('SELECT last_seen AS at FROM hammer_pilot.notification_reads WHERE user_id=$1',
    [access.user.id])
  return { records, approvals, selectable, notificationsSeenAt: seen?.at.toISOString() }
}

@Injectable()
export class OperationsService {
  constructor(private readonly database: Database) {}

  async saveSettings(actor: Actor, settings: Settings) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      requireAccess(access.can('settings', 'read') && access.can('settings', 'update'))
      await db.query('UPDATE hammer_pilot.workspace_settings SET workspace_name=$1,time_zone=$2,enabled_areas=$3 WHERE singleton',
        [settings.workspaceName, settings.timeZone, [...new Set(settings.enabledAreas)]])
      await audit(db, actor, 'settings', 'Configurações atualizadas', settings.workspaceName)
    })
  }

  async saveRecord(actor: Actor, input: WorkRecordInput, id?: string) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      const area = bookArea(input.book)
      if (input.book === projectHoursBook || (area === 'projetos') !== Boolean(input.projectId) || input.date.startsWith('0000')) {
        throw new BadRequestException('Confira o tipo, a data e o projeto do registro.')
      }
      requireAccess(access.settings.enabledAreas.includes(area) && access.hasAction(area, 'read'))
      const resource = bookResource(input.book)
      const project = input.projectId ? await activeProject(db, access, input.projectId) : undefined
      const current = id ? (await db.query<{ ownerId: string; scopeUnitId: string }>(`
        SELECT owner_id AS "ownerId", unit_id AS "scopeUnitId" FROM hammer_pilot.work_records
        WHERE id=$1 AND book=$2 AND project_id IS NOT DISTINCT FROM $3::text FOR UPDATE
      `, [id, input.book, input.projectId || null])).rows[0] : undefined
      if (id && !current) {
        requireAccess(access.admin)
        throw new NotFoundException('Registro não encontrado.')
      }
      const previous = current ? workRecordTarget(accessWithProjects(access), { ...current, projectId: input.projectId }) : undefined
      if (previous) {
        requireArea(access, area, project?.target ?? previous)
        requireAccess(access.can(resource, 'read', previous) && access.can(resource, 'update', previous))
      }
      const ownerId = input.ownerId || current?.ownerId || actor.id
      const owner = access.users.find(user => user.id === ownerId)
      if (!owner || (ownerId !== current?.ownerId && (!owner.active || !assignable(access, owner)))) {
        throw new BadRequestException('Selecione um responsável ativo disponível para sua conta.')
      }
      const scopeUnitId = current && ownerId === current.ownerId ? current.scopeUnitId : owner.organizationId
      const target = workRecordTarget(accessWithProjects(access), { ...input, ownerId, scopeUnitId })
      requireArea(access, area, project?.target ?? target)
      requireAccess(access.can(resource, 'read', target) && access.can(resource, id ? 'update' : 'create', target))
      const recordId = id ?? randomUUID()
      const values = [input.title, input.kind, input.reference, input.date || null,
        bookDefinition(input.book).number ? input.number : null, input.status, input.detail, ownerId, scopeUnitId, recordId]
      if (id) await db.query(`
        UPDATE hammer_pilot.work_records SET title=$1, kind=$2, reference=$3, record_date=$4, amount=$5,
          status=$6, detail=$7, owner_id=$8, unit_id=$9, updated_at=now() WHERE id=$10
      `, values)
      else await db.query(`
        INSERT INTO hammer_pilot.work_records (title,kind,reference,record_date,amount,status,detail,owner_id,unit_id,id,book,project_id)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
      `, [...values, input.book, input.projectId || null])
      await audit(db, actor, 'records', id ? 'Registro atualizado' : 'Registro cadastrado',
        `${bookDefinition(input.book).title} · ${input.title}`, { projectId: input.projectId || undefined, recordId })
    })
  }

  async createRequest(actor: Actor, input: RequestInput) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      requireArea(access, 'solicitacoes')
      requireAccess(access.can('solicitacoes', 'create'))
      const requestId = randomUUID()
      const date = activeDate(access.settings.timeZone)
      await db.query(`
        INSERT INTO hammer_pilot.internal_requests (id,title,description,owner_id,unit_id,opened_on) VALUES ($1,$2,$3,$4,$5,$6)
      `, [requestId, input.title, input.description, actor.id, access.user.organizationId, date])
      await audit(db, actor, 'requests', 'Solicitação enviada', input.title, { requestId })
    })
  }

  async reviewRequest(actor: Actor, requestId: string, decision: RequestDecision) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      const { rows: [request] } = await db.query<Pick<Approval, 'title' | 'ownerId' | 'organizationId' | 'status'>>(`
        SELECT title, owner_id AS "ownerId", unit_id AS "organizationId", status
        FROM hammer_pilot.internal_requests WHERE id=$1 FOR UPDATE
      `, [requestId])
      if (!request) {
        requireAccess(access.admin)
        throw new NotFoundException('Solicitação não encontrada.')
      }
      const target = requestTarget(access, request)
      requireAccess(access.can('approvals', 'read', target) && access.can('approvals', 'approve', target))
      if (request.status !== 'pending') throw new ConflictException('Esta solicitação já foi analisada.')
      await db.query('UPDATE hammer_pilot.internal_requests SET status=$1, reviewed_at=now(), reviewed_by=$2 WHERE id=$3',
        [decision, actor.id, requestId])
      await audit(db, actor, 'approvals', decision === 'approved' ? 'Solicitação aprovada' : 'Solicitação devolvida', request.title, { requestId })
    })
  }

  async markNotifications(actor: Actor, seenThrough: string) {
    await writeWithAccess(this.database.pool, actor, async db => {
      await db.query(`
        INSERT INTO hammer_pilot.notification_reads (user_id,last_seen) VALUES ($1,least($2::timestamptz, now()))
        ON CONFLICT (user_id) DO UPDATE SET last_seen=greatest(hammer_pilot.notification_reads.last_seen, excluded.last_seen)
      `, [actor.id, seenThrough])
    })
  }
}

function accessWithProjects(access: DirectoryAccess) {
  return { org: access.org, users: access.users, projectPlans: [] }
}
