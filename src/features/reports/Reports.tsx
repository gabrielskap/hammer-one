import { Download, Search } from 'lucide-react'
import { useState } from 'react'
import { useApp } from '../../app/context'
import { Badge, Button, Empty, PageHeading } from '../../ui/components'
import { filterReport, getReports, reportCsv } from './reportData'
import type { Report } from './reportData'
import { Records } from '../records/Records'
import { workRecordTarget } from '../../domain/work-records'
import './reports.css'

function ReportView({ report, canExport, pilot }: { report: Report; canExport: boolean; pilot: boolean }) {
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')
  const rows = filterReport(report, query, status)
  const statuses = Object.entries(report.statuses)

  function exportRows() {
    if (!canExport || !rows.length) return
    const file = new Blob([reportCsv(report, rows)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(file)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `hammer-one-${pilot ? '' : 'demo-'}${report.id}.csv`
    document.body.append(anchor)
    anchor.click()
    anchor.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return <>
    <dl className="report-summary" aria-label="Resumo do relatório">
      <div className="panel report-stat"><dt>Total de registros</dt><dd>{report.rows.length}</dd></div>
      {statuses.map(([key, label]) => (
        <div className="panel report-stat" key={key}>
          <dt>{label}</dt><dd>{report.rows.filter(row => row.status === key).length}</dd>
        </div>
      ))}
    </dl>
    <section className="panel table-panel report-panel" aria-label={`Relatório de ${report.name.toLocaleLowerCase('pt-BR')}`}>
      <div className="panel-heading report-panel-heading">
        <div><h2>{report.name}</h2><p>{report.description}</p></div>
        {canExport && <Button variant="outline" onClick={exportRows} disabled={!rows.length}><Download size={16} /> Exportar CSV</Button>}
      </div>
      <div className="table-tools report-tools">
        <label className="filter-search">
          <Search size={16} />
          <input type="search" aria-label="Buscar registros" value={query} onChange={event => setQuery(event.target.value)} placeholder="Buscar registros…" />
        </label>
        <select className="compact-select" aria-label="Status do relatório" value={status} onChange={event => setStatus(event.target.value)}>
          <option value="all">Todos os status</option>
          {statuses.map(([key, label]) => <option value={key} key={key}>{label}</option>)}
        </select>
        <span className="report-count" role="status">{rows.length} {rows.length === 1 ? 'registro exibido' : 'registros exibidos'}</span>
      </div>
      {rows.length ? (
        <div className="table-scroll" role="region" aria-label="Tabela do relatório" tabIndex={0}>
          <table>
            <thead><tr>{[...report.columns, 'Status'].map(column => <th scope="col" key={column}>{column}</th>)}</tr></thead>
            <tbody>{rows.map(row => (
              <tr key={row.id}>
                {row.values.map((value, index) => <td key={report.columns[index]}>{value}</td>)}
                <td><Badge tone={row.status === 'active' || row.status === 'approved' ? 'green' : 'neutral'}>{report.statuses[row.status]}</Badge></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <Empty title="Nenhum registro encontrado" description="Revise a busca e o filtro de status." />}
    </section>
  </>
}

export function Reports() {
  const { can, state, mode, user } = useApp()
  const [selectedReport, setSelectedReport] = useState<Report['id']>()
  const reports = getReports(state, can, mode)
  const showGoals = can('relatorios.metas', 'read') || (mode === 'pilot' &&
    (can('relatorios.metas', 'read', workRecordTarget(state, { ownerId: user.id, projectId: '' })) || state.workRecords.some(row => row.book === 'relatorios.metas')))
  const currentReport = reports.find(report => report.id === selectedReport) ?? reports[0]

  return <div className="page-stack">
    <PageHeading title="Relatórios e metas" description={mode === 'pilot' ? 'Consulte os registros permitidos e acompanhe as metas cadastradas.' :
      'Consulte os registros do ambiente de demonstração. As metas corporativas aguardam a definição dos indicadores.'} />
    {currentReport ? <>
      <div className="tabs" role="group" aria-label="Tipos de relatório">
        {reports.map(report => <button type="button" key={report.id} aria-pressed={currentReport.id === report.id} onClick={() => setSelectedReport(report.id)}>{report.name}</button>)}
      </div>
      <ReportView key={currentReport.id} report={currentReport} canExport={can('relatorios', 'export')} pilot={mode === 'pilot'} />
    </> : <section className="panel"><Empty title="Nenhum relatório disponível" description="Os relatórios aparecem conforme as permissões de visualização dos cadastros." /></section>}
    {showGoals && <Records book="relatorios.metas" embedded />}
  </div>
}
