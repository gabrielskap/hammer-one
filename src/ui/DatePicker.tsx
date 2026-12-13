import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import {
  useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState,
  type KeyboardEvent, type Ref,
} from 'react'
import { createPortal } from 'react-dom'
import { useController, type Control, type FieldPath, type FieldValues } from 'react-hook-form'
import {
  calendarDate, clampDate, displayPeriod, monthDays, parseManualPeriod, parsePeriod, periodValue, shiftDays, shiftMonths,
  type CalendarView, type DateGranularity,
} from './calendar'
import { ModalPortalContext } from './Modal'
import { useAnchoredPopup } from './useAnchoredPopup'

export interface DatePickerProps {
  /** Datas em AAAA-MM-DD e competências em AAAA-MM. */
  granularity?: DateGranularity
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
  name?: string
  label?: string
  'aria-label'?: string
  'aria-describedby'?: string
  'aria-invalid'?: boolean
  helperText?: string
  error?: string
  min?: string
  max?: string
  /** Dia corrente do workspace em AAAA-MM-DD. */
  today?: string
  required?: boolean
  disabled?: boolean
  className?: string
  onBlur?: () => void
  triggerRef?: Ref<HTMLButtonElement>
}

const layout = { minWidth: 332, maxHeight: 456, flipThreshold: 360 }
const monthHeading = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const monthName = new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'UTC' })
const monthShort = new Intl.DateTimeFormat('pt-BR', { month: 'short', timeZone: 'UTC' })
const fullDate = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full', timeZone: 'UTC' })
const weekdays = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado']
const viewLabels = { day: 'mês', month: 'ano', year: 'década' }
const shortcuts = 'Use as setas para navegar. Page Up e Page Down mudam o período. Enter seleciona e Escape fecha.'
const firstYear = (date: Date) => Math.floor((date.getUTCFullYear() - 1) / 10) * 10 + 1

function visiblePeriods(cursor: Date, view: CalendarView) {
  const year = cursor.getUTCFullYear()
  if (view === 'day') return monthDays(cursor)
  if (view === 'month') return Array.from({ length: 12 }, (_, month) => calendarDate(year, month))
  return Array.from({ length: 10 }, (_, index) => calendarDate(firstYear(cursor) + index))
}

function gridValue(date: Date, view: CalendarView) {
  return view === 'year' ? String(date.getUTCFullYear()) : periodValue(date, view)
}

function movePeriod(date: Date, view: CalendarView, direction: number) {
  return shiftMonths(date, direction * (view === 'day' ? 1 : view === 'month' ? 12 : 120))
}

function keyboardDate(event: KeyboardEvent, cursor: Date, view: CalendarView) {
  const days = view === 'day'
  const columns = days ? 7 : 4
  const monthStep = view === 'year' ? 12 : 1
  const position = days ? cursor.getUTCDay() : view === 'month' ? cursor.getUTCMonth() : cursor.getUTCFullYear() - firstYear(cursor)
  const rowIndex = position % columns
  const shift = (amount: number) => days ? shiftDays(cursor, amount) : shiftMonths(cursor, amount * monthStep)

  switch (event.key) {
    case 'ArrowLeft': return shift(-1)
    case 'ArrowRight': return shift(1)
    case 'ArrowUp': return shift(-columns)
    case 'ArrowDown': return shift(columns)
    case 'Home': return shift(-rowIndex)
    case 'End': return shift(Math.min(columns - rowIndex - 1, view === 'year' ? 9 - position : columns))
    case 'PageUp': return movePeriod(cursor, view, days && event.shiftKey ? -12 : -1)
    case 'PageDown': return movePeriod(cursor, view, days && event.shiftKey ? 12 : 1)
  }
}

