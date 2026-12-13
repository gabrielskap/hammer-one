import { useId, useState, useSyncExternalStore, type KeyboardEvent } from 'react'
import { ArrowDownUp, ArrowUpRight, CalendarClock, CalendarDays, CircleDollarSign, Columns3, List, Search, SlidersHorizontal, Target } from 'lucide-react'
import { crmStageLabels, crmStages, type Deal } from '../../domain/crm'
import type { DealStage } from '../../domain/contracts'
import { Button, Empty, Field, normalize } from '../../ui/components'
import { DatePicker } from '../../ui/DatePicker'
import { Select } from '../../ui/Select'
import { amount, displayDate, displayMonth, forecastSignal, money, pipelineMetrics, total } from './crmView'

const stageTabsMedia = window.matchMedia('(width < 1024px)')
const subscribeToWidth = (listener: () => void) => {
  stageTabsMedia.addEventListener('change', listener)
  return () => stageTabsMedia.removeEventListener('change', listener)
}

export function PipelineMetrics({ rows, today }: { rows: Deal[]; today: string }) {
  const metrics = pipelineMetrics(rows, today)
  const entries = [
    { label: 'Total no Pipeline', value: money(metrics.value), note: 'Valor em aberto', icon: CircleDollarSign, tone: 'green' },
    { label: 'Previsão de Fechamento (Mês)', value: money(metrics.monthly), note: displayMonth(today), icon: CalendarDays, tone: 'blue' },
    { label: 'Oportunidades Ativas', value: metrics.active, note: 'Em andamento', icon: Target, tone: 'purple' },
    { label: 'Previsões Atrasadas', value: metrics.overdue, note: metrics.overdue ? 'Requerem atenção' : 'Nenhuma em atraso', icon: CalendarClock, tone: metrics.overdue ? 'red' : 'green' },
  ]
  return <dl className="crm-kpis" aria-label="Indicadores do pipeline">{entries.map(({ label, value, note, icon: Icon, tone }) =>
    <div className="panel crm-kpi" key={label}>
      <dt><span className={`crm-kpi-icon crm-icon-${tone}`}><Icon size={17} aria-hidden="true" /></span>{label}</dt>
      <dd><strong>{value}</strong><small>{note}</small></dd>
    </div>)}</dl>
}

export function Forecast({ row, today }: { row: Deal; today: string }) {
  const date = row.expectedClose
  const signal = forecastSignal(row, today)
  return <div className="crm-forecast">
    <span><CalendarDays size={14} aria-hidden="true" /> {date ? <time dateTime={date}>{displayDate(date)}</time> : 'Sem previsão'}</span>
    {signal && <span className={`crm-signal crm-signal-${signal.tone}`}>{signal.label}</span>}
  </div>
}

type PipelineProps = {
  rows: Deal[]; today: string; clientName: (row: Deal) => string; ownerName: (row: Deal) => string
  onOpen: (row: Deal) => void; canMove: (row: Deal) => boolean
  onMove: (row: Deal, stage: DealStage) => void; moving: boolean
}

function StageSelect({ row, canMove, onMove, moving }: Pick<PipelineProps, 'canMove' | 'onMove' | 'moving'> & { row: Deal }) {
  if (!canMove(row)) return null
  const stage = row.stage
  return <div className="crm-move"><ArrowDownUp size={13} aria-hidden="true" /><Select
    disabled={moving}
    value=""
    aria-label={`Mover ${row.title} de etapa`}
    onValueChange={nextValue => onMove(row, nextValue as DealStage)}
    placeholder="Mover etapa"
    options={crmStages.filter(value => value !== stage).map(value => ({ value, label: crmStageLabels[value] }))} /></div>
}

function Card({ row, ...props }: PipelineProps & { row: Deal }) {
  return <article className="crm-deal">
    <button type="button" className="crm-deal-heading" onClick={() => props.onOpen(row)} aria-label={`Abrir ${row.title}`}>
      <strong>{row.title}</strong><ArrowUpRight size={15} aria-hidden="true" />
      <small>{props.clientName(row)}</small>
    </button>
    <strong className="crm-deal-value">{money(amount(row))}</strong>
    <Forecast row={row} today={props.today} />
    <StageSelect row={row} {...props} />
  </article>
}

