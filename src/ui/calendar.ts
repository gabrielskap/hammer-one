export type DateGranularity = 'day' | 'month'
export type CalendarView = DateGranularity | 'year'

// UTC keeps calendar arithmetic independent of time zones and daylight-saving changes.
export function calendarDate(year: number, month = 0, day = 1) {
  const date = new Date(0)
  date.setUTCFullYear(year, month, day)
  return date
}

export function periodValue(date: Date, granularity: DateGranularity) {
  const year = String(date.getUTCFullYear()).padStart(4, '0')
  const month = String(date.getUTCMonth() + 1).padStart(2, '0')
  if (granularity === 'month') return `${year}-${month}`
  return `${year}-${month}-${String(date.getUTCDate()).padStart(2, '0')}`
}

export function parsePeriod(value: string, granularity: DateGranularity) {
  const pattern = granularity === 'month' ? /^(\d{4})-(\d{2})$/ : /^(\d{4})-(\d{2})-(\d{2})$/
  const parts = pattern.exec(value)
  if (!parts || parts[1] === '0000') return undefined
  const date = calendarDate(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3] ?? 1))
  return periodValue(date, granularity) === value ? date : undefined
}

export function displayPeriod(value: string) {
  return value.split('-').reverse().join('/')
}

export function parseManualPeriod(value: string, granularity: DateGranularity) {
  const text = value.trim()
  const iso = parsePeriod(text, granularity)
  if (iso) return iso
  const pattern = granularity === 'month' ? /^(\d{2})\/?(\d{4})$/ : /^(\d{2})\/?(\d{2})\/?(\d{4})$/
  const parts = pattern.exec(text)
  return parts ? parsePeriod(parts.slice(1).reverse().join('-'), granularity) : undefined
}

export function shiftDays(date: Date, days: number) {
  return calendarDate(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + days)
}

export function shiftMonths(date: Date, months: number) {
  const month = date.getUTCMonth() + months
  const year = date.getUTCFullYear()
  return calendarDate(year, month, Math.min(date.getUTCDate(), calendarDate(year, month + 1, 0).getUTCDate()))
}

export function monthDays(date: Date) {
  const first = calendarDate(date.getUTCFullYear(), date.getUTCMonth())
  const last = calendarDate(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)
  const offset = first.getUTCDay()
  const length = Math.ceil((offset + last.getUTCDate()) / 7) * 7
  return Array.from({ length }, (_, index) => shiftDays(first, index - offset))
}

export function clampDate(date: Date, min: Date, max: Date) {
  if (date < min) return min
  return date > max ? max : date
}
