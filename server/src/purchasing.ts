import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common'
import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import { orgAttributes } from '../../src/domain/access'
import { quoteBlock, type PurchaseRequestInput, type PurchaseStatus, type QuoteInput } from '../../src/domain/purchasing'
import { Database, transaction } from './database'
import { audit, authorize, readDirectory, requireAccess, requireArea, requireSession, writeWithAccess, type DirectoryAccess } from './directory'
import { insertTitle } from './finance'
import type { Actor } from './security'

const resource = 'compras.pedidos'
const target = (access: Pick<DirectoryAccess, 'org'>, unitId: string, ownerId: string) => ({ ...orgAttributes(unitId, access.org), owner: ownerId })

type RequestRow = {
  id: string; title: string; description: string; unitId: string; unitName: string; categoryId: string; requesterId: string; requesterName: string
  neededBy: string; status: PurchaseStatus; chosenQuoteId: string | null; decidedBy: string | null; justification: string; titleId: string | null
}

@Injectable()
export class PurchasingService {
  constructor(private readonly database: Database) {}

  async overview(actor: Actor) {
    return transaction(this.database.pool, async db => {
      await requireSession(db, actor)
      const access = authorize(await readDirectory(db), actor)
      requireArea(access, 'compras')
      requireAccess(access.hasAction(resource, 'read'))
      const { rows } = await db.query<RequestRow>(`
        SELECT r.id, r.title, r.description, r.unit_id AS "unitId", u.name AS "unitName", r.category_id AS "categoryId",
          r.requester_id AS "requesterId", p.name AS "requesterName", COALESCE(to_char(r.needed_by, 'YYYY-MM-DD'), '') AS "neededBy",
          r.status, r.chosen_quote_id AS "chosenQuoteId", r.decided_by AS "decidedBy", r.justification, r.title_id AS "titleId"
        FROM hammer_pilot.purchase_requests r JOIN hammer_pilot.units u ON u.id = r.unit_id JOIN hammer_pilot.users p ON p.id = r.requester_id
        ORDER BY r.created_at DESC
      `)
      const visible = rows.filter(row => access.can(resource, 'read', target(access, row.unitId, row.requesterId)))
      const { rows: quotes } = await db.query<{ id: string; requestId: string; supplier: string; amount: string; deliveryDays: number; notes: string }>(`
        SELECT id, request_id AS "requestId", supplier, amount::text AS amount, delivery_days AS "deliveryDays", notes
        FROM hammer_pilot.purchase_quotes WHERE request_id = ANY($1::text[]) ORDER BY amount
      `, [visible.map(row => row.id)])
      const { rows: categories } = await db.query(`SELECT id, name FROM hammer_pilot.finance_categories WHERE kind = 'expense' AND active ORDER BY code`)
      const units = access.org.filter(unit => unit.active && unit.type !== 'project' && unit.type !== 'position')
        .filter(unit => access.can(resource, 'create', target(access, unit.id, actor.id))).map(unit => ({ id: unit.id, name: unit.name }))
      return {
        requests: visible.map(row => {
          const scope = target(access, row.unitId, row.requesterId)
          return { ...row, quotes: quotes.filter(quote => quote.requestId === row.id),
            canQuote: row.status === 'quoting' && access.can(resource, 'update', scope),
            canDecide: row.status === 'quoting' && row.requesterId !== actor.id && access.can(resource, 'approve', scope),
            canProgress: ['approved', 'ordered'].includes(row.status) && access.can(resource, 'update', scope) }
        }),
        categories, units, canCreate: units.length > 0,
      }
    }, true)
  }

