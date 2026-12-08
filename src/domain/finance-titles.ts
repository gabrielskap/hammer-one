import { z } from 'zod'
import { toCents } from './billing'

/**
 * Fase 2 — Financeiro (HO-08). Regras PROVISÓRIAS, a validar com a Hammer:
 * - título a pagar ou a receber, com uma ou mais parcelas mensais;
 * - título a pagar precisa de aprovação; acima de `secondApprovalCents` precisa de duas aprovações de pessoas diferentes;
 * - segregação: quem cadastrou não aprova; quem aprovou não executa a baixa;
 * - baixa por parcela, com conta bancária; conciliação por extrato OFX sugere a parcela pelo valor e data (±3 dias).
 */
export const secondApprovalCents = 10_000_00
export const reconcileDays = 3

export const titleKinds = { payable: 'Conta a pagar', receivable: 'Conta a receber' } as const
export type TitleKind = keyof typeof titleKinds
export const titleStatuses = { open: 'Em aberto', partial: 'Parcialmente baixado', paid: 'Liquidado', cancelled: 'Cancelado' } as const
export type TitleStatus = keyof typeof titleStatuses
export const approvalStatuses = { pending: 'Aguardando aprovação', approved: 'Aprovado', rejected: 'Reprovado', notRequired: 'Sem aprovação' } as const
export type ApprovalStatus = keyof typeof approvalStatuses

/** Aceita "1234.56", "1234,56" e "1.234,56" (pontos de milhar só quando há vírgula decimal). */
const money = z.string().trim().transform(value => (value.includes(',') ? value.replace(/\./g, '') : value).replace(',', '.'))
  .refine(value => /^\d{1,10}(\.\d{1,2})?$/.test(value) && Number(value) > 0, 'Informe um valor maior que zero, com até duas casas decimais.')

export const financeTitleInputSchema = z.strictObject({
  kind: z.enum(['payable', 'receivable']),
  counterparty: z.string().trim().min(2, 'Informe a contraparte.').max(120),
  categoryId: z.string().min(1, 'Selecione a categoria.'),
  unitId: z.string().min(1, 'Selecione o centro de custo ou unidade.'),
  documentRef: z.string().trim().max(60),
  description: z.string().trim().max(600),
  total: money,
  issueDate: z.iso.date('Informe a data de emissão.'),
  firstDueDate: z.iso.date('Informe o primeiro vencimento.'),
  installments: z.coerce.number().int().min(1, 'Use ao menos 1 parcela.').max(60, 'Use até 60 parcelas.'),
}).refine(input => input.firstDueDate >= input.issueDate, { path: ['firstDueDate'], error: 'O vencimento deve ser igual ou posterior à emissão.' })
export type FinanceTitleInput = z.infer<typeof financeTitleInputSchema>

export const categoryInputSchema = z.strictObject({
  code: z.string().trim().min(1).max(20), name: z.string().trim().min(2).max(80), kind: z.enum(['income', 'expense']),
})
export const bankAccountInputSchema = z.strictObject({ name: z.string().trim().min(2).max(80), bank: z.string().trim().min(2).max(80) })
export const settleInputSchema = z.strictObject({ bankAccountId: z.string().min(1, 'Selecione a conta bancária.'), paidOn: z.iso.date() })
export const approvalDecisionSchema = z.strictObject({ decision: z.enum(['approved', 'rejected']) })

/** Divide o total em parcelas mensais; a diferença de arredondamento fica na última. */
export function splitInstallments(totalCents: number, count: number, firstDueDate: string) {
  const base = Math.floor(totalCents / count)
  const [year, month, day] = firstDueDate.split('-').map(Number)
  return Array.from({ length: count }, (_, index) => {
    const target = new Date(Date.UTC(year, month - 1 + index, 1))
    const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate()
    target.setUTCDate(Math.min(day, lastDay))
    return { number: index + 1, dueDate: target.toISOString().slice(0, 10), cents: index === count - 1 ? totalCents - base * (count - 1) : base }
  })
}

export function requiredApprovals(kind: TitleKind, totalCents: number) {
  if (kind === 'receivable') return 0
  return totalCents > secondApprovalCents ? 2 : 1
}

/** Verifica a segregação de funções antes de uma aprovação. Retorna o motivo do bloqueio, se houver. */
export function approvalBlock(input: { actorId: string; createdBy: string; approvers: string[] }) {
  if (input.actorId === input.createdBy) return 'Quem cadastrou o título não pode aprová-lo.'
  if (input.approvers.includes(input.actorId)) return 'Cada aprovação precisa ser de uma pessoa diferente.'
  return undefined
}