/** Use label para campos ou aria-label em filtros. O calendário devolve apenas valores ISO válidos ou vazio. */
export function DatePicker({
  granularity = 'day', value, defaultValue = '', onValueChange, name, label, 'aria-label': ariaLabel,
  'aria-describedby': describedBy, 'aria-invalid': invalid, helperText, error, min, max, today, required, disabled,
  className = '', onBlur, triggerRef,
}: DatePickerProps) {
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  const focusGrid = useRef(false)
  const container = useContext(ModalPortalContext)
  const [internal, setInternal] = useState(defaultValue)
  const [open, setOpen] = useState(false)
  const [view, setView] = useState<CalendarView>(granularity)
  const [cursor, setCursor] = useState(() => calendarDate(2000))
  const [manual, setManual] = useState('')
  const [manualError, setManualError] = useState('')
  const [missing, setMissing] = useState(false)
  const local = new Date()
  const currentDay = (today && parsePeriod(today, 'day')) || calendarDate(local.getFullYear(), local.getMonth(), local.getDate())
  const current = granularity === 'month' ? calendarDate(currentDay.getUTCFullYear(), currentDay.getUTCMonth()) : currentDay
  const minimum = (min && parsePeriod(min, granularity)) || calendarDate(1)
  const maximum = (max && parsePeriod(max, granularity)) || calendarDate(9999, 11, 31)
  const selectedValue = value ?? internal
  const selected = parsePeriod(selectedValue, granularity)
  const expanded = open && !disabled
  const format = granularity === 'day' ? 'dd/mm/aaaa' : 'mm/aaaa'
  const accessibleName = label ?? ariaLabel ?? (granularity === 'day' ? 'Data' : 'Competência')
  const validation = error || (missing && !selected ? 'Preencha este campo.' : undefined)
  const active = clampDate(cursor, minimum, maximum)
  const selectedKey = selected && gridValue(selected, view)

  const dismiss = useCallback(() => setOpen(false), [])
  useAnchoredPopup(trigger, popup, expanded, container, layout, dismiss)

  useLayoutEffect(() => {
    if (!expanded || !focusGrid.current) return
    focusGrid.current = false
    const panel = popup.current
    const cell = panel?.querySelector<HTMLButtonElement>('[data-date-active]')
    if (!panel || !cell) { panel?.focus({ preventScroll: true }); return }
    cell.focus({ preventScroll: true })
    const bounds = panel.getBoundingClientRect()
    const item = cell.getBoundingClientRect()
    if (item.top < bounds.top) panel.scrollTop += item.top - bounds.top
    if (item.bottom > bounds.bottom) panel.scrollTop += item.bottom - bounds.bottom
  }, [expanded, cursor, view])

  useEffect(() => {
    const form = trigger.current?.form
    const reset = (event: Event) => queueMicrotask(() => {
      if (event.defaultPrevented) return
      setInternal(defaultValue)
      setMissing(false)
      dismiss()
    })
    form?.addEventListener('reset', reset)
    return () => form?.removeEventListener('reset', reset)
  }, [defaultValue, dismiss])

  function closeWithFocus() {
    dismiss()
    trigger.current?.focus({ preventScroll: true })
  }

  function commit(next: string) {
    if (value === undefined) setInternal(next)
    if (next !== selectedValue) onValueChange?.(next)
    if (next) setMissing(false)
    closeWithFocus()
  }

  function openCalendar() {
    setCursor(clampDate(selected ?? current, minimum, maximum))
    setView(granularity)
    setManual(selected ? displayPeriod(selectedValue) : '')
    setManualError('')
    focusGrid.current = true
    setOpen(true)
  }

  function inRange(date: Date, display: CalendarView) {
    const year = date.getUTCFullYear()
    const month = date.getUTCMonth()
    const start = display === 'year' ? calendarDate(year) : date
    const end = display === 'year' ? calendarDate(year, 11, 31) : display === 'month' ? calendarDate(year, month + 1, 0) : date
    return start <= maximum && end >= minimum
  }

  function canShow(date: Date) {
    if (view === 'day') return inRange(calendarDate(date.getUTCFullYear(), date.getUTCMonth()), 'month')
    if (view === 'month') return inRange(calendarDate(date.getUTCFullYear()), 'year')
    const start = firstYear(date)
    return calendarDate(start) <= maximum && calendarDate(start + 9, 11, 31) >= minimum
  }

  function choose(date: Date) {
    if (!inRange(date, view)) return
    if (view === granularity) {
      commit(periodValue(date, granularity))
      return
    }
    const months = (date.getUTCFullYear() - active.getUTCFullYear()) * 12
    const next = shiftMonths(active, months + (view === 'month' ? date.getUTCMonth() - active.getUTCMonth() : 0))
    focusGrid.current = true
    setCursor(clampDate(next, minimum, maximum))
    setView(view === 'year' ? 'month' : 'day')
  }

  function applyManual() {
    const typed = parseManualPeriod(manual, granularity)
    if (!typed) { setManualError(`Informe uma data válida no formato ${format}.`); return }
    if (!inRange(typed, granularity)) { setManualError('A data está fora do intervalo permitido.'); return }
    commit(periodValue(typed, granularity))
  }

  function handlePopupKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      closeWithFocus()
    }
    if (event.key !== 'Tab') return
    const stops = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
      'button:not(:disabled):not([tabindex="-1"]), input:not(:disabled)',
    ))
    const edge = event.shiftKey ? stops[0] : stops.at(-1)
    if (event.target !== edge && event.target !== event.currentTarget) return
    event.preventDefault()
    const target = event.shiftKey ? stops.at(-1) : stops[0]
    target?.focus()
  }

  const items = expanded ? visiblePeriods(active, view) : []
  const columns = view === 'day' ? 7 : 4
  const rows = Array.from({ length: Math.ceil(items.length / columns) }, (_, index) =>
    items.slice(index * columns, (index + 1) * columns))
  const previous = movePeriod(active, view, -1)
  const next = movePeriod(active, view, 1)
  const heading = view === 'day' ? monthHeading.format(active) : view === 'month' ? active.getUTCFullYear() :
    `${firstYear(active)}–${firstYear(active) + 9}`

  return <div className={`date-field${label ? ' field' : ''} ${className}`}>
    {label && <label id={`${id}-label`} htmlFor={id}>{label}</label>}
    <button id={id} type="button" className="date-control" disabled={disabled}
      ref={element => {
        trigger.current = element
        if (typeof triggerRef === 'function') return triggerRef(element)
        if (triggerRef) triggerRef.current = element
      }}
      aria-labelledby={label ? `${id}-label` : undefined} aria-label={label ? undefined : accessibleName}
      aria-describedby={[describedBy, `${id}-value`, helperText && `${id}-help`, validation && `${id}-error`].filter(Boolean).join(' ')}
      aria-invalid={Boolean(invalid || validation) || undefined} aria-haspopup="dialog" aria-expanded={expanded}
      aria-controls={expanded ? `${id}-calendar` : undefined} data-date-picker-open={expanded ? '' : undefined}
      onBlur={event => { if (!popup.current?.contains(event.relatedTarget)) onBlur?.() }}
      onClick={() => expanded ? dismiss() : openCalendar()}
      onKeyDown={event => {
        if (event.key === 'ArrowDown') { event.preventDefault(); openCalendar() }
        if (event.key === 'Escape' && expanded) { event.stopPropagation(); dismiss() }
      }}>
      <span id={`${id}-value`} className={!selected ? 'date-placeholder' : undefined}>
        {selected ? displayPeriod(selectedValue) : format}
        {required && <span className="sr-only">, obrigatório</span>}
      </span>
      <CalendarDays size={17} aria-hidden="true" />
    </button>
    {(name || required) && <input type={required ? 'text' : 'hidden'} name={name}
      className="date-form-value" value={selected ? selectedValue : ''} disabled={disabled} required={required}
      tabIndex={-1} aria-hidden="true" onChange={() => {}} onInvalid={event => {
        event.preventDefault()
        setMissing(true)
        trigger.current?.focus()
      }} />}
    {helperText && <small id={`${id}-help`}>{helperText}</small>}
    {validation && <small className="date-error" id={`${id}-error`} role="alert">{validation}</small>}
    {expanded && createPortal(<div ref={popup} id={`${id}-calendar`} className="date-picker-panel"
      data-in-modal={container ? '' : undefined} data-date-picker-open="" role="dialog"
      aria-label={`Calendário: ${accessibleName}`} aria-describedby={`${id}-keys`} tabIndex={-1} onKeyDown={handlePopupKey}>
      <p className="sr-only" id={`${id}-keys`}>{shortcuts}</p>
      <div className="date-picker-heading">
        <button type="button" className="date-nav" aria-label={`${viewLabels[view]} anterior`} disabled={!canShow(previous)}
          onClick={() => setCursor(clampDate(previous, minimum, maximum))}><ChevronLeft size={18} aria-hidden="true" /></button>
        <div aria-live="polite">
          {view === 'year' ? <span className="date-period-label">{heading}</span> :
            <button type="button" className="date-period-label"
              aria-label={`${heading}, escolher ${view === 'day' ? 'mês' : 'ano'}`}
              onClick={() => {
                focusGrid.current = true
                setView(view === 'day' ? 'month' : 'year')
              }}>{heading}<ChevronDown size={14} aria-hidden="true" /></button>}
        </div>
        <button type="button" className="date-nav" aria-label={`Próximo ${viewLabels[view]}`} disabled={!canShow(next)}
          onClick={() => setCursor(clampDate(next, minimum, maximum))}><ChevronRight size={18} aria-hidden="true" /></button>
      </div>
      <table className="date-picker-grid" role="grid" aria-label={String(heading)} data-view={view}
        onKeyDown={event => {
          const date = keyboardDate(event, active, view)
          if (!date) return
          event.preventDefault()
          focusGrid.current = true
          setCursor(clampDate(date, minimum, maximum))
        }}>
        {view === 'day' && <thead><tr>{weekdays.map(day =>
          <th key={day} scope="col" abbr={day}>{day.slice(0, 3)}</th>,
        )}</tr></thead>}
        <tbody>{rows.map(group => <tr key={gridValue(group[0], view)}>{group.map(date => {
          const key = gridValue(date, view)
          const isActive = key === gridValue(active, view)
          const isToday = key === gridValue(current, view)
          return <td key={key} role="gridcell" aria-selected={key === selectedKey}>
            <button type="button" className="date-cell" tabIndex={isActive ? 0 : -1}
              data-date-active={isActive ? '' : undefined}
              data-adjacent={view === 'day' && date.getUTCMonth() !== active.getUTCMonth() ? '' : undefined}
              aria-label={view === 'day' ? fullDate.format(date) : view === 'month' ? monthName.format(date) : key}
              aria-current={isToday ? 'date' : undefined} aria-disabled={!inRange(date, view) || undefined}
              onClick={() => choose(date)}>
              {view === 'day' ? date.getUTCDate() : view === 'month' ? monthShort.format(date) : key}
            </button>
          </td>
        })}</tr>)}</tbody>
      </table>
      <div className="date-picker-footer">
        <div className="date-manual">
          <input value={manual} placeholder={format} inputMode="numeric" autoComplete="off" maxLength={10}
            aria-label={`Digitar ${granularity === 'day' ? 'data' : 'mês'} (${format})`}
            aria-invalid={Boolean(manualError) || undefined} aria-describedby={manualError ? `${id}-manual-error` : undefined}
            onChange={event => { setManual(event.target.value); setManualError('') }}
            onKeyDown={event => {
              if (event.key === 'Enter') { event.preventDefault(); applyManual() }
            }} />
          <button type="button" className="button button-outline" onClick={applyManual}>Aplicar</button>
        </div>
        {manualError && <p className="date-error" id={`${id}-manual-error`} role="alert">{manualError}</p>}
        <div className="date-shortcuts">
          {selectedValue && !required && <button type="button" className="button button-ghost" onClick={() => commit('')}>Limpar</button>}
          <button type="button" className="button button-ghost" disabled={!inRange(current, granularity)}
            onClick={() => commit(periodValue(current, granularity))}>{granularity === 'day' ? 'Hoje' : 'Este mês'}</button>
        </div>
      </div>
    </div>, container ?? document.body)}
  </div>
}

/** Integra a data ISO, a mensagem de validação e o foco de erro com o React Hook Form. */
export function FormDatePicker<T extends FieldValues, TOutput = T>({
  control, name, ...props
}: Omit<DatePickerProps, 'name' | 'value' | 'defaultValue' | 'onValueChange' | 'triggerRef' | 'onBlur'> & {
  control: Control<T, unknown, TOutput>
  name: FieldPath<T>
}) {
  const { field, fieldState } = useController({ control, name })
  return <DatePicker {...props} name={field.name} value={String(field.value ?? '')} onValueChange={field.onChange}
    onBlur={field.onBlur} triggerRef={field.ref} error={props.error ?? fieldState.error?.message} />
}
