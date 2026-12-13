import { useState, type ReactNode } from 'react'
import { ArrowUpRight, Building2, CalendarDays, FileText, Search } from 'lucide-react'
import { Link } from 'react-router-dom'
import { crmStages, crmStageLabels, proposalStatuses, type Client, type CrmEntry, type Deal } from '../../domain/crm'
import { Badge, Empty, normalize } from '../../ui/components'
import { Select } from '../../ui/Select'
import { PipelineMetrics } from './Pipeline'
import { amount, displayDate, displayMonth, money, monthOf, pipelineMetrics, total } from './crmView'

export function isProposalStatus(status: CrmEntry['status']): status is keyof typeof proposalStatuses {
  return status === 'draft' || status === 'sent' || status === 'accepted' || status === 'declined'
}

export function describeEntry(entry: CrmEntry) {
  if (isProposalStatus(entry.status)) return `V${entry.revision} · ${proposalStatuses[entry.status]}`
  if (entry.kind === 'activity') return `${entry.type} · ${entry.status === 'done' ? 'Concluída' : 'Pendente'}`
  return money(amount(entry))
}

const percentage = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 })

export function CommercialOverview({ deals, goals, today, onOpen }: {
  deals: Deal[]; goals: CrmEntry[]; today: string; onOpen: (entry: CrmEntry) => void
}) {
  const metrics = pipelineMetrics(deals, today)
  const currentGoals = goals.filter(row => monthOf(row.date) === monthOf(today))
  const target = total(currentGoals)
  return <>
    <PipelineMetrics rows={deals} today={today} />
    <div className="crm-overview">
      <section className="panel crm-overview-card">
        <header><h2>Funil por etapa</h2><Link to="/setores/comercial" className="text-link">Abrir funil <ArrowUpRight size={15} /></Link></header>
        <ul className="crm-overview-stages">{crmStages.map(stage => {
          const rows = deals.filter(row => row.stage === stage)
          if (stage === 'lost' && !rows.length) return null
          return <li key={stage} data-stage={stage}><span className="crm-stage-dot" /> {crmStageLabels[stage]}
            <span className="crm-count">{rows.length}</span><strong>{money(total(rows))}</strong></li>
        })}</ul>
      </section>
      <section className="panel crm-overview-card">
        <header><div><h2>Metas do mês</h2><p>{displayMonth(today)}</p></div></header>
        <dl className="crm-detail-grid">
          <div><dt>Vendas ganhas</dt><dd>{money(metrics.wonValue)}</dd></div>
          <div><dt>Meta acumulada</dt><dd>{currentGoals.length ? money(target) : 'Sem meta cadastrada'}</dd></div>
          <div><dt>Taxa de conversão</dt><dd>{metrics.conversion === undefined ? 'Sem fechamentos' : percentage.format(metrics.conversion)}</dd></div>
          <div><dt>Atingimento</dt><dd>{target > 0 ? percentage.format(metrics.wonValue / target) : '—'}</dd></div>
        </dl>
        {target > 0 && <progress aria-label="Atingimento mensal" max={target} value={Math.min(metrics.wonValue, target)} />}
        {currentGoals.length > 0 && <ul className="crm-history">{currentGoals.map(goal => <li key={goal.id}>
          <button type="button" className="quiet-link" onClick={() => onOpen(goal)}>{goal.title}</button><span>{money(amount(goal))}</span>
        </li>)}</ul>}
      </section>
    </div>
  </>
}

export function Directory({ clients, onOpen }: { clients: Client[]; onOpen: (client: Client) => void }) {
  const [query, setQuery] = useState('')
  const results = clients.filter(client => normalize(`${client.name} ${client.contactName} ${client.contactEmail} ${client.document} ${client.segment}`).includes(normalize(query)))
  return <>
    <SearchRecords label="Buscar cliente ou contato" query={query} onChange={setQuery} />
    {results.length ? <ul className="panel crm-directory">{results.map(client => <li key={client.id}>
      <button type="button" onClick={() => onOpen(client)}>
        <span className="tile-icon tile-blue"><Building2 size={18} /></span>
        <span className="crm-directory-title"><strong>{client.name}</strong><small>{[client.segment, client.contactName].filter(Boolean).join(' · ') || 'Sem contato cadastrado'}</small></span>
        <ArrowUpRight size={16} aria-hidden="true" />
      </button>
    </li>)}</ul> : <Empty title="Nenhum cliente encontrado" description="Os clientes disponíveis para sua conta aparecerão aqui." />}
  </>
}

export function EntryList({ entries, agenda, relationship, onOpen }: {
  entries: CrmEntry[]; agenda: boolean; relationship: (row: CrmEntry) => string; onOpen: (row: CrmEntry) => void
}) {
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('pending')
  const rows = entries.filter(row => normalize(`${row.title} ${relationship(row)} ${row.type}`).includes(normalize(query)) &&
    (!agenda || status === 'all' || row.status === status))
  if (agenda) rows.sort((a, b) => a.date.localeCompare(b.date))
  const Icon = agenda ? CalendarDays : FileText
  return <>
    <div className="crm-toolbar">
      <SearchRecords label={agenda ? 'Buscar atividade' : 'Buscar proposta'} query={query} onChange={setQuery} />
      {agenda && <Select
        className="select-compact"
        aria-label="Situação da atividade"
        value={status}
        onValueChange={setStatus}
        options={[{ value: 'pending', label: 'Pendentes' }, { value: 'done', label: 'Concluídas' }, { value: 'all', label: 'Todas' }]} />}
    </div>
    {rows.length ? <ul className="panel crm-directory">{rows.map(row => <li key={row.id}>
      <button type="button" onClick={() => onOpen(row)}>
        <span className="tile-icon tile-blue"><Icon size={18} /></span>
        <span className="crm-directory-title"><strong>{row.title}</strong><small>{relationship(row)}</small></span>
        <span className="crm-directory-meta"><strong>{agenda ? displayDate(row.date) : money(amount(row))}</strong>
          <Badge tone={row.superseded ? 'neutral' : 'blue'}>{describeEntry(row)}</Badge></span>
        <ArrowUpRight size={16} aria-hidden="true" />
      </button>
    </li>)}</ul> : <Empty title={agenda ? 'Nenhuma atividade neste recorte' : 'Nenhuma proposta encontrada'} description="Os registros disponíveis para sua conta aparecerão aqui." />}
  </>
}

function SearchRecords({ label, query, onChange }: { label: string; query: string; onChange: (value: string) => void }) {
  return <label className="filter-search crm-search"><Search size={17} aria-hidden="true" />
    <input type="search" aria-label={label} placeholder={label} value={query} onChange={event => onChange(event.target.value)} />
  </label>
}

export function DetailList({ title, items }: { title: string; items: { id: string; title: string; details: ReactNode; open: () => void }[] }) {
  return <section className="crm-detail-section">
    <h3>{title}</h3>
    {items.length ? <ul className="crm-history">{items.map(item => <li key={item.id}>
      <button type="button" className="quiet-link" onClick={item.open}>{item.title}</button><span>{item.details}</span>
    </li>)}</ul> : <p className="muted">Nenhum registro vinculado.</p>}
  </section>
}
