import { activeDate } from '../../domain/access'
import { auditActionLabels as eventTypes, auditModules as modules, formatAuditDescription, formatAuditValue } from '../../domain/audit'
import type { Activity } from '../../domain/model'

export { eventTypes, modules }

export type AuditModule = keyof typeof modules
export const moduleGroups: { label: string; modules: AuditModule[] }[] = [
  { label: 'Financeiro e Compras', modules: ['finance', 'purchases', 'contracts'] },
  { label: 'RH e Folha', modules: ['people', 'payroll'] },
  { label: 'Projetos e Horas', modules: ['projects', 'tasks', 'hours'] },
  { label: 'Sistema e Acessos', modules: ['users', 'profiles', 'settings', 'imports'] },
  { label: 'Workspace', modules: ['requests', 'approvals', 'records'] },
]

export type AuditFilters = { modules: AuditModule[]; event: keyof typeof eventTypes | ''; author: string; from: string; to: string }
export const emptyFilters: AuditFilters = { modules: [], event: '', author: '', from: '', to: '' }
export const unknownAuthor = 'Autor não registrado'

export type AuditRow = Activity & { summary: string; value: string; dateLabel: string; timeLabel: string }

export function buildAuditRows(events: Activity[], timeZone: string): AuditRow[] {
  const dateFormat = new Intl.DateTimeFormat('pt-BR', { timeZone, day: '2-digit', month: '2-digit', year: 'numeric' })
  const timeFormat = new Intl.DateTimeFormat('pt-BR', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  return events.map(event => {
    const at = new Date(event.at)
    return {
      ...event,
      summary: formatAuditDescription(event.description ?? event.detail),
      value: event.amount === undefined ? '' : formatAuditValue(event.amount),
      dateLabel: dateFormat.format(at),
      timeLabel: timeFormat.format(at),
    }
  })
}

export const dateShortcuts = { today: 'Hoje', week: 'Últimos 7 dias', month: 'Este mês' } as const
export type DateShortcut = keyof typeof dateShortcuts

export function getAuditPeriod(shortcut: DateShortcut, timeZone: string, now = new Date()) {
  const today = activeDate(timeZone, now)
  if (shortcut === 'today') return { from: today, to: today }
  const calendar = new Date(today + 'T00:00:00.000Z')
  if (shortcut === 'week') {
    calendar.setUTCDate(calendar.getUTCDate() - 6)
    return { from: calendar.toISOString().slice(0, 10), to: today }
  }
  calendar.setUTCMonth(calendar.getUTCMonth() + 1, 0)
  return { from: today.slice(0, 7) + '-01', to: calendar.toISOString().slice(0, 10) }
}
