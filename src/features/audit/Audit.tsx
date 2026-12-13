import { ChevronLeft, ChevronRight, Download, FileText } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { flushSync } from 'react-dom'
import { useApp } from '../../app/context'
import { auditKey } from '../../api/client'
import { apiClient } from '../../api/http-client'
import { auditExportLimit, type AuditQuery } from '../../domain/audit'
import { Badge, Button, Empty, ErrorText, IconButton, Loading, Modal, PageHeading, initials } from '../../ui/components'
import { icons } from '../../ui/icons'
import { AuditFilters } from './AuditFilters'
import { buildAuditRows, emptyFilters, eventTypes, modules, unknownAuthor, type AuditFilters as FilterValues, type AuditRow } from './auditData'
import './audit.css'

const pageSize = 10
const numbers = new Intl.NumberFormat('pt-BR')

function Timestamp({ row }: { row: AuditRow }) {
  return <time dateTime={row.at}><span>{row.dateLabel}</span>{' '}<span>às {row.timeLabel}</span></time>
}

function EventSummary({ row }: { row: AuditRow }) {
  const separateValue = row.value && !row.summary.includes(row.value)
  return <div className="audit-event-summary">
    <div className="audit-event-title"><strong>{row.title}</strong><Badge tone="green">{modules[row.category]}</Badge></div>
    {(row.summary || row.value) && <p>
      {row.summary}{row.summary && separateValue && ' · '}{separateValue && <span className="audit-event-value">{row.value}</span>}
    </p>}
  </div>
}

function AuditTable({ rows, onAuthor, onDetail }: {
  rows: AuditRow[]; onAuthor: (id: string) => void; onDetail: (row: AuditRow, trigger: HTMLButtonElement | null) => void
}) {
  return <table className="audit-table" role="table" aria-label="Registros de auditoria">
    <thead role="rowgroup"><tr role="row">
      <th scope="col" role="columnheader">Evento e descrição</th>
      <th scope="col" role="columnheader">Autor da ação</th>
      <th scope="col" role="columnheader">Data e hora</th>
      <th scope="col" role="columnheader"><span className="sr-only">Detalhes</span></th>
    </tr></thead>
    <tbody role="rowgroup">{rows.map(row => {
      const { actor } = row
      const ModuleIcon = row.category === 'finance' ? icons.wallet : row.category === 'people' ? icons.people : icons.audit
      return <tr key={row.id} role="row" onClick={event => onDetail(row, event.currentTarget.querySelector('.audit-inspect'))}>
        <td role="cell" className="audit-event-cell">
          <span className="tile-icon" aria-hidden="true"><ModuleIcon size={18} /></span>
          <EventSummary row={row} />
        </td>
        <td role="cell" className="audit-author-cell">
          {actor ? <button type="button" className="audit-author" aria-label={'Filtrar por ' + actor.name}
            onClick={event => { event.stopPropagation(); onAuthor(actor.id) }}>
            <span className="avatar" aria-hidden="true">{initials(actor.name)}</span>
            <span><strong>{actor.name}</strong>{actor.profile && <small>{actor.profile}</small>}</span>
          </button> : <span className="muted">{unknownAuthor}</span>}
        </td>
        <td role="cell" className="audit-date-cell"><Timestamp row={row} /></td>
        <td role="cell" className="audit-inspect-cell">
          <IconButton className="audit-inspect" label={'Ver detalhes de ' + row.title}
            onClick={event => { event.stopPropagation(); onDetail(row, event.currentTarget) }}><ChevronRight size={18} /></IconButton>
        </td>
      </tr>
    })}</tbody>
  </table>
}

