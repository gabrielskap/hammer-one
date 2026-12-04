import { describe, expect, it } from 'vitest'
import { seed } from '../../api/fixtures'
import { filterReport, getReports, reportCsv } from './reportData'

describe('relatórios demonstrativos', () => {
  it('combina a permissão de relatórios com as permissões de origem', () => {
    expect(getReports(seed, resource => resource === 'users')).toEqual([])
    const reports = getReports(seed, resource => ['relatorios', 'approvals'].includes(resource))
    expect(reports.map(report => report.id)).toEqual(['aprovacoes'])
    expect(reports[0].rows).toHaveLength(seed.approvals.length)
    expect(reports[0].rows[0].values).not.toContain(seed.users[1].name)
  })

  it('combina pesquisa sem acentos e filtro de status', () => {
    const report = getReports(seed, () => true).find(item => item.id === 'usuarios')!
    expect(filterReport(report, 'andre', 'active').map(row => row.id)).toEqual(['andre'])
    expect(filterReport(report, 'andre', 'inactive')).toEqual([])
    expect(filterReport(report, 'hammer.example', 'inactive').map(row => row.id)).toEqual(['beatriz'])
  })

  it('exporta o recorte filtrado com cabeçalho e status', () => {
    const report = getReports(seed, () => true).find(item => item.id === 'usuarios')!
    const rows = filterReport(report, '', 'inactive')

    expect(reportCsv(report, rows)).toBe(
      '\uFEFF"Nome";"E-mail";"Status"\r\n"Beatriz Lima";"beatriz@hammer.example";"Inativo"',
    )
  })

  it('neutraliza fórmulas e protege aspas, delimitadores e quebras de linha', () => {
    const report = getReports(seed, () => true).find(item => item.id === 'usuarios')!
    const csv = reportCsv(report, [
      { id: 'one', status: 'active', values: [' \u200B=1+1', 'Demo;"Equipe"\nLinha'] },
      { id: 'two', status: 'inactive', values: ['＋1+1', '\tTexto'] },
    ])

    expect(csv).toContain('"\' \u200B=1+1";"Demo;""Equipe""\nLinha";"Ativo"')
    expect(csv).toContain('"\'＋1+1";"\'\tTexto";"Inativo"')
  })
})