  async create(actor: Actor, input: PurchaseRequestInput) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      requireArea(access, 'compras')
      const scope = target(access, input.unitId, actor.id)
      requireAccess(access.can(resource, 'read', scope) && access.can(resource, 'create', scope))
      if (!access.org.some(unit => unit.id === input.unitId && unit.active)) throw new BadRequestException('Selecione uma unidade ativa.')
      const id = randomUUID()
      await db.query(`
        INSERT INTO hammer_pilot.purchase_requests (id, title, description, unit_id, category_id, requester_id, needed_by)
        VALUES ($1,$2,$3,$4,$5,$6,$7)
      `, [id, input.title, input.description, input.unitId, input.categoryId, actor.id, input.neededBy || null])
      await audit(db, actor, 'purchases', 'Solicitação de compra aberta', input.title, { purchaseId: id })
    })
  }

  private async locked(db: PoolClient, access: DirectoryAccess, id: string) {
    const { rows: [row] } = await db.query<Pick<RequestRow, 'title' | 'unitId' | 'requesterId' | 'status' | 'chosenQuoteId' | 'categoryId' | 'decidedBy'>>(`
      SELECT title, unit_id AS "unitId", requester_id AS "requesterId", status, chosen_quote_id AS "chosenQuoteId",
        category_id AS "categoryId", decided_by AS "decidedBy"
      FROM hammer_pilot.purchase_requests WHERE id = $1 FOR UPDATE
    `, [id])
    if (!row) {
      requireAccess(access.admin)
      throw new NotFoundException('Solicitação de compra não encontrada.')
    }
    const scope = target(access, row.unitId, row.requesterId)
    requireArea(access, 'compras')
    requireAccess(access.can(resource, 'read', scope))
    return { ...row, scope }
  }

  async addQuote(actor: Actor, id: string, input: QuoteInput) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      const request = await this.locked(db, access, id)
      requireAccess(access.can(resource, 'update', request.scope))
      if (request.status !== 'quoting') throw new ConflictException('A solicitação não está em cotação.')
      await db.query(`
        INSERT INTO hammer_pilot.purchase_quotes (id, request_id, supplier, amount, delivery_days, notes, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7)
      `, [randomUUID(), id, input.supplier, input.amount, input.deliveryDays, input.notes, actor.id])
      await audit(db, actor, 'purchases', 'Cotação registrada', `${request.title} · ${input.supplier} · R$ ${input.amount}`, { purchaseId: id })
    })
  }

  async decide(actor: Actor, id: string, input: { decision: 'approved' | 'rejected'; quoteId?: string; justification: string }) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      const request = await this.locked(db, access, id)
      requireAccess(access.can(resource, 'approve', request.scope))
      if (request.requesterId === actor.id) throw new ForbiddenException('Quem solicitou a compra não pode aprová-la.')
      if (request.status !== 'quoting') throw new ConflictException('A solicitação já foi decidida.')
      if (input.decision === 'approved') {
        const { rows: quotes } = await db.query<{ id: string; supplier: string; amount: string }>(
          'SELECT id, supplier, amount::text AS amount FROM hammer_pilot.purchase_quotes WHERE request_id=$1', [id])
        const block = quoteBlock(quotes, input.quoteId, input.justification)
        if (block) throw new BadRequestException(block)
      }
      await db.query(`
        UPDATE hammer_pilot.purchase_requests SET status=$1, chosen_quote_id=$2, decided_by=$3, decided_at=now(), justification=$4 WHERE id=$5
      `, [input.decision, input.decision === 'approved' ? input.quoteId : null, actor.id, input.justification, id])
      await audit(db, actor, 'purchases', input.decision === 'approved' ? 'Compra aprovada' : 'Compra reprovada', request.title, { purchaseId: id })
    })
  }

  async order(actor: Actor, id: string) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      const request = await this.locked(db, access, id)
      requireAccess(access.can(resource, 'update', request.scope))
      if (request.status !== 'approved') throw new ConflictException('Só compras aprovadas viram pedido.')
      await db.query('UPDATE hammer_pilot.purchase_requests SET status=\'ordered\' WHERE id=$1', [id])
      await audit(db, actor, 'purchases', 'Pedido de compra emitido', request.title, { purchaseId: id })
    })
  }

  /** O recebimento gera a conta a pagar; a aprovação da compra conta como a primeira aprovação do título. */
  async receive(actor: Actor, id: string, input: { receivedOn: string; firstDueDate: string; installments: number; documentRef: string }) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      const request = await this.locked(db, access, id)
      requireAccess(access.can(resource, 'update', request.scope))
      if (request.status !== 'ordered') throw new ConflictException('Registre o pedido antes do recebimento.')
      if (input.firstDueDate < input.receivedOn) throw new BadRequestException('O vencimento deve ser igual ou posterior ao recebimento.')
      const { rows: [quote] } = await db.query<{ supplier: string; amount: string }>(
        'SELECT supplier, amount::text AS amount FROM hammer_pilot.purchase_quotes WHERE id=$1', [request.chosenQuoteId])
      const titleId = await insertTitle(db, actor, {
        kind: 'payable', counterparty: quote.supplier, categoryId: request.categoryId, unitId: request.unitId, documentRef: input.documentRef,
        description: `Compra: ${request.title}`, total: quote.amount, issueDate: input.receivedOn, firstDueDate: input.firstDueDate,
        installments: input.installments,
      }, { purchaseId: id, approvers: request.decidedBy ? [request.decidedBy] : [] })
      await db.query('UPDATE hammer_pilot.purchase_requests SET status=\'received\', title_id=$1 WHERE id=$2', [titleId, id])
      await audit(db, actor, 'purchases', 'Compra recebida', `${request.title} · conta a pagar gerada`, { purchaseId: id, financeTitleId: titleId })
    })
  }
}
