import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common'
import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import { orgAttributes } from '../../src/domain/access'
import { formatAuditValue } from '../../src/domain/audit'
import { toCents } from '../../src/domain/billing'
import {
  approvalBlock, matchStatement, parseOfx, requiredApprovals, settleBlock, splitInstallments, titleKinds,
  type ApprovalStatus, type FinanceTitleInput, type TitleKind, type TitleStatus,
} from '../../src/domain/finance-titles'
import { Database, transaction } from './database'
import { audit, authorize, readDirectory, requireAccess, requireArea, requireSession, writeWithAccess, type DirectoryAccess } from './directory'
import type { Actor } from './security'

export const financeResource = 'financeiro.lancamentos'
const money = (cents: number) => (cents / 100).toFixed(2)

/** Recorte ABAC do título: unidade (centro de custo) e quem o cadastrou. */
export function titleTarget(access: Pick<DirectoryAccess, 'org'>, unitId: string, ownerId: string) {
  return { ...orgAttributes(unitId, access.org), owner: ownerId }
}

type TitleRow = {
  id: string; kind: TitleKind; counterparty: string; categoryId: string; categoryName: string; unitId: string; unitName: string
  documentRef: string; description: string; total: string; issueDate: string; createdBy: string; createdByName: string
  status: TitleStatus; approval: ApprovalStatus; requiredApprovals: number; purchaseId: string | null
}

/** Insere o título e as parcelas. Usado no cadastro manual e no recebimento de compras. */
export async function insertTitle(db: PoolClient, actor: Actor, input: FinanceTitleInput, options: { purchaseId?: string; approvers?: string[] } = {}) {
  const cents = toCents(input.total)
  const required = requiredApprovals(input.kind, cents)
  const preApproved = options.approvers ?? []
  const approval: ApprovalStatus = required === 0 ? 'notRequired' : preApproved.length >= required ? 'approved' : 'pending'
  const id = randomUUID()
  await db.query(`
    INSERT INTO hammer_one.finance_titles (id, kind, counterparty, category_id, unit_id, document_ref, description, total, issue_date,
      created_by, approval_status, required_approvals, purchase_id)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
  `, [id, input.kind, input.counterparty, input.categoryId, input.unitId, input.documentRef, input.description, input.total,
    input.issueDate, actor.id, approval, required, options.purchaseId ?? null])
  for (const part of splitInstallments(cents, input.installments, input.firstDueDate)) {
    await db.query('INSERT INTO hammer_one.finance_installments (id, title_id, number, due_date, amount) VALUES ($1,$2,$3,$4,$5)',
      [randomUUID(), id, part.number, part.dueDate, money(part.cents)])
  }
  for (const approver of preApproved) {
    await db.query('INSERT INTO hammer_one.finance_approvals (title_id, approver_id, decision) VALUES ($1,$2,\'approved\')', [id, approver])
  }
  return id
}

@Injectable()
export class FinanceService {
  constructor(private readonly database: Database) {}

  private readAccess(actor: Actor) {
    return async (db: PoolClient) => {
      await requireSession(db, actor)
      const access = authorize(await readDirectory(db), actor)
      requireArea(access, 'financeiro')
      requireAccess(access.hasAction(financeResource, 'read'))
      return access
    }
  }

