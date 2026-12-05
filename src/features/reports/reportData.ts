import type { WorkspaceContext } from '../../app/context'
import { orgTypes, requestStatuses } from '../../domain/model'
import type { DemoState } from '../../domain/model'
import { requestTarget } from '../../domain/requests'
import { normalize } from '../../ui/components'

type ReportId = 'usuarios' | 'unidades' | 'aprovacoes'
type ReportRow = { id: string; status: string; values: string[] }

export type Report = {
  id: ReportId
  name: string
  description: string
  columns: string[]
  statuses: Record<string, string>
  rows: ReportRow[]
}

const dateFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'UTC' })

export function getReports(state: DemoState, can: WorkspaceContext['can'], mode: 'demo' | 'pilot' = 'demo'): Report[] {
  if (!can('relatorios', 'read')) return []
  const reports: Report[] = []

  if (can('users', 'read')) {
    reports.push({
      id: 'usuarios',
      name: 'Usuários',
      description: 'Contas cadastradas neste ambiente.',
      columns: ['Nome', 'E-mail'],
      statuses: { active: 'Ativo', inactive: 'Inativo' },
      rows: state.users.map(user => ({
        id: user.id,
        status: user.active ? 'active' : 'inactive',
        values: [user.name, user.email],
      })),
    })
  }

  if (can('organization', 'read')) {
    const names = new Map(state.org.map(unit => [unit.id, unit.name]))
    reports.push({
      id: 'unidades',
      name: 'Estrutura organizacional',
      description: 'Unidades cadastradas e seus vínculos na estrutura.',
      columns: ['Unidade', 'Código', 'Tipo', 'Unidade superior'],
      statuses: { active: 'Ativa', inactive: 'Inativa' },
      rows: state.org.map(unit => ({
        id: unit.id,
        status: unit.active ? 'active' : 'inactive',
        values: [unit.name, unit.code, orgTypes[unit.type], names.get(unit.parentId) ?? '—'],
      })),
    })
  }

  const approvals = state.approvals.filter(item => mode === 'demo' || can('approvals', 'read', requestTarget(state, item)))
  if (can('approvals', 'read') || (mode === 'pilot' && approvals.length)) {
    reports.push({
      id: 'aprovacoes',
      name: 'Aprovações',
      description: 'Solicitações registradas na central de aprovações.',
      columns: ['Solicitação', 'Equipe', 'Data'],
      statuses: requestStatuses,
      rows: approvals.map(item => ({
        id: item.id,
        status: item.status,
        values: [item.title, item.team, dateFormat.format(new Date(item.date))],
      })),
    })
  }

  return reports
}

export function filterReport(report: Report, search: string, status: string) {
  const query = normalize(search)
  return report.rows.filter(row => (status === 'all' || status === row.status) &&
    row.values.some(value => normalize(value).includes(query)))
}

export function reportCsv(report: Report, rows: ReportRow[]) {
  const values = rows.map(row => [...row.values, report.statuses[row.status]])
  return '\uFEFF' + [[...report.columns, 'Status'], ...values]
    .map(row => row.map(csvCell).join(';'))
    .join('\r\n')
}

function csvCell(value: string) {
  const formula = /^(?:[\t\r\n]|[\s\p{C}]*[=+\-@＝＋－＠])/u
  const escaped = formula.test(value) ? `'${value}` : value
  return `"${escaped.replaceAll('"', '""')}"`
}
