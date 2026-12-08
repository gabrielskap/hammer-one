import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common'
import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import {
  billingModes, measurementCents, projectMargin, toCents, type BillingTerms, type CostRate, type HoursReviewStatus, type ProjectFinance,
} from '../../src/domain/billing'
import { projectTarget } from '../../src/domain/projects'
import { Database, transaction } from './database'
import { audit, authorize, readDirectory, requireAccess, requireArea, requireSession, writeWithAccess, type DirectoryAccess } from './directory'
import { enqueueMail } from './mailer'
import { activeProject } from './project-access'
import type { Actor } from './security'

const hoursResource = 'projetos.horas'
const measurementResource = 'projetos.medicoes'
const rateResource = 'projetos.custo-hora'

type TermsRow = { clientName: string; contractRef: string; billingMode: BillingTerms['billingMode']; unitPrice: string; startsOn: string; endsOn: string }

async function readTerms(db: PoolClient, projectId: string) {
  const { rows: [terms] } = await db.query<TermsRow>(`
    SELECT client_name AS "clientName", contract_ref AS "contractRef", billing_mode AS "billingMode", unit_price::text AS "unitPrice",
      COALESCE(to_char(starts_on, 'YYYY-MM-DD'), '') AS "startsOn", COALESCE(to_char(ends_on, 'YYYY-MM-DD'), '') AS "endsOn"
    FROM hammer_pilot.project_billing WHERE project_id = $1
  `, [projectId])
  return terms
}

/** Recorte ABAC de um registro do projeto: atributos da unidade do projeto + responsável. */
function ownedTarget(access: DirectoryAccess, projectId: string, ownerId: string) {
  return projectTarget({ org: access.org, projectPlans: [] }, projectId, ownerId)
}

@Injectable()
export class BillingService {
  constructor(private readonly database: Database) {}

  async finance(actor: Actor, projectId: string): Promise<ProjectFinance> {
    return transaction(this.database.pool, async db => {
      await requireSession(db, actor)
      const access = authorize(await readDirectory(db), actor)
      const { rows: [project] } = await db.query<{ active: boolean; ownerId: string | null }>(`
        SELECT u.active, p.owner_id AS "ownerId" FROM hammer_pilot.units u JOIN hammer_pilot.projects p ON p.project_id = u.id
        WHERE u.id = $1 AND u.type = 'project'
      `, [projectId])
      if (!project) throw new NotFoundException('Projeto não encontrado.')
      const target = ownedTarget(access, projectId, project.ownerId ?? '')
      requireArea(access, 'projetos', target)
      const can = (resource: string, action: Parameters<DirectoryAccess['can']>[1], ownerId: string) =>
        access.can(resource, action, ownedTarget(access, projectId, ownerId))

      const terms = await readTerms(db, projectId)
      const { rows: hours } = await db.query<{ id: string; ownerId: string; title: string; date: string; hundredths: number; status: HoursReviewStatus }>(`
        SELECT id, owner_id AS "ownerId", title, to_char(worked_on, 'YYYY-MM-DD') AS date, duration_hundredths AS hundredths, review_status AS status
        FROM hammer_pilot.project_hours WHERE project_id = $1 AND archived_at IS NULL ORDER BY worked_on, id
      `, [projectId])
      const { rows: records } = await db.query<{ id: string; book: string; title: string; ownerId: string; amount: string | null; date: string; approvedAt: Date | null }>(`
        SELECT id, book, title, owner_id AS "ownerId", amount::text AS amount, COALESCE(to_char(record_date, 'YYYY-MM-DD'), '') AS date,
          CASE WHEN measurement_status = 'approved' THEN (
            SELECT max(s.reviewed_at) FROM hammer_pilot.measurement_submissions s WHERE s.measurement_id = w.id AND s.status = 'approved'
          ) END AS "approvedAt"
        FROM hammer_pilot.work_records w
        WHERE project_id = $1 AND archived_at IS NULL AND book IN ('projetos.medicoes','projetos.custos','projetos.faturamento')
        ORDER BY record_date NULLS LAST, id
      `, [projectId])
      const names = new Map(access.users.map(user => [user.id, user.name]))
      const pendingHours = hours.filter(row => row.status === 'pending' && row.ownerId !== actor.id &&
        can(hoursResource, 'read', row.ownerId) && can(hoursResource, 'approve', row.ownerId))
        .map(row => ({ id: row.id, ownerId: row.ownerId, ownerName: names.get(row.ownerId) ?? 'Conta indisponível', title: row.title,
          date: row.date, number: (row.hundredths / 100).toFixed(2) }))
      const measurements = records.filter(row => row.book === measurementResource && can(measurementResource, 'read', row.ownerId))
        .map(row => ({ id: row.id, title: row.title, ownerId: row.ownerId, quantity: row.amount ?? '0', date: row.date,
          approvedAt: row.approvedAt?.toISOString(), amountCents: terms ? measurementCents(row.amount ?? '0', terms.unitPrice) : undefined }))

      // A margem expõe o custo agregado da equipe: exige consulta a horas, custos e faturamento no projeto.
      const seesMargin = [hoursResource, 'projetos.custos', 'projetos.faturamento'].every(resource => can(resource, 'read', project.ownerId ?? ''))
      let summary: ProjectFinance['summary']
      if (seesMargin) {
        const owners = [...new Set(hours.map(row => row.ownerId))]
        const { rows: rates } = await db.query<CostRate>(`
          SELECT user_id AS "userId", to_char(valid_from, 'YYYY-MM-DD') AS "validFrom", hourly_cost::text AS "hourlyCost"
          FROM hammer_pilot.cost_rates WHERE user_id = ANY($1::text[])
        `, [owners])
        summary = projectMargin({
          revenueCents: records.filter(row => row.book === 'projetos.faturamento').map(row => toCents(row.amount ?? '0')),
          costCents: records.filter(row => row.book === 'projetos.custos').map(row => toCents(row.amount ?? '0')),
          hours: hours.map(row => ({ ownerId: row.ownerId, date: row.date, hundredths: row.hundredths, status: row.status })),
          rates,
        })
      }
      return {
        terms, summary, pendingHours, measurements,
        canEditTerms: project.active && access.can('projetos', 'update', target),
        canApproveHours: access.hasAction(hoursResource, 'approve'),
        canApproveMeasurements: project.active && access.hasAction(measurementResource, 'approve'),
      }
    }, true)
  }

