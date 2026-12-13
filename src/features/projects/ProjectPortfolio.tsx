import { ArrowUpRight, BriefcaseBusiness, CalendarCheck2, CalendarClock, ChevronDown, LayoutGrid, List, ListChecks, Plus, Search, SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../../app/context'
import { projectPath, projectsPath } from '../../app/navigation'
import { parentTypes } from '../../domain/model'
import { draftProjectTarget } from '../../domain/projects'
import { Badge, Button, Empty, normalize, Notice, PageHeading } from '../../ui/components'
import { Select } from '../../ui/Select'
import { ProjectEditor } from './ProjectForms'
import { portfolioMetrics, portfolioStatuses, shortProjectDate, type PortfolioProject } from './portfolioModel'

export function ProjectMetrics({ rows }: { rows: PortfolioProject[] }) {
  const metrics = portfolioMetrics(rows)
  const entries = [
    { label: 'Projetos ativos', value: metrics.active, detail: 'Portfólio em aberto', icon: BriefcaseBusiness, tone: 'blue' },
    { label: 'Tarefas concluídas', value: metrics.done, detail: `${metrics.percent}% das ${metrics.tasks} tarefas visíveis`, icon: ListChecks, tone: 'green' },
    { label: 'Entregas no prazo', value: metrics.onTime, detail: metrics.soon ? `${metrics.soon} com prazo próximo` : 'Entregas em aberto', icon: CalendarCheck2, tone: 'green' },
    { label: 'Atenção / Atrasados', value: metrics.overdue + metrics.undated,
      detail: `${metrics.overdue} em atraso · ${metrics.undated} sem data`, icon: CalendarClock, tone: metrics.overdue ? 'danger' : 'amber' },
  ]
  return <dl className="portfolio-kpis" aria-label="Indicadores de projetos">{entries.map(({ label, value, detail, icon: Icon, tone }) =>
    <div className="panel portfolio-kpi" data-tone={tone} key={label}>
      <dt><span className="portfolio-kpi-icon"><Icon size={17} aria-hidden="true" /></span>{label}</dt>
      <dd><strong>{value}</strong><small>{detail}</small></dd>
    </div>)}</dl>
}

function ProjectStatus({ status }: Pick<PortfolioProject, 'status'>) {
  return <Badge tone={status === 'done' ? 'green' : status === 'inProgress' || status === 'active' ? 'blue' : 'neutral'}>{portfolioStatuses[status]}</Badge>
}

function Delivery({ row }: { row: PortfolioProject }) {
  return <div className="portfolio-delivery">
    <Badge tone={row.deadline.tone}>{row.deadline.label}</Badge>
    {row.plan?.dueOn && <time dateTime={row.plan.dueOn}>{shortProjectDate(row.plan.dueOn)}</time>}
  </div>
}

function Progress({ row }: { row: PortfolioProject }) {
  if (!row.canReadTasks) return <small className="muted">Progresso indisponível</small>
  const { done, total, percent } = row.progress
  return <div className="portfolio-progress">
    <div><span>{done} de {total} concluídas</span><strong>{percent}%</strong></div>
    <progress className="progress-track" aria-label={`Progresso de ${row.project.name}`} value={done} max={total || 1} />
  </div>
}

function ProjectTitle({ row }: { row: PortfolioProject }) {
  return <Link className="project-card-link" to={projectPath(row.project.id)}><span>{row.project.name}</span><ArrowUpRight size={16} aria-hidden="true" /></Link>
}

function ProjectCard({ row }: { row: PortfolioProject }) {
  return <article className="panel project-card" data-deadline={row.deadline.key}>
    <header className="project-card-top"><span className="project-code">{row.project.code}</span><ProjectStatus status={row.status} /></header>
    <div className="portfolio-card-name"><h2><ProjectTitle row={row} /></h2><p className="muted">{row.team?.name ?? 'Sem squad ou área'}</p></div>
    <Progress row={row} />
    <div className="project-card-footer"><Delivery row={row} /></div>
  </article>
}

function ProjectTable({ rows }: { rows: PortfolioProject[] }) {
  return <div className="panel portfolio-table-wrap">
    <table className="portfolio-table" role="table" aria-label="Lista de projetos">
      <thead role="rowgroup"><tr role="row">{['Projeto', 'Squad / Área', 'Status', 'Progresso', 'Entrega'].map(label =>
        <th role="columnheader" scope="col" key={label}>{label}</th>)}</tr></thead>
      <tbody role="rowgroup">{rows.map(row => <tr role="row" key={row.project.id}>
        <td role="cell"><small className="project-code">{row.project.code}</small><ProjectTitle row={row} /></td>
        <td role="cell" data-label="Squad / Área">{row.team?.name ?? 'Sem squad ou área'}</td>
        <td role="cell" data-label="Status"><ProjectStatus status={row.status} /></td>
        <td role="cell" data-label="Progresso"><Progress row={row} /></td>
        <td role="cell" data-label="Entrega"><Delivery row={row} /></td>
      </tr>)}</tbody>
    </table>
  </div>
}

export function ProjectDirectory({ rows, initialArea = '' }: { rows: PortfolioProject[]; initialArea?: string }) {
  const { state, can } = useApp()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [area, setArea] = useState(initialArea)
  const [view, setView] = useState<'cards' | 'table'>('cards')
  const [filtersOpen, setFiltersOpen] = useState(Boolean(initialArea))
  const [creating, setCreating] = useState(false)
  const [saved, setSaved] = useState(false)
  const owners = ['', ...state.users.filter(user => user.active).map(user => user.id)]
  const canCreate = state.org.some(unit => unit.active && parentTypes.project.includes(unit.type) && owners.some(owner => {
    const target = draftProjectTarget('', unit.id, state.org, owner)
    return can('projetos', 'create', target) && can('projetos', 'read', target)
  }))
  const areas = [...new Map(rows.flatMap(row => row.areas.map(unit => [unit.id, unit] as const))).values()]
    .sort((left, right) => left.name.localeCompare(right.name, 'pt-BR'))
  const words = normalize(search).split(/\s+/)
  const visible = rows.filter(row => {
    const subject = normalize(`${row.project.name} ${row.project.code} ${row.areas.map(unit => unit.name).join(' ')}`)
    return words.every(word => subject.includes(word)) && (!area || row.areas.some(unit => unit.id === area)) &&
      (status === 'all' || (status === 'overdue' ? row.deadline.key === 'overdue' : row.status === status))
  })
  const filtered = Boolean(search || area || status !== 'all')
  return <div className="page-stack portfolio-page">
    <PageHeading title="Lista de projetos" description="Acompanhe o andamento, os prazos e as equipes do portfólio."
      action={canCreate && <Button className="portfolio-primary" onClick={() => { setCreating(true); setSaved(false) }}>
        <Plus size={17} aria-hidden="true" /> Novo projeto
      </Button>} />
    {saved && <Notice>Projeto cadastrado.</Notice>}
    <ProjectMetrics rows={rows} />
    <section className="portfolio-results" aria-label="Portfólio de projetos">
      <header className="portfolio-toolbar">
        <label className="filter-search portfolio-search"><Search size={17} aria-hidden="true" />
          <input type="search" value={search} onChange={event => setSearch(event.target.value)} aria-label="Buscar projetos" placeholder="Buscar por nome, código ou squad…" />
        </label>
        <Button variant="outline" className="portfolio-filter-toggle" aria-expanded={filtersOpen} aria-controls="portfolio-filters"
          onClick={() => setFiltersOpen(!filtersOpen)}><SlidersHorizontal size={15} aria-hidden="true" /> Filtros <ChevronDown size={14} aria-hidden="true" /></Button>
        <div id="portfolio-filters" className="portfolio-filters" data-open={filtersOpen}>
          <Select
            className="select-compact"
            aria-label="Filtrar projetos por status"
            value={status}
            onValueChange={setStatus}
            options={[
              { value: 'all', label: 'Todos os status' },
              { value: 'inProgress', label: 'Em andamento' },
              { value: 'planned', label: 'Planejamento' },
              { value: 'overdue', label: 'Atrasados' },
              { value: 'done', label: 'Concluídos' },
              { value: 'archived', label: 'Arquivados' },
            ]} />
          <Select
            className="select-compact"
            aria-label="Filtrar por squad ou área"
            value={area}
            onValueChange={setArea}
            options={[{ value: '', label: 'Todos os squads e áreas' }, ...areas.map(unit => ({ value: unit.id, label: unit.name }))]} />
        </div>
        <div className="portfolio-switch" role="group" aria-label="Visualização dos projetos">
          <button type="button" aria-pressed={view === 'cards'} onClick={() => setView('cards')}><LayoutGrid size={16} aria-hidden="true" /> Cards</button>
          <button type="button" aria-pressed={view === 'table'} onClick={() => setView('table')}><List size={16} aria-hidden="true" /> Tabela</button>
        </div>
      </header>
      <div className="portfolio-result-count">
        <p role="status">{visible.length} {visible.length === 1 ? 'projeto' : 'projetos'}</p>
        {filtered && <button type="button" className="quiet-link" onClick={() => { setSearch(''); setStatus('all'); setArea('') }}>Limpar filtros</button>}
      </div>
      {visible.length ? view === 'cards' ? <div className="project-directory">{visible.map(row => <ProjectCard key={row.project.id} row={row} />)}</div> :
        <ProjectTable rows={visible} /> : <section className="panel"><Empty title="Nenhum projeto encontrado" description="Revise os filtros para localizar os projetos disponíveis." /></section>}
    </section>
    {creating && <ProjectEditor onClose={() => setCreating(false)} onSaved={() => {
      setCreating(false)
      setSearch('')
      setStatus('all')
      setArea('')
      setSaved(true)
    }} />}
  </div>
}

export function OperationsOverview({ rows }: { rows: PortfolioProject[] }) {
  const open = rows.filter(row => row.open)
  const attention = open.filter(row => row.deadline.key !== 'onTime')
  return <div className="page-stack portfolio-page">
    <PageHeading title="Visão geral de operações" description="Acompanhe a saúde dos prazos e o progresso do portfólio." />
    <ProjectMetrics rows={rows} />
    <div className="portfolio-overview">
      <section className="panel portfolio-overview-panel"><h2>Projetos por status</h2>
        <dl className="portfolio-breakdown">{Object.entries(portfolioStatuses).map(([status, label]) =>
          <div key={status}><dt>{label}</dt><dd>{rows.filter(row => row.status === status).length}</dd></div>)}</dl>
        <Link className="text-link" to={projectsPath}>Abrir portfólio <ArrowUpRight size={15} aria-hidden="true" /></Link>
      </section>
      <section className="panel portfolio-overview-panel"><h2>Prazos que precisam de atenção</h2>
        {attention.length ? <ul className="portfolio-attention">{attention.map(row => <li key={row.project.id}>
          <ProjectTitle row={row} /><Delivery row={row} />
        </li>)}</ul> : <p className="muted">Nenhuma entrega vencida, próxima do prazo ou sem data no portfólio em aberto.</p>}
      </section>
    </div>
  </div>
}