export function settleBlock(input: { actorId: string; approvers: string[]; approval: ApprovalStatus }) {
  if (input.approval === 'pending' || input.approval === 'rejected') return 'O título precisa estar aprovado antes da baixa.'
  if (input.approvers.includes(input.actorId)) return 'Quem aprovou o título não pode executar a baixa.'
  return undefined
}

export type StatementLine = { id: string; date: string; cents: number; memo: string }

/** Lê as transações de um extrato OFX (SGML ou XML). Débitos vêm negativos. */
export function parseOfx(content: string): StatementLine[] {
  const lines: StatementLine[] = []
  for (const block of content.split(/<STMTTRN>/i).slice(1)) {
    const field = (name: string) => new RegExp(`<${name}>([^<\\r\\n]*)`, 'i').exec(block)?.[1]?.trim() ?? ''
    const posted = field('DTPOSTED')
    const amount = field('TRNAMT').replace(',', '.')
    if (!/^\d{8}/.test(posted) || !/^-?\d+(\.\d+)?$/.test(amount)) continue
    lines.push({
      id: field('FITID') || `${posted}-${amount}-${lines.length}`,
      date: `${posted.slice(0, 4)}-${posted.slice(4, 6)}-${posted.slice(6, 8)}`,
      cents: toCents(amount),
      memo: field('MEMO') || field('NAME'),
    })
  }
  return lines
}

export type OpenInstallment = { id: string; kind: TitleKind; dueDate: string; cents: number }

const days = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000

/** Sugere uma parcela em aberto para cada linha: mesmo valor (sinal pelo tipo) e vencimento a até `reconcileDays` dias. */
export function matchStatement(lines: StatementLine[], open: OpenInstallment[]) {
  const used = new Set<string>()
  return lines.map(line => {
    const kind: TitleKind = line.cents < 0 ? 'payable' : 'receivable'
    const candidates = open.filter(item => !used.has(item.id) && item.kind === kind && item.cents === Math.abs(line.cents) &&
      days(item.dueDate, line.date) <= reconcileDays).sort((a, b) => days(a.dueDate, line.date) - days(b.dueDate, line.date))
    const match = candidates[0]
    if (match) used.add(match.id)
    return { line, installmentId: match?.id }
  })
}

const installmentSchema = z.object({
  id: z.string(), titleId: z.string(), number: z.number(), dueDate: z.iso.date(), amount: z.string(),
  paidOn: z.iso.date().nullable(), bankAccountId: z.string().nullable(),
})
export const financeOverviewSchema = z.object({
  titles: z.array(z.object({
    id: z.string(), kind: z.enum(['payable', 'receivable']), counterparty: z.string(), categoryId: z.string(), categoryName: z.string(),
    unitId: z.string(), unitName: z.string(), documentRef: z.string(), description: z.string(), total: z.string(), issueDate: z.iso.date(),
    createdBy: z.string(), createdByName: z.string(), status: z.enum(['open', 'partial', 'paid', 'cancelled']),
    approval: z.enum(['pending', 'approved', 'rejected', 'notRequired']), requiredApprovals: z.number(), purchaseId: z.string().nullable(),
    installments: z.array(installmentSchema),
    approvals: z.array(z.object({ titleId: z.string(), approverId: z.string(), approverName: z.string(), decision: z.string() })),
    canApprove: z.boolean(), canSettle: z.boolean(), canUpdate: z.boolean().default(false),
  })),
  categories: z.array(z.object({ id: z.string(), code: z.string(), name: z.string(), kind: z.enum(['income', 'expense']), active: z.boolean() })),
  bankAccounts: z.array(z.object({ id: z.string(), name: z.string(), bank: z.string(), active: z.boolean() })),
  units: z.array(z.object({ id: z.string(), name: z.string() })),
  canCreate: z.boolean(),
  canManageAccounts: z.boolean(),
})
export type FinanceOverview = z.infer<typeof financeOverviewSchema>

export const reconcileResultSchema = z.object({
  lines: z.array(z.object({
    id: z.string(), date: z.iso.date(), cents: z.number(), memo: z.string(), installmentId: z.string().optional(), counterparty: z.string().optional(),
  })),
})

/** Parcelas em aberto no formato que o gráfico da visão geral já usa. */
export function openInstallmentRecords(overview: FinanceOverview) {
  return overview.titles.filter(title => title.status !== 'cancelled').flatMap(title => title.installments.filter(item => !item.paidOn)
    .map(item => ({ book: 'financeiro' as const, status: 'tracking' as const, date: item.dueDate, number: item.amount, kind: titleKinds[title.kind] })))
}
