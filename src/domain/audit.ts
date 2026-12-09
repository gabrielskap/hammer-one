import { z } from 'zod'
import { bookDefinition, bookStatuses } from './books'
import { auditActions, auditAuthorSchema, eventSchema, type AuditMetadata, type WorkRecordInput } from './model'

export const auditCategories = eventSchema.shape.category.options

export const auditModules: Record<(typeof auditCategories)[number], string> = {
  users: 'Usuários', profiles: 'Perfis', organization: 'Unidades organizacionais', settings: 'Configurações',
  requests: 'Solicitações', approvals: 'Aprovações', projects: 'Projetos', tasks: 'Tarefas de projetos',
  records: 'Registros', hours: 'Horas', imports: 'Importações', finance: 'Financeiro', purchases: 'Compras',
  contracts: 'Contratos', people: 'Pessoas', payroll: 'Folha',
}

export const auditActionLabels: Record<(typeof auditActions)[number], string> = {
  create: 'Criação / Cadastro', update: 'Edição / Atualização', approve: 'Aprovação / Baixa',
  remove: 'Exclusão / Cancelamento', import: 'Importação', other: 'Outros eventos',
}

export const auditActionRules = [
  { action: 'import', pattern: '(^|[^a-z])importa(cao|d[oa]s?)([^a-z]|$)' },
  { action: 'approve', pattern: '(^|[^a-z])(aprovad|devolvid|baixad|reprovad|rejeitad|recusad)[oa]s?([^a-z]|$)' },
  { action: 'remove', pattern: '(^|[^a-z])(excluid|cancelad|removid|desativad|arquivad|inativad)[oa]s?([^a-z]|$)' },
  { action: 'create', pattern: '(^|[^a-z])(criad|cadastrad|registrad|lancad|gerad|iniciad|abert|redigid|incluid|solicitad)[oa]s?([^a-z]|$)' },
  { action: 'update', pattern: '(^|[^a-z])(atualizad|editad|alterad|reativad|vinculad|concluid|enviad|publicad|revisad|movid|emitid|recebid)[oa]s?([^a-z]|$)' },
] as const

export const auditExportLimit = 10_000

export const auditQuerySchema = z.object({
  category: z.enum(auditCategories).optional(),
  categories: z.preprocess(value => typeof value === 'string' ? value.split(',') : value,
    z.array(z.enum(auditCategories)).max(auditCategories.length).optional()),
  action: z.enum(auditActions).optional(),
  author: z.string().trim().min(1).max(160).optional(),
  search: z.string().trim().max(200).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  before: z.string().regex(/^\d{1,18}$/).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
}).refine(query => !query.from || !query.to || query.from <= query.to, { path: ['to'], error: 'O fim do período deve ser igual ou posterior ao início.' })

export type AuditQuery = z.infer<typeof auditQuerySchema>

export const auditPageSchema = z.object({
  events: z.array(eventSchema), next: z.string().optional(), total: z.number().int().nonnegative(), authors: z.array(auditAuthorSchema),
})
export const auditExportSchema = z.object({ events: z.array(eventSchema) })

export function auditSearchTerms(search: string) {
  return search.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR').split(/\s+/).filter(Boolean)
    .map(term => /^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(term) ? term.replaceAll('.', '').replace(',', '.') :
      /^\d+,\d{1,2}$/.test(term) ? term.replace(',', '.') : term)
}

// Formato compartilhado entre a tela, os detalhes e o relatório de auditoria.
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
export const formatAuditValue = (amount: number) => brl.format(amount)

export function formatAuditDescription(detail: string) {
  return detail.replace(/R\$\s*(-?\d+(?:[.,]\d+)*)/g, (original, digits: string) => {
    const canonical = digits.includes(',') ? digits.replaceAll('.', '').replace(',', '.') :
      /^-?\d{1,3}(?:\.\d{3})+$/.test(digits) ? digits.replaceAll('.', '') : digits
    const amount = Number(canonical)
    return Number.isFinite(amount) ? formatAuditValue(amount) : original
  })
}

type RecordSnapshot = Pick<WorkRecordInput, 'title' | 'status' | 'number'>

export function workRecordAudit(input: RecordSnapshot & Pick<WorkRecordInput, 'book'>, previous?: RecordSnapshot): AuditMetadata {
  const amount = bookDefinition(input.book).number === 'money' ? Number(input.number) : undefined
  if (!previous) return { amount }

  const changes: NonNullable<AuditMetadata['changes']> = []
  if (previous.title !== input.title) changes.push({ field: 'Título', before: previous.title, after: input.title })
  if (previous.status !== input.status) {
    const statuses = bookStatuses(input.book)
    changes.push({ field: 'Situação', before: statuses[previous.status], after: statuses[input.status] })
  }
  const before = previous.number ? Number(previous.number) : undefined
  if (amount !== undefined && before !== amount) {
    changes.push({ field: 'Valor', before: before === undefined ? '—' : formatAuditValue(before), after: formatAuditValue(amount) })
  }
  return { amount, changes: changes.length ? changes : undefined }
}
