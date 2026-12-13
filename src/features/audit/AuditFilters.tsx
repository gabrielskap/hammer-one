import { ChevronDown, RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { activeDate } from '../../domain/access'
import type { Activity } from '../../domain/model'
import { Button, IconButton } from '../../ui/components'
import { DatePicker } from '../../ui/DatePicker'
import { MultiSelect, Select } from '../../ui/Select'
import { dateShortcuts, eventTypes, getAuditPeriod, moduleGroups, modules, type AuditFilters as FilterValues, type DateShortcut } from './auditData'

type Author = NonNullable<Activity['actor']>

const moduleOptions = moduleGroups.flatMap(group =>
  group.modules.map(value => ({ value, label: modules[value], description: group.label })))

export function AuditFilters({ filters, query, authors, timeZone, onFilters, onQuery, onClear }: {
  filters: FilterValues; query: string; authors: Author[]; timeZone: string
  onFilters: (changes: Partial<FilterValues>) => void; onQuery: (value: string) => void; onClear: () => void
}) {
  const panelId = useId()
  const searchInput = useRef<HTMLInputElement>(null)
  const [expanded, setExpanded] = useState(false)
  const active = Number(Boolean(filters.modules.length)) + Number(Boolean(filters.event)) +
    Number(Boolean(filters.author)) + Number(Boolean(filters.from || filters.to))
  const invalid = Boolean(filters.from && filters.to && filters.from > filters.to)
  const today = activeDate(timeZone)
  const moduleLabel = filters.modules.length > 1 ? filters.modules.length + ' módulos' :
    filters.modules.length === 1 ? modules[filters.modules[0]] : 'Todos os módulos'

  return <section className="panel audit-filters" aria-label="Filtros de auditoria">
    <div className="audit-search">
      <label className="audit-field-label" htmlFor={panelId + '-search'}>Busca livre</label>
      <div className="filter-search audit-search-input">
        <Search size={17} aria-hidden="true" />
        <input ref={searchInput} id={panelId + '-search'} type="search" maxLength={200} placeholder="Buscar por descrição, registro, valor ou usuário…"
          value={query} onChange={event => onQuery(event.target.value)} />
        {query && <IconButton label="Limpar busca" onClick={() => { onQuery(''); searchInput.current?.focus() }}><X size={17} /></IconButton>}
      </div>
    </div>
    <Button className="audit-mobile-toggle" variant="outline" aria-expanded={expanded} aria-controls={panelId} onClick={() => setExpanded(!expanded)}>
      <SlidersHorizontal size={16} aria-hidden="true" /> Filtros{active > 0 && ' (' + active + (active === 1 ? ' ativo)' : ' ativos)')}
      <ChevronDown size={15} aria-hidden="true" />
    </Button>
    <div id={panelId} className={'audit-filter-options' + (expanded ? ' audit-filter-options-open' : '')}>
      <MultiSelect label="Módulo" values={filters.modules} summary={moduleLabel} searchable clearable
        allLabel="Todos os módulos" options={moduleOptions}
        onValuesChange={values => onFilters({ modules: values as FilterValues['modules'] })} />
      <Select
        label="Tipo de evento"
        value={filters.event}
        onValueChange={nextValue => onFilters({ event: nextValue as FilterValues['event'] })}
        options={[
          { value: '', label: 'Todos os eventos' },
          ...Object.entries(eventTypes).map(([value, label]) => ({ value, label })),
        ]} />
      <Select label="Usuário responsável" value={filters.author} searchable clearable
        placeholder={filters.author ? 'Usuário selecionado' : 'Todos os usuários'}
        options={authors.map(author => ({ value: author.id, label: author.name, description: author.profile ?? undefined }))}
        onValueChange={author => onFilters({ author })} />
      <div className="audit-period">
        <fieldset className="audit-dates">
          <legend className="sr-only">Período</legend>
          <DatePicker label="De" today={today}
            value={filters.from}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? panelId + '-error' : undefined}
            onValueChange={nextDate => onFilters({ from: nextDate })} />
          <DatePicker label="Até" today={today}
            value={filters.to}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? panelId + '-error' : undefined}
            onValueChange={nextDate => onFilters({ to: nextDate })} />
        </fieldset>
        <div className="audit-date-shortcuts" role="group" aria-label="Atalhos de período">
          {(Object.keys(dateShortcuts) as DateShortcut[]).map(shortcut => {
            const period = getAuditPeriod(shortcut, timeZone)
            return <Button key={shortcut} variant="outline"
              aria-pressed={filters.from === period.from && filters.to === period.to}
              onClick={() => onFilters(getAuditPeriod(shortcut, timeZone))}>{dateShortcuts[shortcut]}</Button>
          })}
        </div>
        <Button className="audit-clear" variant="ghost" onClick={onClear} disabled={!active && !query}>
          <RotateCcw size={15} aria-hidden="true" /> Limpar filtros
        </Button>
        {invalid && <p id={panelId + '-error'} className="audit-date-error" role="alert">A data final deve ser igual ou posterior à inicial.</p>}
      </div>
    </div>
  </section>
}
