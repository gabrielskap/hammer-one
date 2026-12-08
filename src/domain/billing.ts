import { z } from 'zod'

/**
 * Fase 1 — projeto até o faturamento (HO-04). Regras PROVISÓRIAS, a validar com a Hammer:
 * - cada projeto tem uma condição de cobrança: UST, ponto de função (PF) ou hora, com preço unitário;
 * - a medição aprovada gera uma previsão de faturamento = quantidade × preço unitário;
 * - horas lançadas entram como pendentes e são aprovadas ou devolvidas por outra conta (sem autoaprovação);
 * - cada pessoa lança no máximo `dailyHoursLimit` horas por dia, somando todos os projetos;
 * - margem = faturamento previsto − (horas aprovadas × custo-hora vigente) − custos lançados.
 */
export const dailyHoursLimit = 12

export const billingModes = { ust: 'UST (Unidade de Serviço Técnico)', pf: 'Ponto de função', hour: 'Hora' } as const
export type BillingMode = keyof typeof billingModes
export const hoursReviewStatuses = { pending: 'Pendente', approved: 'Aprovado', returned: 'Devolvido' } as const
export type HoursReviewStatus = keyof typeof hoursReviewStatuses

/**
 * No estado do workspace os apontamentos usam a situação genérica dos registros:
 * pendente → rascunho, aprovado → em acompanhamento, devolvido → encerrado.
 */
export const hoursRecordStatus = { pending: 'draft', approved: 'tracking', returned: 'closed' } as const satisfies Record<HoursReviewStatus, string>
export const hoursReviewLabel = { draft: 'Pendente de aprovação', tracking: 'Aprovado', closed: 'Devolvido' } as const

const optionalDate =z.union([z.literal(''), z.iso.date('Informe uma data válida.')])
const money = z.string().trim().transform(value => value.replace(',', '.'))
  .refine(value => /^\d{1,10}(\.\d{1,2})?$/.test(value), 'Informe um valor com até duas casas decimais.')

export const billingTermsSchema = z.strictObject({
  clientName: z.string().trim().min(2, 'Informe o cliente.').max(120, 'Use até 120 caracteres.'),
  contractRef: z.string().trim().max(60, 'Use até 60 caracteres.'),
  billingMode: z.enum(Object.keys(billingModes) as BillingMode[], 'Selecione a forma de cobrança.'),
  unitPrice: money,
  startsOn: optionalDate,
  endsOn: optionalDate,
}).refine(terms => !terms.startsOn || !terms.endsOn || terms.endsOn >= terms.startsOn,
  { path: ['endsOn'], error: 'O fim da vigência deve ser igual ou posterior ao início.' })
export type BillingTerms = z.infer<typeof billingTermsSchema>

export const hoursReviewSchema = z.strictObject({ status: z.enum(['approved', 'returned']) })

export const costRateSchema = z.strictObject({
  userId: z.string().min(1),
  validFrom: z.iso.date('Informe a data de início da vigência.'),
  hourlyCost: money,
})
export type CostRate = z.infer<typeof costRateSchema>

export const toCents = (value: string | number) => Math.round(Number(value) * 100)

/** Valor da medição em centavos: quantidade (até 2 casas) × preço unitário. */
export function measurementCents(quantity: string, unitPrice: string) {
  return Math.round(toCents(quantity) * toCents(unitPrice) / 100)
}

/** Custo-hora vigente na data: a taxa de maior `validFrom` que não seja posterior à data. */
export function rateOn(rates: readonly CostRate[], userId: string, date: string) {
  let found: CostRate | undefined
  for (const rate of rates) {
    if (rate.userId === userId && rate.validFrom <= date && (!found || rate.validFrom > found.validFrom)) found = rate
  }
  return found ? toCents(found.hourlyCost) : undefined
}

export type MarginInput = {
  revenueCents: number[]
  costCents: number[]
  hours: { ownerId: string; date: string; hundredths: number; status: HoursReviewStatus }[]
  rates: readonly CostRate[]
}

export function projectMargin({ revenueCents, costCents, hours, rates }: MarginInput) {
  const revenue = revenueCents.reduce((sum, value) => sum + value, 0)
  const costs = costCents.reduce((sum, value) => sum + value, 0)
  let labor = 0
  let approvedHundredths = 0
  let pendingHundredths = 0
  const unpriced = new Set<string>()
  for (const entry of hours) {
    if (entry.status === 'pending') pendingHundredths += entry.hundredths
    if (entry.status !== 'approved') continue
    approvedHundredths += entry.hundredths
    const rate = rateOn(rates, entry.ownerId, entry.date)
    if (rate === undefined) unpriced.add(entry.ownerId)
    else labor += Math.round(rate * entry.hundredths / 100)
  }
  const margin = revenue - labor - costs
  return {
    revenue, labor, costs, margin,
    marginPercent: revenue ? Math.round(margin / revenue * 1000) / 10 : undefined,
    approvedHundredths, pendingHundredths,
    /** Pessoas com horas aprovadas sem custo-hora vigente: a margem fica superestimada até o cadastro. */
    unpricedOwners: [...unpriced],
  }
}

export const projectFinanceSchema = z.object({
  terms: billingTermsSchema.optional(),
  summary: z.object({
    revenue: z.number(), labor: z.number(), costs: z.number(), margin: z.number(), marginPercent: z.number().optional(),
    approvedHundredths: z.number(), pendingHundredths: z.number(), unpricedOwners: z.array(z.string()),
  }).optional(),
  pendingHours: z.array(z.object({
    id: z.string(), ownerId: z.string(), ownerName: z.string(), title: z.string(), date: z.iso.date(), number: z.string(),
  })),
  measurements: z.array(z.object({
    id: z.string(), title: z.string(), ownerId: z.string(), quantity: z.string(), date: z.string(),
    approvedAt: z.iso.datetime().optional(), amountCents: z.number().optional(),
  })),
  canEditTerms: z.boolean(),
  canApproveHours: z.boolean(),
  canApproveMeasurements: z.boolean(),
})
export type ProjectFinance = z.infer<typeof projectFinanceSchema>