  async overview(actor: Actor) {
    return transaction(this.database.pool, async db => {
      const access = await this.readAccess(actor)(db)
      const { rows: titles } = await db.query<TitleRow>(`
        SELECT t.id, t.kind, t.counterparty, t.category_id AS "categoryId", c.name AS "categoryName", t.unit_id AS "unitId", u.name AS "unitName",
          t.document_ref AS "documentRef", t.description, t.total::text AS total, to_char(t.issue_date, 'YYYY-MM-DD') AS "issueDate",
          t.created_by AS "createdBy", p.name AS "createdByName", t.status, t.approval_status AS approval, t.required_approvals AS "requiredApprovals",
          t.purchase_id AS "purchaseId"
        FROM hammer_one.finance_titles t
        JOIN hammer_one.finance_categories c ON c.id = t.category_id
        JOIN hammer_one.units u ON u.id = t.unit_id
        JOIN hammer_one.users p ON p.id = t.created_by
        ORDER BY t.issue_date DESC, t.id
      `)
      const visible = titles.filter(title => access.can(financeResource, 'read', titleTarget(access, title.unitId, title.createdBy)))
      const ids = visible.map(title => title.id)
      const { rows: installments } = await db.query<{ id: string; titleId: string; number: number; dueDate: string; amount: string; paidOn: string | null; bankAccountId: string | null }>(`
        SELECT id, title_id AS "titleId", number, to_char(due_date, 'YYYY-MM-DD') AS "dueDate", amount::text AS amount,
          to_char(paid_on, 'YYYY-MM-DD') AS "paidOn", bank_account_id AS "bankAccountId"
        FROM hammer_one.finance_installments WHERE title_id = ANY($1::text[]) ORDER BY due_date, number
      `, [ids])
      const { rows: approvals } = await db.query<{ titleId: string; approverId: string; approverName: string; decision: string }>(`
        SELECT a.title_id AS "titleId", a.approver_id AS "approverId", u.name AS "approverName", a.decision
        FROM hammer_one.finance_approvals a JOIN hammer_one.users u ON u.id = a.approver_id WHERE a.title_id = ANY($1::text[])
      `, [ids])
      const { rows: categories } = await db.query('SELECT id, code, name, kind, active FROM hammer_one.finance_categories ORDER BY code')
      const { rows: bankAccounts } = await db.query('SELECT id, name, bank, active FROM hammer_one.bank_accounts ORDER BY name')
      const units = access.org.filter(unit => unit.active && unit.type !== 'project' && unit.type !== 'position')
        .filter(unit => access.can(financeResource, 'create', titleTarget(access, unit.id, actor.id)))
        .map(unit => ({ id: unit.id, name: unit.name }))
      return {
        titles: visible.map(title => ({
          ...title,
          installments: installments.filter(item => item.titleId === title.id),
          approvals: approvals.filter(item => item.titleId === title.id),
          canApprove: title.approval === 'pending' && access.can(financeResource, 'approve', titleTarget(access, title.unitId, title.createdBy)) &&
            !approvalBlock({ actorId: actor.id, createdBy: title.createdBy, approvers: approvals.filter(item => item.titleId === title.id).map(item => item.approverId) }),
          canSettle: access.can(financeResource, 'execute', titleTarget(access, title.unitId, title.createdBy)),
          canUpdate: title.status === 'open' && access.can(financeResource, 'update', titleTarget(access, title.unitId, title.createdBy)),
        })),
        categories, bankAccounts, units,
        canCreate: units.length > 0,
        canManageAccounts: access.hasAction(financeResource, 'execute'),
      }
    }, true)
  }

  async createTitle(actor: Actor, input: FinanceTitleInput) {
    return writeWithAccess(this.database.pool, actor, async (db, access) => {
      requireArea(access, 'financeiro')
      const target = titleTarget(access, input.unitId, actor.id)
      requireAccess(access.can(financeResource, 'read', target) && access.can(financeResource, 'create', target))
      const unit = access.org.find(item => item.id === input.unitId && item.active)
      if (!unit) throw new BadRequestException('Selecione uma unidade ativa.')
      const { rows: [category] } = await db.query<{ kind: string }>('SELECT kind FROM hammer_one.finance_categories WHERE id=$1 AND active', [input.categoryId])
      if (!category || (category.kind === 'income') !== (input.kind === 'receivable')) throw new BadRequestException('Selecione uma categoria compatível com o tipo do título.')
      const id = await insertTitle(db, actor, input)
      await audit(db, actor, 'finance', `${titleKinds[input.kind]} cadastrada`, `${input.counterparty} · R$ ${input.total}`, { financeTitleId: id }, { amount: Number(input.total) })
    })
  }

