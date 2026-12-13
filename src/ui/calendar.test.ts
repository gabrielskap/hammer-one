import { describe, expect, it } from 'vitest'
import { calendarDate, displayPeriod, monthDays, parseManualPeriod, parsePeriod, periodValue, shiftMonths } from './calendar'

describe('calendário do design system', () => {
  it('rejeita datas que o JavaScript normalizaria para outro mês', () => {
    expect(parsePeriod('2025-02-29', 'day')).toBeUndefined()
    expect(parsePeriod('2024-04-31', 'day')).toBeUndefined()
    expect(parsePeriod('2024-13', 'month')).toBeUndefined()
    expect(parsePeriod('0000-01-01', 'day')).toBeUndefined()
    expect(parsePeriod('2024-02-29', 'day')).toEqual(calendarDate(2024, 1, 29))
  })

  it('aceita digitação brasileira, dígitos sem separador e valores ISO', () => {
    const leapDay = calendarDate(2024, 1, 29)
    expect(parseManualPeriod('29/02/2024', 'day')).toEqual(leapDay)
    expect(parseManualPeriod('29022024', 'day')).toEqual(leapDay)
    expect(parseManualPeriod('2024-02-29', 'day')).toEqual(leapDay)
    expect(parseManualPeriod('02/2024', 'month')).toEqual(calendarDate(2024, 1))
    expect(displayPeriod('2024-02')).toBe('02/2024')
  })

  it('mantém a data no mês de destino e cobre a virada de ano', () => {
    expect(periodValue(shiftMonths(calendarDate(2024, 0, 31), 1), 'day')).toBe('2024-02-29')
    expect(periodValue(shiftMonths(calendarDate(2026, 0, 31), -1), 'day')).toBe('2025-12-31')
    const days = monthDays(calendarDate(2026, 11))
    expect(days).toHaveLength(35)
    expect(periodValue(days[0], 'day')).toBe('2026-11-29')
    expect(periodValue(days[34], 'day')).toBe('2027-01-02')
    expect(monthDays(calendarDate(2026, 7))).toHaveLength(42)
  })
})
