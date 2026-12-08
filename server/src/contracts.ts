import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common'
import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import { activeDate, orgAttributes } from '../../src/domain/access'
import {
  daysToExpiry, expiryAlertDays, renderTemplate, type ClientInput, type ContractInput, type ContractStatus, type DealInput, type DealStage,
  type TemplateInput,
} from '../../src/domain/contracts'
import { Database, transaction } from './database'
import { audit, authorize, readDirectory, requireAccess, requireArea, requireSession, writeWithAccess, type DirectoryAccess } from './directory'
import type { Actor } from './security'

const templates = 'contratos.modelos'
const documents = 'contratos.documentos'
const crm = 'comercial.crm'
const scoped = (access: Pick<DirectoryAccess, 'org'>, unitId: string, ownerId: string) => ({ ...orgAttributes(unitId, access.org), owner: ownerId })

async function reader(db: PoolClient, actor: Actor) {
  await requireSession(db, actor)
  return authorize(await readDirectory(db), actor)
}

@Injectable()
export class ContractsService {
  constructor(private readonly database: Database) {}

  async overview(actor: Actor) {
    return transaction(this.database.pool, async db => {
      const access = await reader(db, actor)
      requireArea(access, 'contratos')
      requireAccess(access.hasAction(documents, 'read') || access.hasAction(templates, 'read'))
      const { rows: templateRows } = access.hasAction(templates, 'read') || access.hasAction(documents, 'create') ? await db.query<{ id: string; name: string; kind: string; version: number; active: boolean; body: string }>(`
        SELECT t.id, t.name, t.kind, t.version, t.active, v.body FROM hammer_pilot.contract_templates t
        JOIN hammer_pilot.contract_template_versions v ON v.template_id = t.id AND v.version = t.version ORDER BY t.name
      `) : { rows: [] }
      const { rows } = await db.query<{ id: string; title: string; counterparty: string; unitId: string; createdBy: string; status: ContractStatus; startsOn: string; endsOn: string; adjustmentIndex: string; templateName: string; templateVersion: number; parentId: string | null; content: string; signedOn: string | null; signatureRef: string | null }>(`
        SELECT d.id, d.title, d.counterparty, d.unit_id AS "unitId", d.created_by AS "createdBy", d.status,
          COALESCE(to_char(d.starts_on, 'YYYY-MM-DD'), '') AS "startsOn", COALESCE(to_char(d.ends_on, 'YYYY-MM-DD'), '') AS "endsOn",
          d.adjustment_index AS "adjustmentIndex", t.name AS "templateName", d.template_version AS "templateVersion", d.parent_id AS "parentId",
          d.content, to_char(d.signed_on, 'YYYY-MM-DD') AS "signedOn", d.signature_ref AS "signatureRef"
        FROM hammer_pilot.contract_documents d JOIN hammer_pilot.contract_templates t ON t.id = d.template_id ORDER BY d.created_at DESC
      `)
      const today = activeDate(access.settings.timeZone)
      const contracts = rows.filter(row => access.can(documents, 'read', scoped(access, row.unitId, row.createdBy))).map(row => {
        const scope = scoped(access, row.unitId, row.createdBy)
        const days = daysToExpiry(row.endsOn, today)
        return { ...row, expiresInDays: days, expiring: (row.status === 'issued' || row.status === 'signed') && days !== undefined && days <= expiryAlertDays,
          canIssue: row.status === 'draft' && access.can(documents, 'approve', scope),
          canSign: row.status === 'issued' && access.can(documents, 'update', scope),
          canCancel: row.status !== 'cancelled' && access.can(documents, 'update', scope) }
      })
      const units = access.org.filter(unit => unit.active && unit.type !== 'project' && unit.type !== 'position')
        .filter(unit => access.can(documents, 'create', scoped(access, unit.id, actor.id))).map(unit => ({ id: unit.id, name: unit.name }))
      return { templates: templateRows, contracts, units, canEditTemplates: access.can(templates, 'update'), canCreate: units.length > 0 }
    }, true)
  }