  async updateTitle(actor: Actor, id: string, input: FinanceTitleInput) {
    return writeWithAccess(this.database.pool, actor, async (db, access) => {
      requireArea(access, 'financeiro')
      const title = await this.lockedTitle(db, access, id)
      requireAccess(access.can(financeResource, 'update', title.target))
      const nextTarget = titleTarget(access, input.unitId, title.createdBy)
      requireAccess(access.can(financeResource, 'read', nextTarget) && access.can(financeResource, 'update', nextTarget))
      if (title.status !== 'open') throw new ConflictException('Só títulos em aberto e sem baixa podem ser editados.')
      const { rows: [stats] } = await db.query<{ count: number; paid: number; firstDue: string | null }>(`
        SELECT count(*)::int AS count, count(*) FILTER (WHERE paid_on IS NOT NULL)::int AS paid,
          min(to_char(due_date, 'YYYY-MM-DD')) AS "firstDue"
        FROM hammer_one.finance_installments WHERE title_id = $1
      `, [id])
      if (stats.paid > 0) throw new ConflictException('Títulos com parcelas baixadas não podem ser editados.')
      const unit = access.org.find(item => item.id === input.unitId && item.active && item.type !== 'project' && item.type !== 'position')
      if (!unit) throw new BadRequestException('Selecione uma unidade ativa.')
      const { rows: [category] } = await db.query<{ kind: string }>('SELECT kind FROM hammer_one.finance_categories WHERE id=$1 AND active', [input.categoryId])
      if (!category || (category.kind === 'income') !== (input.kind === 'receivable')) throw new BadRequestException('Selecione uma categoria compatível com o tipo do título.')
      const nextCents = toCents(input.total)
      const prevCents = toCents(title.total)
      if (title.purchaseId && (input.kind !== title.kind || nextCents !== prevCents)) {
        throw new BadRequestException('Títulos originados de compras não permitem alterar tipo ou valor total.')
      }
      const termsChanged = input.kind !== title.kind || nextCents !== prevCents ||
        input.installments !== stats.count || input.firstDueDate !== stats.firstDue
      const required = requiredApprovals(input.kind, nextCents)
      const resetApproval = termsChanged || title.approval === 'rejected'
      const nextApproval: ApprovalStatus = resetApproval ? (required === 0 ? 'notRequired' : 'pending') : title.approval
      const nextRequired = resetApproval ? required : title.required
      if (resetApproval) await db.query('DELETE FROM hammer_one.finance_approvals WHERE title_id=$1', [id])
      if (termsChanged) {
        await db.query('DELETE FROM hammer_one.finance_installments WHERE title_id=$1', [id])
        for (const part of splitInstallments(nextCents, input.installments, input.firstDueDate)) {
          await db.query('INSERT INTO hammer_one.finance_installments (id, title_id, number, due_date, amount) VALUES ($1,$2,$3,$4,$5)',
            [randomUUID(), id, part.number, part.dueDate, money(part.cents)])
        }
      }
      await db.query(`
        UPDATE hammer_one.finance_titles
        SET kind=$1, counterparty=$2, category_id=$3, unit_id=$4, document_ref=$5, description=$6, total=$7, issue_date=$8,
          approval_status=$9, required_approvals=$10, updated_at=now()
        WHERE id=$11
      `, [input.kind, input.counterparty, input.categoryId, input.unitId, input.documentRef, input.description, input.total,
        input.issueDate, nextApproval, nextRequired, id])
      await audit(db, actor, 'finance', 'Título atualizado', `${input.counterparty} · R$ ${input.total}`, { financeTitleId: id }, {
        amount: Number(input.total),
        changes: nextCents === prevCents ? undefined :
          [{ field: 'Valor', before: formatAuditValue(prevCents / 100), after: formatAuditValue(nextCents / 100) }],
      })
    })
  }

