import { z } from 'zod'
import { dealInputSchema, dealStages, type DealStage } from './contracts'

export const crmStageLabels: Record<DealStage, string> = { ...dealStages, won: 'Fechado/Ganho', lost: 'Fechado/Perdido' }
export const crmStages = Object.keys(dealStages) as DealStage[]
export const activityTypes = ['Reunião', 'Ligação', 'Tarefa'] as const
export const proposalStatuses = { draft: 'Rascunho', sent: 'Enviada', accepted: 'Aceita', declined: 'Recusada' } as const

const identifier = z.string().min(1).max(120)
const calendarDate = z.iso.date().refine(value => !value.startsWith('0000'), 'Informe uma data válida.')
const optionalDate = z.union([z.literal(''), calendarDate])
const text = z.string().trim().max(6000)
const title = z.string().trim().min(2, 'Informe um título.').max(120)
const recipient = z.union([z.literal(''), z.email('Informe um e-mail válido.').max(254)])

export const crmEntryInputSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('proposal'), dealId: identifier, previousId: identifier.optional(), title,
    date: optionalDate, value: dealInputSchema.shape.value, notes: text, recipient }),
  z.strictObject({ kind: z.literal('activity'), clientId: identifier, type: z.enum(activityTypes), title, date: calendarDate, notes: text }),
  z.strictObject({ kind: z.literal('goal'), unitId: identifier, title, date: calendarDate, value: dealInputSchema.shape.value }),
])
export type CrmEntryInput = z.infer<typeof crmEntryInputSchema>

export const crmEntryTransitionSchema = z.strictObject({ status: z.enum(['sent', 'accepted', 'declined', 'done']) })
export type CrmEntryTransition = z.infer<typeof crmEntryTransitionSchema>['status']

export const crmEntrySchema = z.object({
  id: z.string(), kind: z.enum(['proposal', 'activity', 'goal']), title: z.string(), date: z.string(), value: z.string(), notes: z.string(),
  dealId: z.string().nullable(), clientId: z.string().nullable(), previousId: z.string().nullable(), revision: z.number(),
  status: z.enum(['draft', 'sent', 'accepted', 'declined', 'pending', 'done', 'active']), recipient: z.string(),
  sentOn: z.string().nullable(), type: z.string(), ownerId: z.string(), unitId: z.string(), canUpdate: z.boolean(), superseded: z.boolean(),
})
export type CrmEntry = z.infer<typeof crmEntrySchema>

export const crmOverviewSchema = z.object({
  clients: z.array(z.object({ id: z.string(), name: z.string(), document: z.string(), segment: z.string(), contactName: z.string(),
    contactEmail: z.string(), ownerId: z.string(), unitId: z.string() })),
  deals: z.array(z.object({ id: z.string(), clientId: z.string(), title: z.string(), stage: z.enum(crmStages), value: z.string(),
    expectedClose: z.string(), closedOn: z.string().optional(), lostReason: z.string(), ownerId: z.string(), ownerName: z.string().optional(),
    unitId: z.string(), canMove: z.boolean() })),
  units: z.array(z.object({ id: z.string(), name: z.string() })),
  canCreate: z.boolean(),
})
export type CrmOverview = z.infer<typeof crmOverviewSchema>
export type Deal = CrmOverview['deals'][number]
export type Client = CrmOverview['clients'][number]
