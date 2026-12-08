import { activeDate } from './access'
import type { WorkspaceState } from './model'

const label = new Intl.DateTimeFormat('pt-BR', { month: 'short', year: '2-digit', timeZone: 'UTC' })

type SeriesRecord = Pick<WorkspaceState['workRecords'][number], 'book' | 'status' | 'date' | 'number' | 'kind'>

export function financeSeries(state: Pick<WorkspaceState, 'settings'> & { workRecords: readonly SeriesRecord[] }, now = new Date()) {
  const byMonth = new Map<string, { income: number; costs: number }>()
  let end = activeDate(state.settings.timeZone, now).slice(0, 7)
  for (const row of state.workRecords) {
    if (row.book !== 'financeiro' || row.status === 'closed' || !row.date) continue
    const month = row.date.slice(0, 7)
    const total = byMonth.get(month) ?? { income: 0, costs: 0 }
    const cents = Math.round(Number(row.number) * 100)
    if (row.kind === 'Conta a receber') total.income += cents
    else total.costs += cents
    byMonth.set(month, total)
    if (month > end) end = month
  }
  const last = new Date(end + '-01T00:00:00Z')
  return Array.from({ length: 12 }, (_, position) => {
    const month = new Date(last)
    month.setUTCMonth(last.getUTCMonth() + position - 11)
    const total = byMonth.get(month.toISOString().slice(0, 7))
    return { month: label.format(month), income: (total?.income ?? 0) / 100_000, costs: (total?.costs ?? 0) / 100_000 }
  })
}
