import { z } from 'zod'

/**
 * Fase 3 — Contratos (HO-07) e CRM. Regras PROVISÓRIAS, a validar com a Hammer:
 * - modelos com variáveis {{nome_da_variavel}}; cada alteração cria uma nova versão e as anteriores ficam no histórico;
 * - a emissão grava uma cópia imutável do texto preenchido, ligada à versão do modelo usada;
 * - assinatura registrada manualmente (data e referência do provedor) até a escolha de um provedor de assinatura eletrônica;
 * - aditivos e reajustes são novos documentos ligados ao contrato original;
 * - alerta de vigência a `expiryAlertDays` dias do fim.
 */
export const expiryAlertDays = 30

export const contractStatuses = { draft: 'Rascunho', issued: 'Emitido', signed: 'Assinado', cancelled: 'Cancelado' } as const
export type ContractStatus = keyof typeof contractStatuses
export const contractKinds = { service: 'Prestação de serviços', supply: 'Fornecimento', amendment: 'Aditivo', other: 'Outro' } as const
export type ContractKind = keyof typeof contractKinds

const variable = /\{\{\s*([a-z][a-z0-9_]{0,39})\s*\}\}/g

/** Variáveis do modelo, na ordem em que aparecem, sem repetição. */
export function templateVariables(body: string) {
  return [...new Set([...body.matchAll(variable)].map(match => match[1]))]
}

/** Preenche o modelo; falha se faltar valor para alguma variável. */
export function renderTemplate(body: string, values: Record<string, string>) {
  const missing = templateVariables(body).filter(name => !values[name]?.trim())
  if (missing.length) throw new Error(`Preencha: ${missing.join(', ')}.`)
  return body.replace(variable, (_, name: string) => values[name].trim())
}

export const templateInputSchema = z.strictObject({
  name: z.string().trim().min(3).max(100),
  kind: z.enum(Object.keys(contractKinds) as ContractKind[]),
  body: z.string().trim().min(20, 'Escreva o texto do modelo.').max(60_000)
    .refine(body => !/\{\{(?![\s]*[a-z][a-z0-9_]{0,39}[\s]*\}\})/.test(body), 'Use variáveis no formato {{nome_da_variavel}}, em minúsculas.'),
})
export type TemplateInput = z.infer<typeof templateInputSchema>

export const contractInputSchema = z.strictObject({
  templateId: z.string().min(1, 'Selecione o modelo.'),
  title: z.string().trim().min(3).max(120),
  counterparty: z.string().trim().min(2).max(120),
  unitId: z.string().min(1, 'Selecione a unidade responsável.'),
  startsOn: z.union([z.literal(''), z.iso.date()]),
  endsOn: z.union([z.literal(''), z.iso.date()]),
  adjustmentIndex: z.string().trim().max(40),
  parentId: z.string().optional(),
  values: z.record(z.string().regex(/^[a-z][a-z0-9_]{0,39}$/), z.string().max(2000)),
}).refine(input => !input.startsOn || !input.endsOn || input.endsOn >= input.startsOn, { path: ['endsOn'], error: 'O fim deve ser igual ou posterior ao início.' })
export type ContractInput = z.infer<typeof contractInputSchema>

export const signatureInputSchema = z.strictObject({ signedOn: z.iso.date(), reference: z.string().trim().min(3).max(120) })

/** Dias até o fim da vigência (negativo se vencido) ou `undefined` sem data de fim. */
export function daysToExpiry(endsOn: string, today: string) {
  if (!endsOn) return undefined
  return Math.round((Date.parse(endsOn) - Date.parse(today)) / 86_400_000)
}

// CRM
export const dealStages = {
  lead: 'Lead', qualification: 'Qualificação', proposal: 'Proposta', negotiation: 'Negociação', won: 'Ganho', lost: 'Perdido',
} as const
export type DealStage = keyof typeof dealStages
export const openStages: DealStage[] = ['lead', 'qualification', 'proposal', 'negotiation']

export const clientInputSchema = z.strictObject({
  name: z.string().trim().min(2).max(120),
  document: z.string().trim().max(20).refine(value => !value || validCnpj(value), 'Informe um CNPJ válido ou deixe em branco.'),
  segment: z.string().trim().max(60),
  contactName: z.string().trim().max(120),
  contactEmail: z.union([z.literal(''), z.email('Informe um e-mail válido.')]),
})
export type ClientInput = z.infer<typeof clientInputSchema>

export const dealInputSchema = z.strictObject({
  clientId: z.string().min(1, 'Selecione o cliente.'),
  title: z.string().trim().min(3).max(120),
  value: z.string().trim().transform(value => (value.includes(',') ? value.replace(/\./g, '') : value).replace(',', '.'))
    .refine(value => /^\d{1,10}(\.\d{1,2})?$/.test(value), 'Informe o valor estimado.'),
  expectedClose: z.union([z.literal(''), z.iso.date()]),
  unitId: z.string().min(1),
})
export type DealInput = z.infer<typeof dealInputSchema>
export const stageChangeSchema = z.strictObject({
  stage: z.enum(Object.keys(dealStages) as DealStage[]),
  lostReason: z.string().trim().max(200).default(''),
}).refine(change => change.stage !== 'lost' || change.lostReason.length >= 3, { path: ['lostReason'], error: 'Informe o motivo da perda.' })

/** Valida dígitos verificadores de CNPJ (aceita com ou sem pontuação). */
export function validCnpj(value: string) {
  const digits = value.replace(/\D/g, '')
  if (digits.length !== 14 || /^(\d)\1+$/.test(digits)) return false
  const check = (length: number) => {
    const weights = length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    const sum = weights.reduce((total, weight, index) => total + weight * Number(digits[index]), 0)
    const rest = sum % 11
    return rest < 2 ? 0 : 11 - rest
  }
  return check(12) === Number(digits[12]) && check(13) === Number(digits[13])
}