  async saveTemplate(actor: Actor, input: TemplateInput, id?: string) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      requireArea(access, 'contratos')
      requireAccess(access.can(templates, 'read') && access.can(templates, 'update'))
      const templateId = id ?? randomUUID()
      let version = 1
      if (id) {
        const { rows: [current] } = await db.query<{ version: number }>('SELECT version FROM hammer_pilot.contract_templates WHERE id=$1 FOR UPDATE', [id])
        if (!current) throw new NotFoundException('Modelo não encontrado.')
        version = current.version + 1
        await db.query('UPDATE hammer_pilot.contract_templates SET name=$1, kind=$2, version=$3 WHERE id=$4', [input.name, input.kind, version, id])
      } else {
        await db.query('INSERT INTO hammer_pilot.contract_templates (id, name, kind) VALUES ($1,$2,$3)', [templateId, input.name, input.kind])
      }
      await db.query('INSERT INTO hammer_pilot.contract_template_versions (template_id, version, body, created_by) VALUES ($1,$2,$3,$4)',
        [templateId, version, input.body, actor.id])
      await audit(db, actor, 'contracts', id ? 'Modelo de contrato revisado' : 'Modelo de contrato criado', `${input.name} · versão ${version}`)
    })
  }

  async createContract(actor: Actor, input: ContractInput) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      requireArea(access, 'contratos')
      const scope = scoped(access, input.unitId, actor.id)
      requireAccess(access.can(documents, 'read', scope) && access.can(documents, 'create', scope))
      const { rows: [template] } = await db.query<{ version: number; body: string; active: boolean }>(`
        SELECT t.version, v.body, t.active FROM hammer_pilot.contract_templates t
        JOIN hammer_pilot.contract_template_versions v ON v.template_id = t.id AND v.version = t.version WHERE t.id = $1
      `, [input.templateId])
      if (!template?.active) throw new BadRequestException('Selecione um modelo ativo.')
      if (input.parentId) {
        const { rowCount } = await db.query('SELECT 1 FROM hammer_pilot.contract_documents WHERE id=$1 AND status IN (\'issued\',\'signed\')', [input.parentId])
        if (!rowCount) throw new BadRequestException('Aditivos só se ligam a contratos emitidos ou assinados.')
      }
      let content: string
      try { content = renderTemplate(template.body, input.values) } catch (error) { throw new BadRequestException((error as Error).message) }
      const id = randomUUID()
      await db.query(`
        INSERT INTO hammer_pilot.contract_documents (id, template_id, template_version, parent_id, title, counterparty, unit_id, starts_on, ends_on,
          adjustment_index, field_values, content, created_by)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
      `, [id, input.templateId, template.version, input.parentId ?? null, input.title, input.counterparty, input.unitId, input.startsOn || null,
        input.endsOn || null, input.adjustmentIndex, JSON.stringify(input.values), content, actor.id])
      await audit(db, actor, 'contracts', 'Contrato redigido', `${input.title} · ${input.counterparty}`, { contractId: id })
    })
  }

  async transition(actor: Actor, id: string, next: 'issued' | 'signed' | 'cancelled', signature?: { signedOn: string; reference: string }) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      requireArea(access, 'contratos')
      const { rows: [doc] } = await db.query<{ status: ContractStatus; unitId: string; createdBy: string; title: string }>(`
        SELECT status, unit_id AS "unitId", created_by AS "createdBy", title FROM hammer_pilot.contract_documents WHERE id=$1 FOR UPDATE
      `, [id])
      if (!doc) throw new NotFoundException('Contrato não encontrado.')
      const scope = scoped(access, doc.unitId, doc.createdBy)
      requireAccess(access.can(documents, 'read', scope) && access.can(documents, next === 'issued' ? 'approve' : 'update', scope))
      const allowed = { issued: ['draft'], signed: ['issued'], cancelled: ['draft', 'issued', 'signed'] }[next]
      if (!allowed.includes(doc.status)) throw new ConflictException('A situação atual do contrato não permite esta operação.')
      if (next === 'issued') await db.query('UPDATE hammer_pilot.contract_documents SET status=\'issued\', issued_by=$1, issued_at=now() WHERE id=$2', [actor.id, id])
      else if (next === 'signed') await db.query('UPDATE hammer_pilot.contract_documents SET status=\'signed\', signed_on=$1, signature_ref=$2 WHERE id=$3',
        [signature!.signedOn, signature!.reference, id])
      else await db.query('UPDATE hammer_pilot.contract_documents SET status=\'cancelled\' WHERE id=$1', [id])
      const titles = { issued: 'Contrato emitido', signed: 'Assinatura registrada', cancelled: 'Contrato cancelado' }
      await audit(db, actor, 'contracts', titles[next], doc.title, { contractId: id })
    })
  }

  // CRM
  async crmOverview(actor: Actor) {
    return transaction(this.database.pool, async db => {
      const access = await reader(db, actor)
      requireArea(access, 'comercial')
      requireAccess(access.hasAction(crm, 'read'))
      const { rows: clients } = await db.query<{ id: string; name: string; document: string; segment: string; contactName: string; contactEmail: string; ownerId: string; unitId: string }>(`
        SELECT id, name, document, segment, contact_name AS "contactName", contact_email AS "contactEmail", owner_id AS "ownerId", unit_id AS "unitId"
        FROM hammer_pilot.crm_clients ORDER BY name
      `)
      const { rows: deals } = await db.query<{ id: string; clientId: string; title: string; stage: DealStage; value: string; expectedClose: string; lostReason: string; ownerId: string; unitId: string }>(`
        SELECT id, client_id AS "clientId", title, stage, value::text AS value, COALESCE(to_char(expected_close, 'YYYY-MM-DD'), '') AS "expectedClose",
          lost_reason AS "lostReason", owner_id AS "ownerId", unit_id AS "unitId"
        FROM hammer_pilot.crm_deals ORDER BY updated_at DESC
      `)
      const visible = <T extends { unitId: string; ownerId: string }>(row: T) => access.can(crm, 'read', scoped(access, row.unitId, row.ownerId))
      const units = access.org.filter(unit => unit.active && unit.type !== 'project' && unit.type !== 'position')
        .filter(unit => access.can(crm, 'create', scoped(access, unit.id, actor.id))).map(unit => ({ id: unit.id, name: unit.name }))
      return {
        clients: clients.filter(visible),
        deals: deals.filter(visible).map(deal => ({ ...deal, canMove: access.can(crm, 'update', scoped(access, deal.unitId, deal.ownerId)) })),
        units, canCreate: units.length > 0,
      }
    }, true)
  }

  async createClient(actor: Actor, input: ClientInput & { unitId: string }) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      requireArea(access, 'comercial')
      const scope = scoped(access, input.unitId, actor.id)
      requireAccess(access.can(crm, 'read', scope) && access.can(crm, 'create', scope))
      await db.query(`
        INSERT INTO hammer_pilot.crm_clients (id, name, document, segment, contact_name, contact_email, owner_id, unit_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
      `, [randomUUID(), input.name, input.document.replace(/\D/g, ''), input.segment, input.contactName, input.contactEmail, actor.id, input.unitId])
      await audit(db, actor, 'contracts', 'Cliente cadastrado', input.name)
    })
  }

  async createDeal(actor: Actor, input: DealInput) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      requireArea(access, 'comercial')
      const scope = scoped(access, input.unitId, actor.id)
      requireAccess(access.can(crm, 'read', scope) && access.can(crm, 'create', scope))
      const { rowCount } = await db.query('SELECT 1 FROM hammer_pilot.crm_clients WHERE id=$1', [input.clientId])
      if (!rowCount) throw new BadRequestException('Selecione um cliente cadastrado.')
      await db.query(`
        INSERT INTO hammer_pilot.crm_deals (id, client_id, title, value, expected_close, owner_id, unit_id) VALUES ($1,$2,$3,$4,$5,$6,$7)
      `, [randomUUID(), input.clientId, input.title, input.value, input.expectedClose || null, actor.id, input.unitId])
      await audit(db, actor, 'contracts', 'Oportunidade aberta', `${input.title} · R$ ${input.value}`)
    })
  }

  async moveDeal(actor: Actor, id: string, change: { stage: DealStage; lostReason: string }) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      requireArea(access, 'comercial')
      const { rows: [deal] } = await db.query<{ unitId: string; ownerId: string; title: string; stage: DealStage }>(
        'SELECT unit_id AS "unitId", owner_id AS "ownerId", title, stage FROM hammer_pilot.crm_deals WHERE id=$1 FOR UPDATE', [id])
      if (!deal) throw new NotFoundException('Oportunidade não encontrada.')
      requireAccess(access.can(crm, 'update', scoped(access, deal.unitId, deal.ownerId)))
      if (deal.stage === 'won' || deal.stage === 'lost') throw new ConflictException('Oportunidades encerradas não mudam de etapa.')
      await db.query('UPDATE hammer_pilot.crm_deals SET stage=$1, lost_reason=$2, updated_at=now() WHERE id=$3', [change.stage, change.lostReason, id])
      await audit(db, actor, 'contracts', 'Oportunidade movida', `${deal.title} · ${change.stage}`)
    })
  }
}
