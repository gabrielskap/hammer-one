import { ChevronDown, RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { Activity } from '../../domain/model'
import { Button, Field, IconButton, initials, normalize } from '../../ui/components'
import { dateShortcuts, eventTypes, getAuditPeriod, moduleGroups, modules, type AuditFilters as FilterValues, type DateShortcut } from './auditData'

type Author = NonNullable<Activity['actor']>

function Picker({ label, value, children }: { label: string; value: string; children: (close: () => void) => ReactNode }) {
  const id = useId()
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [open])

  function close() {
    setOpen(false)
    trigger.current?.focus()
  }

  return <div className="field audit-picker" ref={root}
    onBlur={event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false) }}
    onKeyDown={event => { if (open && event.key === 'Escape') { event.stopPropagation(); close() } }}>
    <span id={id + '-label'}>{label}</span>
    <button className="audit-picker-trigger" type="button" ref={trigger} aria-expanded={open}
      aria-controls={id + '-options'} aria-labelledby={id + '-label ' + id + '-value'} onClick={() => setOpen(!open)}>
      <span id={id + '-value'}>{value}</span><ChevronDown size={15} aria-hidden="true" />
    </button>
    <div className="audit-picker-options" id={id + '-options'} hidden={!open}>
      {open && children(close)}
    </div>
  </div>
}

function AuthorOptions({ authors, selected, onSelect }: { authors: Author[]; selected: string; onSelect: (id: string) => void }) {
  const [query, setQuery] = useState('')
  const matches = authors.filter(author => normalize(author.name + ' ' + (author.profile ?? '')).includes(normalize(query)))
  return <>
    <label className="filter-search audit-author-search">
      <Search size={15} aria-hidden="true" />
      <input type="search" aria-label="Buscar usuário responsável" placeholder="Buscar usuário…" value={query}
        onChange={event => setQuery(event.target.value)} />
    </label>
    <div className="audit-picker-list" role="group" aria-label="Autores dos registros">
      <button type="button" aria-pressed={!selected} onClick={() => onSelect('')}>Todos os usuários</button>
      {matches.map(author => <button type="button" aria-pressed={selected === author.id} key={author.id} onClick={() => onSelect(author.id)}>
        <span className="avatar" aria-hidden="true">{initials(author.name)}</span>
        <span><strong>{author.name}</strong>{author.profile && <small>{author.profile}</small>}</span>
      </button>)}
      {!matches.length && <p className="muted">{authors.length ? 'Nenhum usuário encontrado.' : 'Nenhum autor registrado.'}</p>}
    </div>
  </>
}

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
  const chosenAuthor = authors.find(author => author.id === filters.author)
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
      <Picker label="Módulo" value={moduleLabel}>
        {close => <div className="audit-picker-list">
          <button type="button" aria-pressed={!filters.modules.length} onClick={() => { onFilters({ modules: [] }); close() }}>Todos os módulos</button>
          {moduleGroups.map(group => <fieldset key={group.label}>
            <legend>{group.label}</legend>
            {group.modules.map(value => <label key={value}>
              <input type="checkbox" checked={filters.modules.includes(value)} onChange={event => onFilters({
                modules: event.target.checked ? [...filters.modules, value] : filters.modules.filter(module => module !== value),
              })} /> {modules[value]}
            </label>)}
          </fieldset>)}
          <Button className="audit-picker-done" variant="outline" onClick={close}>Concluir seleção</Button>
        </div>}
      </Picker>
      <Field label="Tipo de evento">
        <select value={filters.event} onChange={event => onFilters({ event: event.target.value as FilterValues['event'] })}>
          <option value="">Todos os eventos</option>
          {Object.entries(eventTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </Field>
      <Picker label="Usuário responsável" value={chosenAuthor?.name ?? (filters.author ? 'Usuário selecionado' : 'Todos os usuários')}>
        {close => <AuthorOptions authors={authors} selected={filters.author} onSelect={author => { onFilters({ author }); close() }} />}
      </Picker>
      <div className="audit-period">
        <fieldset className="audit-dates">
          <legend className="sr-only">Período</legend>
          <Field label="De">
            <input type="date" value={filters.from} aria-invalid={invalid || undefined}
              aria-describedby={invalid ? panelId + '-error' : undefined} onChange={event => onFilters({ from: event.target.value })} />
          </Field>
          <Field label="Até">
            <input type="date" value={filters.to} aria-invalid={invalid || undefined}
              aria-describedby={invalid ? panelId + '-error' : undefined} onChange={event => onFilters({ to: event.target.value })} />
          </Field>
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
