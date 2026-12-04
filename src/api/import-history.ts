import { z } from 'zod'

export const importHistoryStorageKey = 'hammer-one:import-simulations:v1'

const count = z.number().int().nonnegative()
const simulationSchema = z.object({
  id: z.string().min(1),
  sourceLabel: z.string().min(1),
  actorName: z.string().min(1),
  createdAt: z.iso.datetime(),
  summary: z.object({ valid: count, duplicate: count, invalid: count }),
})

export type ImportSimulation = z.infer<typeof simulationSchema>
type HistoryStorage = Pick<Storage, 'getItem' | 'setItem'>

export function readImportHistory(storage: Pick<Storage, 'getItem'>): ImportSimulation[] {
  try {
    const raw = storage.getItem(importHistoryStorageKey)
    const result = z.array(simulationSchema).safeParse(raw ? JSON.parse(raw) : [])
    return result.success ? result.data : []
  } catch {
    return []
  }
}

export async function recordImportSimulation(storage: HistoryStorage, details: Omit<ImportSimulation, 'id' | 'createdAt'>) {
  function record() {
    const entry = simulationSchema.parse({ ...details, id: crypto.randomUUID(), createdAt: new Date().toISOString() })
    const history = [entry, ...readImportHistory(storage)].slice(0, 50)
    storage.setItem(importHistoryStorageKey, JSON.stringify(history))
    return history
  }
  try {
    if (globalThis.navigator?.locks) {
      return await navigator.locks.request(importHistoryStorageKey, async () => record())
    }
    return record()
  } catch {
    throw new Error('Não foi possível registrar a simulação neste navegador.')
  }
}