function AuditDetail({ row, timeZone, origin, onClose }: { row: AuditRow; timeZone: string; origin: string; onClose: () => void }) {
  return <Modal placement="right" title="Detalhes do evento" description={row.title} onClose={onClose}>
    <div className="form-body audit-detail">
      <EventSummary row={row} />
      <dl className="audit-detail-facts">
        <div><dt>ID do evento</dt><dd><code>{row.id}</code></dd></div>
        <div><dt>ID do registro</dt><dd>{row.entityId ? <code>{row.entityId}</code> : 'Indisponível'}</dd></div>
        <div><dt>Tipo de evento</dt><dd>{eventTypes[row.action ?? 'other']}</dd></div>
        <div><dt>Origem</dt><dd>{origin}</dd></div>
        <div><dt>Autor da ação</dt><dd>{row.actor?.name ?? unknownAuthor}</dd></div>
        {row.actor?.profile && <div><dt>Perfil</dt><dd>{row.actor.profile}</dd></div>}
        <div><dt>Data e hora</dt><dd><Timestamp row={row} /><small>{timeZone}</small></dd></div>
      </dl>
      <section className="audit-changes" aria-label="Alterações registradas">
        <h3>Alterações registradas</h3>
        {row.changes?.length ? <ul>{row.changes.map((change, index) => <li key={change.field + index}>
          <strong>{change.field}</strong>
          <dl><div><dt>Antes</dt><dd>{change.before}</dd></div><div><dt>Depois</dt><dd>{change.after}</dd></div></dl>
        </li>)}</ul> : <p className="muted">Sem valores de antes e depois para este evento.</p>}
      </section>
    </div>
  </Modal>
}

function AuditPrintSheet({ rows, timeZone, workspaceName, origin }: {
  rows: AuditRow[]; timeZone: string; workspaceName: string; origin: string
}) {
  return <article className="audit-print-sheet" aria-label="Relatório de auditoria">
    <h1>Auditoria</h1>
    <p>{workspaceName} · {origin} · {numbers.format(rows.length)} {rows.length === 1 ? 'registro' : 'registros'} · {timeZone}</p>
    <table>
      <thead><tr><th scope="col">Evento e descrição</th><th scope="col">Autor da ação</th><th scope="col">Data e hora</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.id}>
        <td>
          <EventSummary row={row} />
          <small>ID do evento {row.id}{row.entityId && ' · Registro ' + row.entityId}</small>
          {row.changes?.map((change, index) => <small key={change.field + index}>{change.field} · {change.before} → {change.after}</small>)}
        </td>
        <td>{row.actor?.name ?? unknownAuthor}{row.actor?.profile && <small>{row.actor.profile}</small>}</td>
        <td><Timestamp row={row} /></td>
      </tr>)}</tbody>
    </table>
  </article>
}

