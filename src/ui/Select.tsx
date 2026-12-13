import { Check, ChevronDown, X } from 'lucide-react'
import {
  useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState,
  type KeyboardEvent, type Ref,
} from 'react'
import { createPortal } from 'react-dom'
import { useController, type Control, type FieldPath, type FieldValues } from 'react-hook-form'
import { ModalPortalContext } from './Modal'
import { useAnchoredPopup } from './useAnchoredPopup'

const popupLayout = { minWidth: 176, maxHeight: 288, flipThreshold: 224 }

export interface SelectOption {
  value: string
  label: string
  description?: string
  badge?: string
  keywords?: string
  disabled?: boolean
}

export interface SelectProps {
  options: readonly SelectOption[]
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
  label?: string
  'aria-label'?: string
  'aria-labelledby'?: string
  'aria-describedby'?: string
  id?: string
  name?: string
  placeholder?: string
  helperText?: string
  error?: string
  clearable?: boolean
  searchable?: boolean
  disabled?: boolean
  required?: boolean
  className?: string
  autoFocus?: boolean
  onBlur?: () => void
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void
  inputRef?: Ref<HTMLInputElement>
}

export interface ComboboxProps extends SelectProps {
  allowCustomValue?: boolean
  maxLength?: number
}

export interface MultiSelectProps extends Omit<SelectProps, 'value' | 'defaultValue' | 'onValueChange' | 'name' | 'required'> {
  values: readonly string[]
  onValuesChange: (values: string[]) => void
  /** Inclui uma opção que limpa todos os valores do filtro. */
  allLabel?: string
  summary?: string
}

const searchText = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR').trim()

/** Use label (ou aria-label em toolbars). Passe value/onValueChange ou defaultValue e name para FormData. */
export function Select(props: SelectProps) {
  return <SelectionInput {...props} />
}

/** Ative allowCustomValue para campos de texto com sugestões, além da seleção de valores predefinidos. */
export function Combobox(props: ComboboxProps) {
  return <SelectionInput {...props} />
}

/** Mantém o menu aberto enquanto o usuário alterna várias opções de um filtro. */
export function MultiSelect({ values, onValuesChange, allLabel, summary, options, ...props }: MultiSelectProps) {
  const choices = allLabel ? [{ value: '', label: allLabel }, ...options] : options
  return <SelectionInput {...props} options={choices} placeholder={allLabel ?? props.placeholder}
    multiple={{ values, onValuesChange, summary }} />
}