const initialFilters = { search: '', stage: '', owner: '', min: '', max: '', from: '', to: '' }
const filterAmount = (value: string) => Math.round(Number(value) * 100)

export function Pipeline(props: PipelineProps) {
  const { rows, today, clientName, ownerName, onOpen } = props
  const [filters, setFilters] = useState(initialFilters)
  const [view, setView] = useState<'board' | 'table'>('board')
  const [mobileStage, setMobileStage] = useState<DealStage>()
  const hasStageTabs = useSyncExternalStore(subscribeToWidth, () => stageTabsMedia.matches)
  const tabsId = useId()
  const patch = (key: keyof typeof initialFilters, value: string) => {
    setFilters(current => ({ ...current, [key]: value }))
    setMobileStage(undefined)
  }
  const options = crmStages.filter((stage, index) => index < 5 || stage === filters.stage || rows.some(row => row.stage === stage))
  const visibleStages = options.filter(stage => !filters.stage || stage === filters.stage)
  const filtered = rows.filter(row => {
    const forecast = row.expectedClose
    const query = normalize(`${row.title} ${clientName(row)}`)
    return normalize(filters.search).split(/\s+/).every(word => query.includes(word)) &&
      (!filters.stage || row.stage === filters.stage) && (!filters.owner || (row.ownerId || 'unassigned') === filters.owner) &&
      (!filters.min || amount(row) >= filterAmount(filters.min)) && (!filters.max || amount(row) <= filterAmount(filters.max)) &&
      (!filters.from || Boolean(forecast && forecast >= filters.from)) && (!filters.to || Boolean(forecast && forecast <= filters.to))
  })
  const columns = visibleStages.map(stage => ({ stage, cards: filtered.filter(row => row.stage === stage) }))
  const hasFilters = Object.values(filters).some(Boolean)
  const selected = mobileStage && visibleStages.includes(mobileStage) ? mobileStage :
    (hasFilters ? columns.find(column => column.cards.length)?.stage : undefined) ?? visibleStages[0]
  const owners = [...new Map(rows.map(row => [row.ownerId, ownerName(row)])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'))
  const rangeCount = Number(Boolean(filters.min || filters.max)) + Number(Boolean(filters.from || filters.to))
  const invalidRange = filters.min && filters.max && filterAmount(filters.min) > filterAmount(filters.max) || filters.from && filters.to && filters.from > filters.to

  function moveTab(event: KeyboardEvent, index: number) {
    const at = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: columns.length - 1 }[event.key]
    if (at === undefined) return
    event.preventDefault()
    const stage = columns[(at + columns.length) % columns.length].stage
    setMobileStage(stage)
    document.getElementById(`${tabsId}-tab-${stage}`)?.focus()
  }

  return <>
    <PipelineMetrics rows={rows} today={today} />
    <section className="crm-pipeline" aria-label="Funil de vendas">
      <div className="crm-board-heading"><div><h2>Pipeline de vendas</h2><p role="status">{filtered.length} {filtered.length === 1 ? 'oportunidade' : 'oportunidades'}</p></div>
        <div className="crm-view-switch" role="group" aria-label="Visualização do funil">
          <button type="button" aria-pressed={view === 'board'} onClick={() => setView('board')}><Columns3 size={16} /> Kanban</button>
          <button type="button" aria-pressed={view === 'table'} onClick={() => setView('table')}><List size={16} /> Tabela</button>
        </div>
      </div>
      <div className="crm-toolbar">
        <label className="filter-search crm-search"><Search size={17} aria-hidden="true" /><input type="search" aria-label="Buscar oportunidade ou cliente"
          placeholder="Buscar oportunidade ou cliente" value={filters.search} onChange={event => patch('search', event.target.value)} /></label>
        <Select
          className="select-compact"
          aria-label="Filtrar por etapa"
          value={filters.stage}
          onValueChange={nextValue => patch('stage', nextValue)}
          options={[{ value: '', label: 'Todas as etapas' }, ...options.map(stage => ({ value: stage, label: crmStageLabels[stage] }))]} />
        <Select
          className="select-compact"
          aria-label="Filtrar por responsável"
          value={filters.owner}
          onValueChange={nextValue => patch('owner', nextValue)}
          searchable
          options={[{ value: '', label: 'Todos os responsáveis' }, ...owners.map(([id, name]) => ({ value: id, label: name }))]} />
        <details className="crm-filters">
          <summary><SlidersHorizontal size={16} aria-hidden="true" /> Filtros{rangeCount > 0 && <span className="crm-count">{rangeCount}</span>}</summary>
          <div className="panel crm-filter-popover">
            <fieldset><legend>Faixa de valor</legend><div className="form-grid">
              <Field label="Valor mínimo (R$)"><input type="number" min="0" step="0.01" value={filters.min} onChange={event => patch('min', event.target.value)} /></Field>
              <Field label="Valor máximo (R$)"><input type="number" min="0" step="0.01" value={filters.max} onChange={event => patch('max', event.target.value)} /></Field>
            </div></fieldset>
            <fieldset><legend>Período de previsão</legend><div className="form-grid">
              <DatePicker label="Previsão a partir de" value={filters.from} onValueChange={nextDate => patch('from', nextDate)} />
              <DatePicker label="Previsão até" value={filters.to} onValueChange={nextDate => patch('to', nextDate)} />
            </div></fieldset>
          </div>
        </details>
        {hasFilters && <Button variant="ghost" onClick={() => { setFilters(initialFilters); setMobileStage(undefined) }}>Limpar filtros</Button>}
      </div>
      {invalidRange ? <p className="error-text" role="alert">Confira se o início de cada faixa vem antes do fim.</p> : view === 'board' ? <>
        <div className="crm-stage-tabs" role="tablist" aria-label="Etapas do funil">
          {columns.map(({ stage, cards }, index) => <button type="button" role="tab" key={stage} id={`${tabsId}-tab-${stage}`}
            aria-selected={selected === stage} aria-controls={`${tabsId}-panel-${stage}`} tabIndex={selected === stage ? 0 : -1}
            onClick={() => setMobileStage(stage)} onKeyDown={event => moveTab(event, index)}>
            {crmStageLabels[stage]} <span className="crm-count">{cards.length}</span>
          </button>)}
        </div>
        <div className="crm-board" style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(min(100%, 196px), 1fr))` }}>
          {columns.map(({ stage, cards }) => <section className="crm-column" key={stage} data-current={selected === stage}
            aria-labelledby={`${tabsId}-heading-${stage}`}>
            <header className="crm-column-heading" data-stage={stage}>
              <h3 id={`${tabsId}-heading-${stage}`}><span className="crm-stage-dot" />{crmStageLabels[stage]} <span className="crm-count">{cards.length}</span></h3>
              <p>{money(total(cards))}</p>
            </header>
            <div className="crm-column-body" id={`${tabsId}-panel-${stage}`} role={hasStageTabs ? 'tabpanel' : undefined}
              aria-labelledby={hasStageTabs ? `${tabsId}-tab-${stage}` : undefined} tabIndex={hasStageTabs ? 0 : undefined}>
              {cards.length ? cards.map(row => <Card key={row.id} row={row} {...props} />) : <p className="crm-column-empty">Nenhuma oportunidade</p>}
            </div>
          </section>)}
        </div>
      </> : filtered.length ? <div className="panel crm-table-wrap">
        <table className="crm-table" role="table" aria-label="Oportunidades em tabela">
          <thead role="rowgroup"><tr role="row">{['Oportunidade', 'Etapa', 'Responsável', 'Valor', 'Previsão', 'Ação'].map(label => <th role="columnheader" scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody role="rowgroup">{filtered.map(row => <tr key={row.id} role="row">
            <td role="cell"><button type="button" className="crm-table-title" aria-label={`Abrir ${row.title}`} onClick={() => onOpen(row)}>{row.title}</button><small>{clientName(row)}</small></td>
            <td role="cell" data-label="Etapa"><span className="crm-stage-label" data-stage={row.stage}><span className="crm-stage-dot" />{crmStageLabels[row.stage]}</span></td>
            <td role="cell" data-label="Responsável">{ownerName(row)}</td>
            <td role="cell" data-label="Valor"><strong>{money(amount(row))}</strong></td>
            <td role="cell" data-label="Previsão"><Forecast row={row} today={today} /></td>
            <td role="cell"><StageSelect row={row} {...props} /></td>
          </tr>)}</tbody>
        </table>
      </div> : <Empty title="Nenhuma oportunidade encontrada" description="Ajuste os filtros ou cadastre uma oportunidade." />}
    </section>
  </>
}