export function Audit() {
  const { state } = useApp()
  const { timeZone, workspaceName } = state.settings
  const origin = 'API do Hammer One'
  const [filters, setFilters] = useState(emptyFilters)
  const [query, setQuery] = useState('')
  const [appliedQuery, setAppliedQuery] = useState('')
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined])
  const [selected, setSelected] = useState<AuditRow>()
  const [printRows, setPrintRows] = useState<AuditRow[]>()
  const detailTrigger = useRef<HTMLButtonElement | null>(null)
  const invalidPeriod = Boolean(filters.from && filters.to && filters.from > filters.to)
  const auditQuery: Partial<AuditQuery> = {
    categories: filters.modules, action: filters.event || undefined, author: filters.author || undefined,
    from: filters.from || undefined, to: filters.to || undefined, search: appliedQuery || undefined, limit: pageSize,
  }
  const queryPage = { ...auditQuery, before: cursors.at(-1) }
  const result = useQuery({
    queryKey: [...auditKey, queryPage],
    queryFn: () => apiClient.auditPage(queryPage),
    enabled: !invalidPeriod,
    placeholderData: keepPreviousData,
    networkMode: 'always',
  })
  const loading = !invalidPeriod && (result.isPending || result.isPlaceholderData)
  const rows = !invalidPeriod && !loading && result.data ? buildAuditRows(result.data.events, timeZone) : []
  const total = !invalidPeriod && !loading ? result.data?.total ?? 0 : 0
  const currentPage = cursors.length
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const csv = useMutation({
    mutationFn: apiClient.auditCsv,
    onSuccess: file => {
      const url = URL.createObjectURL(file)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = 'hammer-one-auditoria.csv'
      document.body.append(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    },
  })
  const print = useMutation({
    mutationFn: apiClient.auditPrintData,
    onSuccess: ({ events }) => {
      flushSync(() => setPrintRows(buildAuditRows(events, timeZone)))
      window.print()
    },
  })

  useEffect(() => {
    if (query === appliedQuery) return
    const timer = window.setTimeout(() => { setAppliedQuery(query); setCursors([undefined]) }, 250)
    return () => window.clearTimeout(timer)
  }, [query, appliedQuery])

  useEffect(() => {
    const finish = () => setPrintRows(undefined)
    window.addEventListener('afterprint', finish)
    return () => window.removeEventListener('afterprint', finish)
  }, [])

  function updateFilters(update: Partial<FilterValues>) {
    setFilters(previous => ({ ...previous, ...update }))
    setCursors([undefined])
  }

  function updateQuery(value: string) {
    setQuery(value)
    if (!value) { setAppliedQuery(''); setCursors([undefined]) }
  }

  function clearFilters() {
    updateQuery('')
    setFilters(emptyFilters)
  }

  function inspect(row: AuditRow, trigger: HTMLButtonElement | null) {
    detailTrigger.current = trigger
    setSelected(row)
  }

  function closeDetail() {
    setSelected(undefined)
    const trigger = detailTrigger.current
    requestAnimationFrame(() => trigger?.focus())
  }

  const exportDisabled = !rows.length || query !== appliedQuery
  const nextCursor = !loading && !invalidPeriod ? result.data?.next : undefined
  const start = (currentPage - 1) * pageSize
  const count = rows.length === 0 ? '0 registros encontrados' :
    'Exibindo ' + numbers.format(start + 1) + '–' + numbers.format(start + rows.length) + ' de ' +
    numbers.format(total) + (total === 1 ? ' registro' : ' registros')

  return <>
    <div className="page-stack audit-page">
      <PageHeading title="Auditoria" description="Investigue as operações do workspace e exporte os registros do recorte escolhido."
        action={<div className="audit-export">
          <Button className="audit-export-csv" onClick={() => csv.mutate(auditQuery)} disabled={exportDisabled || csv.isPending}>
            <Download size={16} aria-hidden="true" /> {csv.isPending ? 'Preparando CSV…' : 'Exportar CSV'}
          </Button>
          <Button variant="outline" onClick={() => print.mutate(auditQuery)} disabled={exportDisabled || print.isPending}>
            <FileText size={16} aria-hidden="true" /> {print.isPending ? 'Preparando PDF…' : 'Exportar PDF'}
          </Button>
        </div>} />
      <AuditFilters filters={filters} query={query} authors={result.data?.authors ?? []} timeZone={timeZone}
        onFilters={updateFilters} onQuery={updateQuery} onClear={clearFilters} />
      <ErrorText error={csv.error ?? print.error} />
      <section className="panel audit-results" aria-label="Resultados de auditoria">
        <div className="panel-heading"><h2>Registros de auditoria</h2></div>
        {loading ? <Loading label="Carregando auditoria…" /> : rows.length > 0 ?
          <AuditTable rows={rows} onAuthor={author => updateFilters({ author })} onDetail={inspect} /> :
          <Empty title={result.isError && !invalidPeriod ? 'Auditoria indisponível' : 'Nenhum registro encontrado'}
            description={result.isError && !invalidPeriod ? 'Tente carregar os registros novamente.' : 'Revise os filtros ou tente outro termo de busca.'}
            action={result.isError && !invalidPeriod ? <Button variant="outline" onClick={() => void result.refetch()}>Tentar novamente</Button> : undefined} />}
        {!invalidPeriod && <ErrorText error={result.error} />}
        {!loading && <footer className="table-pagination audit-pagination">
          <div className="audit-count">
            <span role="status">{count}</span>
            {total > auditExportLimit && <small>Exportações incluem até {numbers.format(auditExportLimit)} eventos do recorte.</small>}
          </div>
          {(currentPage > 1 || nextCursor) && <nav aria-label="Paginação da auditoria">
            <IconButton label="Página anterior" disabled={currentPage === 1} onClick={() => setCursors(cursors.slice(0, -1))}><ChevronLeft size={18} /></IconButton>
            <span>Página {currentPage} de {totalPages}</span>
            <IconButton label="Próxima página" disabled={!nextCursor}
              onClick={() => { if (nextCursor) setCursors([...cursors, nextCursor]) }}><ChevronRight size={18} /></IconButton>
          </nav>}
        </footer>}
      </section>
      {selected && <AuditDetail row={selected} timeZone={timeZone} origin={origin} onClose={closeDetail} />}
    </div>
    {printRows && <AuditPrintSheet rows={printRows} timeZone={timeZone} workspaceName={workspaceName} origin={origin} />}
  </>
}