function SelectionInput({
  options, value, defaultValue = '', onValueChange, label, id: suppliedId, name, placeholder = 'Selecione',
  helperText, error, clearable, searchable, disabled, required, className = '', autoFocus, onBlur, onKeyDown,
  inputRef, allowCustomValue, maxLength, 'aria-label': ariaLabel, 'aria-labelledby': ariaLabelledBy,
  'aria-describedby': ariaDescribedBy, multiple,
}: ComboboxProps & { multiple?: Pick<MultiSelectProps, 'values' | 'onValuesChange' | 'summary'> }) {
  const generatedId = useId()
  const id = suppliedId ?? generatedId
  const listId = `${id}-listbox`
  const portal = useContext(ModalPortalContext)
  const anchor = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const connectInput = useCallback((element: HTMLInputElement | null) => {
    input.current = element
    if (typeof inputRef === 'function') return inputRef(element)
    if (inputRef) inputRef.current = element
  }, [inputRef])
  const popup = useRef<HTMLDivElement>(null)
  const typeahead = useRef({ query: '', time: 0 })
  const [internalValue, setInternalValue] = useState(defaultValue)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [highlight, setHighlight] = useState<string>()
  const [missing, setMissing] = useState(false)
  const selectedValue = multiple ? multiple.values[0] ?? '' : value ?? internalValue
  const selected = options.find(option => option.value === selectedValue)
  const hasValue = multiple ? multiple.values.length > 0 : Boolean(selectedValue)
  const display = multiple?.summary ?? selected?.label ?? ''
  const isSelected = (option: SelectOption) => multiple
    ? (option.value ? multiple.values.includes(option.value) : !hasValue)
    : option.value === selectedValue
  const editable = searchable || allowCustomValue
  const expanded = open && !disabled
  const filter = searchText(allowCustomValue ? selectedValue : query)
  const filtered = !editable || !filter ? options : options.filter(option =>
    searchText([option.label, option.description, option.badge, option.keywords].join(' ')).includes(filter))
  const enabled = filtered.filter(option => !option.disabled)
  const active = filtered.findIndex(option => option.value === highlight && !option.disabled)
  const validation = error || (missing && !selectedValue ? 'Selecione uma opção.' : undefined)

  const close = useCallback(() => setOpen(false), [])
  const change = (next: string) => {
    if (multiple) {
      const values = multiple.values
      multiple.onValuesChange(next ? values.includes(next) ? values.filter(item => item !== next) : [...values, next] : [])
      return
    }
    if (value === undefined) setInternalValue(next)
    if (next !== selectedValue) onValueChange?.(next)
  }
  const choose = (option: SelectOption) => {
    if (option.disabled || input.current?.matches(':disabled')) return
    change(option.value)
    if (!multiple || !option.value) close()
    input.current?.focus()
  }
  const show = (direction = 1) => {
    if (input.current?.matches(':disabled')) return
    const pool = allowCustomValue ? enabled : options.filter(option => !option.disabled)
    setQuery('')
    setHighlight((pool.find(option => option.value === selectedValue) ??
      (direction > 0 ? pool[0] : pool.at(-1)))?.value)
    setOpen(true)
  }

  useAnchoredPopup(anchor, popup, expanded, portal, popupLayout, close)

  useLayoutEffect(() => {
    const menu = popup.current
    if (!expanded || !menu) return
    const option = menu.querySelector('[data-active="true"]')
    if (!option) {
      menu.scrollTop = 0
      return
    }
    const bounds = menu.getBoundingClientRect()
    const item = option.getBoundingClientRect()
    if (item.top < bounds.top) menu.scrollTop += item.top - bounds.top
    if (item.bottom > bounds.bottom) menu.scrollTop += item.bottom - bounds.bottom
  }, [expanded, active, filter])

  useEffect(() => {
    const form = input.current?.form
    const reset = (event: Event) => queueMicrotask(() => {
      if (event.defaultPrevented) return
      setInternalValue(defaultValue)
      setMissing(false)
      close()
    })
    form?.addEventListener('reset', reset)
    return () => form?.removeEventListener('reset', reset)
  }, [close, defaultValue])

  const handleKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return
    const { key } = event
    if (key === 'Escape' && expanded) {
      event.preventDefault()
      event.stopPropagation()
      close()
      return
    }
    if (key === 'Tab') {
      close()
      return
    }
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      event.preventDefault()
      const direction = key === 'ArrowDown' ? 1 : -1
      if (!expanded) {
        show(direction)
      } else {
        const index = enabled.findIndex(option => option.value === highlight)
        const next = index < 0 && direction < 0 ? enabled.length - 1 : index + direction
        setHighlight(enabled[Math.min(enabled.length - 1, Math.max(0, next))]?.value)
      }
      return
    }
    if ((key === 'Enter' && (expanded || !editable)) || (key === ' ' && !editable)) {
      // Em campos livres, Enter também pode executar a ação de edição da tela.
      if (allowCustomValue && active < 0) {
        close()
        onKeyDown?.(event)
        return
      }
      event.preventDefault()
      if (!expanded) show()
      else if (active >= 0) choose(filtered[active])
      return
    }
    if (expanded && !editable && (key === 'Home' || key === 'End')) {
      event.preventDefault()
      setHighlight((key === 'Home' ? enabled[0] : enabled.at(-1))?.value)
      return
    }
    if (!editable && key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault()
      const now = Date.now()
      const previous = now - typeahead.current.time < 700 ? typeahead.current.query : ''
      const typed = searchText(key)
      const next = previous && [...previous].every(character => character === typed) ? typed : previous + typed
      typeahead.current = { query: next, time: now }
      const start = next === typed ? enabled.findIndex(option => option.value === (expanded ? highlight : selectedValue)) + 1 : 0
      const match = [...enabled.slice(start), ...enabled.slice(0, start)].find(option => searchText(option.label).startsWith(next))
      if (match) {
        setOpen(true)
        setHighlight(match.value)
      }
      return
    }
    onKeyDown?.(event)
  }

  return <div className={`select-field${label ? ' field' : ''} ${className}`}>
    {label && <label htmlFor={id}>{label}</label>}
    <div ref={anchor} className="select-control" data-select-expanded={expanded ? '' : undefined}
      onKeyDown={event => {
        if (event.key === 'Escape' && expanded && event.target !== input.current) {
          event.preventDefault()
          event.stopPropagation()
          close()
        }
      }}>
      <input
        className="select-input"
        ref={connectInput}
        id={id}
        role="combobox"
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-expanded={expanded}
        aria-controls={expanded ? listId : undefined}
        aria-autocomplete={editable ? 'list' : undefined}
        aria-activedescendant={expanded && active >= 0 ? `${listId}-${active}` : undefined}
        aria-required={required || undefined}
        aria-invalid={Boolean(validation) || undefined}
        aria-describedby={[ariaDescribedBy, helperText && `${id}-help`, validation && `${id}-error`].filter(Boolean).join(' ') || undefined}
        autoComplete="off"
        autoFocus={autoFocus}
        disabled={disabled}
        readOnly={!editable}
        maxLength={maxLength}
        placeholder={expanded && searchable && !allowCustomValue ? 'Pesquisar opções…' : placeholder}
        value={allowCustomValue ? selectedValue : expanded && searchable ? query : display}
        onFocus={event => {
          if (searchable && !allowCustomValue && !expanded) event.currentTarget.select()
        }}
        onChange={event => {
          if (allowCustomValue) change(event.target.value)
          else setQuery(event.target.value)
          setHighlight(undefined)
          setOpen(true)
        }}
        onClick={() => {
          if (!expanded) show()
          else if (!editable) close()
        }}
        onBlur={event => {
          if (popup.current?.contains(event.relatedTarget)) return
          if (!anchor.current?.contains(event.relatedTarget)) close()
          onBlur?.()
        }}
        onKeyDown={handleKey}
      />
      {clearable && hasValue && !disabled && <button type="button" className="select-clear"
        aria-label={`Limpar ${label ?? ariaLabel ?? 'seleção'}`} onClick={() => {
          if (input.current?.matches(':disabled')) return
          change('')
          close()
          input.current?.focus()
        }}><X size={15} aria-hidden="true" /></button>}
      <button type="button" className="select-toggle" tabIndex={-1} aria-label={expanded ? 'Recolher opções' : 'Mostrar opções'}
        disabled={disabled} onPointerDown={event => event.preventDefault()} onClick={() => {
          input.current?.focus()
          if (expanded) close()
          else show()
        }}><ChevronDown size={16} aria-hidden="true" /></button>
    </div>
    {(name || required) && <input type={required ? 'text' : 'hidden'} className="select-form-value"
      name={name} value={selectedValue} disabled={disabled} required={required} tabIndex={-1} aria-hidden="true"
      onChange={() => {}} onInvalid={event => {
        event.preventDefault()
        setMissing(true)
        input.current?.focus()
      }} />}
    {helperText && <small id={`${id}-help`}>{helperText}</small>}
    {validation && <small className="select-error" id={`${id}-error`} role="alert">{validation}</small>}
    {expanded && createPortal(<div ref={popup} tabIndex={-1}
      className={`select-popup${portal ? ' select-popup-modal' : ''}`}
      onFocus={event => {
        // A barra nativa pode focar a área rolável durante o arraste.
        if (event.target === event.currentTarget) input.current?.focus({ preventScroll: true })
      }}>
      <div id={listId} role="listbox" aria-label={label ?? ariaLabel ?? 'Opções'} aria-labelledby={ariaLabelledBy}
        aria-multiselectable={multiple ? true : undefined}>
        {filtered.map((option, index) => <div key={option.value} id={`${listId}-${index}`} role="option"
          aria-selected={isSelected(option)} aria-disabled={option.disabled || undefined}
          data-active={index === active} className="select-option"
          onMouseDown={event => event.preventDefault()} onMouseMove={() => { if (!option.disabled) setHighlight(option.value) }}
          onClick={() => choose(option)}>
          <span className="select-option-text"><span>{option.label}</span>{option.description && <small>{option.description}</small>}</span>
          {option.badge && <span className="select-option-badge">{option.badge}</span>}
          {isSelected(option) && <Check size={16} aria-hidden="true" />}
        </div>)}
      </div>
      {!filtered.length && <p className="select-empty" role="status">Nenhuma opção encontrada.</p>}
    </div>, portal ?? document.body)}
  </div>
}

/** Integra o seletor ao estado, foco de erro e reset do React Hook Form. */
export function FormSelect<T extends FieldValues, TOutput = T>({
  control, name, parseValue, ...props
}: Omit<SelectProps, 'name' | 'value' | 'defaultValue' | 'onValueChange' | 'inputRef' | 'onBlur'> & {
  control: Control<T, unknown, TOutput>
  name: FieldPath<T>
  parseValue?: (value: string) => unknown
}) {
  const { field, fieldState } = useController({ control, name })
  return <Select {...props} value={String(field.value ?? '')} onValueChange={next => field.onChange(parseValue ? parseValue(next) : next)}
    name={field.name} onBlur={field.onBlur} inputRef={field.ref} error={props.error ?? fieldState.error?.message} />
}
