import { openStages } from '../../domain/contracts'
import type { Deal } from '../../domain/crm'

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const shortDate = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'UTC' })
const monthDate = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })

export const money = (value: number) => currency.format(value / 100)
export const amount = (row: { value: string }) => Math.round(Number(row.value) * 100)
export const total = (rows: { value: string }[]) => rows.reduce((sum, row) => sum + amount(row), 0)
export const displayDate = (date: string) => shortDate.format(new Date(`${date}T00:00:00Z`))
export const displayMonth = (date: string) => monthDate.format(new Date(`${date}T00:00:00Z`))
export const monthOf = (date: string) => date.slice(0, 7)

export function forecastSignal(row: Deal, today: string) {
  if (!row.expectedClose || !openStages.includes(row.stage)) return undefined
  const days = (Date.parse(row.expectedClose) - Date.parse(today)) / 86_400_000
  if (days < 0) return { label: 'Atrasada', tone: 'late' }
  if (days <= 7) return { label: days === 0 ? 'Vence hoje' : 'Próxima do prazo', tone: 'soon' }
  return { label: 'No prazo', tone: 'on-time' }
}

export function pipelineMetrics(rows: Deal[], today: string) {
  const open = rows.filter(row => openStages.includes(row.stage))
  const closed = rows.filter(row => !openStages.includes(row.stage) && monthOf(row.closedOn ?? '') === monthOf(today))
  const won = closed.filter(row => row.stage === 'won')
  return {
    value: total(open), monthly: total(open.filter(row => monthOf(row.expectedClose) === monthOf(today))),
    active: open.length, overdue: open.filter(row => forecastSignal(row, today)?.tone === 'late').length,
    wonValue: total(won), conversion: closed.length ? won.length / closed.length : undefined,
  }
}