  private async lockedTitle(db: PoolClient, access: DirectoryAccess, id: string) {
    const { rows: [title] } = await db.query<{
      kind: TitleKind; unitId: string; createdBy: string; counterparty: string; status: TitleStatus;
      approval: ApprovalStatus; required: number; total: string; purchaseId: string | null
    }>(`
      SELECT kind, unit_id AS "unitId", created_by AS "createdBy", counterparty, status, approval_status AS approval,
        required_approvals AS required, total::text AS total, purchase_id AS "purchaseId"
      FROM hammer_one.finance_titles WHERE id = $1 FOR UPDATE
    `, [id])
    if (!title) {
      requireAccess(access.admin)
      throw new NotFoundException('Título não encontrado.')
    }
    const target = titleTarget(access, title.unitId, title.createdBy)
    requireAccess(access.can(financeResource, 'read', target))
    const { rows } = await db.query<{ approverId: string }>('SELECT approver_id AS "approverId" FROM hammer_one.finance_approvals WHERE title_id=$1', [id])
    return { ...title, target, approvers: rows.map(row => row.approverId) }
  }

  async decide(actor: Actor, id: string, decision: 'approved' | 'rejected') {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      requireArea(access, 'financeiro')
      const title = await this.lockedTitle(db, access, id)
      requireAccess(access.can(financeResource, 'approve', title.target))
      if (title.approval !== 'pending') throw new ConflictException('Este título não aguarda aprovação.')
      const block = approvalBlock({ actorId: actor.id, createdBy: title.createdBy, approvers: title.approvers })
      if (block) throw new ForbiddenException(block)
      await db.query('INSERT INTO hammer_one.finance_approvals (title_id, approver_id, decision) VALUES ($1,$2,$3)', [id, actor.id, decision])
      const next: ApprovalStatus = decision === 'rejected' ? 'rejected' : title.approvers.length + 1 >= title.required ? 'approved' : 'pending'
      await db.query('UPDATE hammer_one.finance_titles SET approval_status=$1, updated_at=now() WHERE id=$2', [next, id])
      await audit(db, actor, 'finance', decision === 'approved' ? 'Título aprovado' : 'Título reprovado',
        `${title.counterparty}${next === 'pending' ? ' · aguarda segunda aprovação' : ''}`, { financeTitleId: id })
    })
  }

  async settle(actor: Actor, installmentId: string, input: { bankAccountId: string; paidOn: string; statementRef?: string }) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      requireArea(access, 'financeiro')
      const { rows: [installment] } = await db.query<{ titleId: string; paidOn: string | null; number: number; amount: string }>(`
        SELECT title_id AS "titleId", paid_on AS "paidOn", number, amount::text FROM hammer_one.finance_installments WHERE id=$1 FOR UPDATE
      `, [installmentId])
      if (!installment) throw new NotFoundException('Parcela não encontrada.')
      const title = await this.lockedTitle(db, access, installment.titleId)
      requireAccess(access.can(financeResource, 'execute', title.target))
      if (title.status === 'cancelled') throw new ConflictException('O título foi cancelado.')
      if (installment.paidOn) throw new ConflictException('Esta parcela já foi baixada.')
      const block = settleBlock({ actorId: actor.id, approvers: title.approvers, approval: title.approval })
      if (block) throw new ForbiddenException(block)
      const { rowCount } = await db.query('SELECT 1 FROM hammer_one.bank_accounts WHERE id=$1 AND active', [input.bankAccountId])
      if (!rowCount) throw new BadRequestException('Selecione uma conta bancária ativa.')
      await db.query('UPDATE hammer_one.finance_installments SET paid_on=$1, bank_account_id=$2, settled_by=$3, statement_ref=$4 WHERE id=$5',
        [input.paidOn, input.bankAccountId, actor.id, input.statementRef ?? null, installmentId])
      const { rows: [left] } = await db.query<{ open: number }>(
        'SELECT count(*)::int AS open FROM hammer_one.finance_installments WHERE title_id=$1 AND paid_on IS NULL', [installment.titleId])
      await db.query('UPDATE hammer_one.finance_titles SET status=$1, updated_at=now() WHERE id=$2', [left.open ? 'partial' : 'paid', installment.titleId])
      await audit(db, actor, 'finance', 'Parcela baixada', `${title.counterparty} · parcela ${installment.number}`, { financeTitleId: installment.titleId }, {
        entityId: installmentId, amount: Number(installment.amount),
        changes: [{ field: 'Situação da parcela', before: 'Em aberto', after: 'Baixada' }],
      })
    })
  }

  async cancel(actor: Actor, id: string) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      requireArea(access, 'financeiro')
      const title = await this.lockedTitle(db, access, id)
      requireAccess(access.can(financeResource, 'update', title.target))
      if (title.status !== 'open') throw new ConflictException('Só títulos sem baixa podem ser cancelados.')
      await db.query('UPDATE hammer_one.finance_titles SET status=\'cancelled\', updated_at=now() WHERE id=$1', [id])
      await audit(db, actor, 'finance', 'Título cancelado', title.counterparty, { financeTitleId: id })
    })
  }

  async saveBankAccount(actor: Actor, input: { name: string; bank: string }) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      requireAccess(access.hasAction(financeResource, 'execute'))
      await db.query('INSERT INTO hammer_one.bank_accounts (id, name, bank) VALUES ($1,$2,$3)', [randomUUID(), input.name, input.bank])
      await audit(db, actor, 'finance', 'Conta bancária cadastrada', `${input.name} · ${input.bank}`)
    })
  }

  async saveCategory(actor: Actor, input: { code: string; name: string; kind: 'income' | 'expense' }) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      requireAccess(access.hasAction(financeResource, 'execute'))
      await db.query('INSERT INTO hammer_one.finance_categories (id, code, name, kind) VALUES ($1,$2,$3,$4)', [randomUUID(), input.code, input.name, input.kind])
      await audit(db, actor, 'finance', 'Categoria cadastrada', `${input.code} · ${input.name}`)
    })
  }

  /** Lê o extrato e sugere parcelas; a baixa continua sendo uma decisão de quem tem permissão de execução. */
  async reconcile(actor: Actor, content: string) {
    return transaction(this.database.pool, async db => {
      const access = await this.readAccess(actor)(db)
      requireAccess(access.hasAction(financeResource, 'execute'))
      const lines = parseOfx(content)
      if (!lines.length) throw new BadRequestException('Nenhuma transação encontrada no arquivo OFX.')
      const { rows } = await db.query<{ id: string; kind: TitleKind; dueDate: string; amount: string; unitId: string; createdBy: string; counterparty: string }>(`
        SELECT i.id, t.kind, to_char(i.due_date, 'YYYY-MM-DD') AS "dueDate", i.amount::text AS amount, t.unit_id AS "unitId",
          t.created_by AS "createdBy", t.counterparty
        FROM hammer_one.finance_installments i JOIN hammer_one.finance_titles t ON t.id = i.title_id
        WHERE i.paid_on IS NULL AND t.status IN ('open','partial') AND t.approval_status IN ('approved','notRequired')
      `)
      const open = rows.filter(row => access.can(financeResource, 'execute', titleTarget(access, row.unitId, row.createdBy)))
      const matches = matchStatement(lines, open.map(row => ({ id: row.id, kind: row.kind, dueDate: row.dueDate, cents: toCents(row.amount) })))
      return { lines: matches.map(match => ({ ...match.line, installmentId: match.installmentId,
        counterparty: open.find(row => row.id === match.installmentId)?.counterparty })) }
    }, true)
  }
}