  async saveTerms(actor: Actor, projectId: string, terms: BillingTerms) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      const project = await activeProject(db, access, projectId)
      requireAccess(access.can('projetos', 'update', project.target))
      await db.query(`
        INSERT INTO hammer_pilot.project_billing (project_id, client_name, contract_ref, billing_mode, unit_price, starts_on, ends_on)
        VALUES ($1,$2,$3,$4,$5,$6,$7)
        ON CONFLICT (project_id) DO UPDATE SET client_name=EXCLUDED.client_name, contract_ref=EXCLUDED.contract_ref,
          billing_mode=EXCLUDED.billing_mode, unit_price=EXCLUDED.unit_price, starts_on=EXCLUDED.starts_on, ends_on=EXCLUDED.ends_on,
          updated_at=now()
      `, [projectId, terms.clientName, terms.contractRef, terms.billingMode, terms.unitPrice, terms.startsOn || null, terms.endsOn || null])
      await audit(db, actor, 'projects', 'Condições de cobrança atualizadas',
        `${project.name} · ${billingModes[terms.billingMode]} a R$ ${terms.unitPrice}`, { projectId })
    })
  }

  async reviewHours(actor: Actor, projectId: string, hoursId: string, status: 'approved' | 'returned') {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      const project = await activeProject(db, access, projectId)
      const { rows: [entry] } = await db.query<{ ownerId: string; title: string; status: HoursReviewStatus }>(`
        SELECT owner_id AS "ownerId", title, review_status AS status FROM hammer_pilot.project_hours
        WHERE id = $1 AND project_id = $2 AND archived_at IS NULL FOR UPDATE
      `, [hoursId, projectId])
      if (!entry) {
        requireAccess(access.admin)
        throw new NotFoundException('Apontamento não encontrado neste projeto.')
      }
      const target = ownedTarget(access, projectId, entry.ownerId)
      requireAccess(access.can(hoursResource, 'read', target) && access.can(hoursResource, 'approve', target))
      if (entry.ownerId === actor.id) throw new ForbiddenException('A aprovação das próprias horas é bloqueada.')
      if (entry.status !== 'pending') throw new ConflictException('Este apontamento já foi analisado.')
      await db.query('UPDATE hammer_pilot.project_hours SET review_status=$1, reviewed_by=$2, reviewed_at=now() WHERE id=$3',
        [status, actor.id, hoursId])
      await audit(db, actor, 'hours', status === 'approved' ? 'Horas aprovadas' : 'Horas devolvidas', `${entry.title} · ${project.name}`,
        { projectId, hoursId })
      const owner = access.users.find(user => user.id === entry.ownerId)
      if (owner?.active && status === 'returned') await enqueueMail(db, {
        to: owner.email, subject: `Horas devolvidas: ${project.name}`,
        text: `O apontamento "${entry.title}" no projeto ${project.name} foi devolvido por ${access.user.name}. Corrija e envie novamente.`,
      })
    })
  }

  async approveMeasurement(actor: Actor, recordId: string) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      const { rows: [measurement] } = await db.query<{ projectId: string; ownerId: string; unitId: string; title: string; quantity: string; date: string | null; status: string }>(`
        SELECT project_id AS "projectId", owner_id AS "ownerId", unit_id AS "unitId", title, amount::text AS quantity,
          to_char(record_date, 'YYYY-MM-DD') AS date, measurement_status AS status
        FROM hammer_pilot.work_records WHERE id = $1 AND book = $2 AND archived_at IS NULL FOR UPDATE
      `, [recordId, measurementResource])
      if (!measurement) {
        requireAccess(access.admin)
        throw new NotFoundException('Medição não encontrada.')
      }
      const project = await activeProject(db, access, measurement.projectId)
      const target = ownedTarget(access, measurement.projectId, measurement.ownerId)
      requireAccess(access.can(measurementResource, 'read', target) && access.can(measurementResource, 'approve', target))
      if (measurement.ownerId === actor.id) throw new ForbiddenException('A aprovação da própria medição é bloqueada.')
      if (measurement.status === 'approved') throw new ConflictException('Esta medição já foi aprovada.')
      const terms = await readTerms(db, measurement.projectId)
      if (!terms) throw new BadRequestException('Cadastre as condições de cobrança do projeto antes de aprovar medições.')
      if (measurement.date && ((terms.startsOn && measurement.date < terms.startsOn) || (terms.endsOn && measurement.date > terms.endsOn))) {
        throw new BadRequestException('A data da medição está fora da vigência das condições de cobrança.')
      }
      const cents = measurementCents(measurement.quantity ?? '0', terms.unitPrice)
      await db.query('UPDATE hammer_pilot.work_records SET measurement_status=\'approved\', updated_at=now() WHERE id=$1', [recordId])
      // A decisão fica no histórico de envios da medição, com a cópia dos dados aprovados.
      await db.query(`
        INSERT INTO hammer_pilot.measurement_submissions (id, measurement_id, revision, submitted_by, payload, status, reviewed_by, reviewed_at)
        SELECT $1, $2, coalesce(max(revision), 0) + 1, $3, $4, 'approved', $5, now()
        FROM hammer_pilot.measurement_submissions WHERE measurement_id = $2
      `, [randomUUID(), recordId, measurement.ownerId,
        JSON.stringify({ title: measurement.title, quantity: measurement.quantity, date: measurement.date, unitPrice: terms.unitPrice,
          billingMode: terms.billingMode, cents }), actor.id])
      const forecastId = randomUUID()
      await db.query(`
        INSERT INTO hammer_pilot.work_records
          (id, book, project_id, unit_id, owner_id, title, kind, reference, record_date, amount, status, detail, source_measurement_id)
        VALUES ($1, 'projetos.faturamento', $2, $3, $4, $5, 'Previsão', $6, $7, $8, 'tracking', $9, $10)
      `, [forecastId, measurement.projectId, measurement.unitId, measurement.ownerId, `Medição · ${measurement.title}`.slice(0, 100),
        `${measurement.quantity} × ${billingModes[terms.billingMode]}`.slice(0, 100), measurement.date, (cents / 100).toFixed(2),
        `Gerada pela aprovação da medição. Preço unitário R$ ${terms.unitPrice}.`, recordId])
      await audit(db, actor, 'records', 'Medição aprovada', `${measurement.title} · ${project.name}`, { projectId: measurement.projectId, recordId })
      await audit(db, actor, 'records', 'Previsão de faturamento gerada', `R$ ${(cents / 100).toFixed(2)} · ${project.name}`,
        { projectId: measurement.projectId, recordId: forecastId })
    })
  }

  async costRates(actor: Actor) {
    return transaction(this.database.pool, async db => {
      await requireSession(db, actor)
      const access = authorize(await readDirectory(db), actor)
      requireAccess(access.can(rateResource, 'read'))
      const { rows } = await db.query<CostRate & { userName: string }>(`
        SELECT r.user_id AS "userId", u.name AS "userName", to_char(r.valid_from, 'YYYY-MM-DD') AS "validFrom", r.hourly_cost::text AS "hourlyCost"
        FROM hammer_pilot.cost_rates r JOIN hammer_pilot.users u ON u.id = r.user_id ORDER BY u.name, r.valid_from DESC
      `)
      return { rates: rows, canEdit: access.can(rateResource, 'update') }
    }, true)
  }

  async saveCostRate(actor: Actor, rate: CostRate) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      requireAccess(access.can(rateResource, 'read') && access.can(rateResource, 'update'))
      const user = access.users.find(item => item.id === rate.userId)
      if (!user) throw new BadRequestException('Selecione uma pessoa cadastrada.')
      await db.query(`
        INSERT INTO hammer_pilot.cost_rates (user_id, valid_from, hourly_cost, updated_by) VALUES ($1,$2,$3,$4)
        ON CONFLICT (user_id, valid_from) DO UPDATE SET hourly_cost=EXCLUDED.hourly_cost, updated_by=EXCLUDED.updated_by
      `, [rate.userId, rate.validFrom, rate.hourlyCost, actor.id])
      await audit(db, actor, 'users', 'Custo-hora atualizado', `${user.name} · a partir de ${rate.validFrom}`)
    })
  }
}
