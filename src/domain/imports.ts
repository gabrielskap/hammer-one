import { z } from 'zod'

export const importDestinations = ['units', 'services'] as const
export const importRowSchema = z.strictObject({
  code: z.string().trim().max(1000),
  name: z.string().trim().max(1000),
  description: z.string().trim().max(1000),
})
const importRows = z.array(importRowSchema).min(1, 'Inclua ao menos uma linha.').max(500)
const common = { format: z.enum(['csv', 'json']), rows: importRows }
export const importBatchSchema = z.discriminatedUnion('destination', [
  z.strictObject({ ...common, destination: z.literal('units'), unitType: z.enum(['branch','department','costCenter','position','team']), parentId: z.string().min(1) }),
  z.strictObject({ ...common, destination: z.literal('services') }),
])
export const importSummarySchema = z.object({
  valid: z.number().int().min(0).max(500), duplicate: z.number().int().min(0).max(500), invalid: z.number().int().min(0).max(500),
})
export const importHistorySchema = z.object({
  id: z.string(), sourceLabel: z.string(), actorName: z.string(), createdAt: z.iso.datetime(), summary: importSummarySchema,
})
export type ImportBatchInput = z.infer<typeof importBatchSchema>
export type PersistedImportBatch = z.infer<typeof importHistorySchema>
export type ImportValues = z.infer<typeof importRowSchema>

export const importLimits = { units: { code: 20, name: 80, description: 240 }, services: { code: 40, name: 100, description: 240 } } as const
export type ImportLimits = (typeof importLimits)[keyof typeof importLimits]

export function validImportRow(values: ImportValues, limits: ImportLimits) {
  return Boolean(values.code) && values.code.length <= limits.code && values.name.length >= 2 &&
    values.name.length <= limits.name && values.description.length <= limits.description
}

export function importResult(rows: ImportValues[], known: Iterable<string>, limits: ImportLimits) {
  const codes = new Set(Array.from(known, code => code.trim().toUpperCase()))
  const summary = { valid: 0, duplicate: 0, invalid: 0 }
  const accepted: { line: number; values: ImportValues }[] = []
  for (const [position, values] of rows.entries()) {
    if (!validImportRow(values, limits)) {
      summary.invalid++
      continue
    }
    const code = values.code.toUpperCase()
    if (codes.has(code)) {
      summary.duplicate++
      continue
    }
    codes.add(code)
    summary.valid++
    accepted.push({ line: position + 1, values })
  }
  return { accepted, summary }
}
