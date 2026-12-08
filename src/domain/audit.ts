import { z } from 'zod'
import { eventSchema } from './model'

export const auditCategories = eventSchema.shape.category.options

/** Filtros da auditoria do piloto. Datas no fuso do workspace, intervalo inclusivo. */
export const auditQuerySchema = z.object({
  category: z.enum(auditCategories).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  before: z.string().regex(/^\d{1,18}$/).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
}).refine(query => !query.from || !query.to || query.from <= query.to, { path: ['to'], error: 'O fim do período deve ser igual ou posterior ao início.' })

export type AuditQuery = z.infer<typeof auditQuerySchema>

export const auditPageSchema = z.object({ events: z.array(eventSchema), next: z.string().optional() })
export type AuditPage = z.infer<typeof auditPageSchema>
