import { z } from 'zod'
import { toCents } from './billing'

/**
 * Fase 2 — Compras. Regras PROVISÓRIAS, a validar com a Hammer:
 * solicitação → cotações → aprovação → pedido → recebimento, que gera a conta a pagar.
 * - até `singleQuoteCents` basta 1 cotação; acima, `minimumQuotes` cotações de fornecedores diferentes;
 * - quem solicitou não aprova; a cotação escolhida é a de menor valor, salvo justificativa.
 */
export const singleQuoteCents = 1_000_00
export const minimumQuotes = 3

export const purchaseStatuses = {
  quoting: 'Em cotação', approved: 'Aprovada', ordered: 'Pedido emitido', received: 'Recebida', rejected: 'Reprovada', cancelled: 'Cancelada',
} as const
export type PurchaseStatus = keyof typeof purchaseStatuses

const money = z.string().trim().transform(value => (value.includes(',') ? value.replace(/\./g, '') : value).replace(',', '.'))
  .refine(value => /^\d{1,10}(\.\d{1,2})?$/.test(value) && Number(value) > 0, 'Informe um valor maior que zero, com até duas casas decimais.')

export const purchaseRequestInputSchema = z.strictObject({
  title: z.string().trim().min(4, 'Descreva o item ou serviço.').max(100),
  description: z.string().trim().max(600),
  unitId: z.string().min(1, 'Selecione o centro de custo ou unidade.'),
  categoryId: z.string().min(1, 'Selecione a categoria de despesa.'),
  neededBy: z.union([z.literal(''), z.iso.date()]),
})
export type PurchaseRequestInput = z.infer<typeof purchaseRequestInputSchema>

export const supplierInputSchema = z.strictObject({
  name: z.string().trim().min(2, 'Informe o nome do fornecedor.').max(120),
  cnpj: z.string().trim().transform(value => value.replace(/[./\s-]/g, '').toUpperCase())
    .refine(value => /^[A-Z0-9]{12}[0-9]{2}$/.test(value), 'Informe um CNPJ com 14 caracteres.'),
  category: z.string().trim().min(2, 'Informe a categoria.').max(80),
  contact: z.string().trim().min(2, 'Informe o contato.').max(160),
})
export type SupplierInput = z.infer<typeof supplierInputSchema>

export const quoteInputSchema = z.strictObject({
  supplier: z.string().trim().min(2, 'Informe o fornecedor.').max(120).optional(),
  supplierId: z.uuid().optional(),
  amount: money,
  deliveryDays: z.coerce.number().int().min(0).max(365),
  notes: z.string().trim().max(300),
}).refine(input => input.supplierId || input.supplier, { path: ['supplierId'], message: 'Selecione o fornecedor.' })
export type QuoteInput = z.infer<typeof quoteInputSchema>

export const purchaseDecisionSchema = z.strictObject({
  decision: z.enum(['approved', 'rejected']),
  quoteId: z.string().optional(),
  justification: z.string().trim().max(300).default(''),
})
export const receiptInputSchema = z.strictObject({
  receivedOn: z.iso.date(), firstDueDate: z.iso.date(), installments: z.coerce.number().int().min(1).max(12), documentRef: z.string().trim().max(60),
})

export type Quote = { id: string; supplier: string; amount: string }

/** Confere cotações suficientes e a escolha; retorna o motivo do bloqueio, se houver. */
export function quoteBlock(quotes: Quote[], chosenId: string | undefined, justification: string) {
  const chosen = quotes.find(quote => quote.id === chosenId)
  if (!chosen) return 'Selecione a cotação vencedora.'
  const suppliers = new Set(quotes.map(quote => quote.supplier.trim().toLocaleLowerCase('pt-BR')))
  if (toCents(chosen.amount) > singleQuoteCents && suppliers.size < minimumQuotes) {
    return `Compras acima de R$ ${singleQuoteCents / 100} exigem ${minimumQuotes} cotações de fornecedores diferentes.`
  }
  const lowest = Math.min(...quotes.map(quote => toCents(quote.amount)))
  if (toCents(chosen.amount) > lowest && justification.length < 10) return 'Justifique a escolha de uma cotação que não é a de menor valor.'
  return undefined
}
