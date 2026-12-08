import { describe, expect, it } from 'vitest'
import { employeeInputSchema, vacationBalance, vacationSplitBlock, validCpf } from './people'

describe('RH e DP', () => {
  it('valida CPF', () => {
    expect(validCpf('529.982.247-25')).toBe(true)
    expect(validCpf('529.982.247-24')).toBe(false)
    expect(validCpf('111.111.111-11')).toBe(false)
  })

  it('exige CNPJ para PJ', () => {
    const base = { name: 'Pessoa Fictícia', cpf: '52998224725', contractType: 'pj', role: 'Analista', unitId: 'u', userId: '',
      admissionDate: '2026-01-05', weeklyHours: 40, pay: '9.500,00', pjCnpj: '' }
    expect(employeeInputSchema.safeParse(base).success).toBe(false)
    const parsed = employeeInputSchema.parse({ ...base, pjCnpj: '11.222.333/0001-81' })
    expect(parsed.pay).toBe('9500.00')
  })

  it('soma os períodos aquisitivos completos e desconta as férias do mais antigo', () => {
    expect(vacationBalance('2024-03-10', '2025-03-09', []).available).toBe(0)
    const result = vacationBalance('2024-03-10', '2026-03-10', [20, 15])
    expect(result.periods).toEqual([
      { starts: '2024-03-10', ends: '2025-03-10', days: 0 },
      { starts: '2025-03-10', ends: '2026-03-10', days: 25 },
    ])
    expect(result.available).toBe(25)
  })

  it('aplica as regras de fracionamento', () => {
    expect(vacationSplitBlock([30])).toBeUndefined()
    expect(vacationSplitBlock([10, 10])).toMatch(/14 dias/)
    expect(vacationSplitBlock([14, 10, 6])).toBeUndefined()
    expect(vacationSplitBlock([4])).toMatch(/5 dias/)
    expect(vacationSplitBlock([10, 5, 5, 5])).toMatch(/3 períodos/)
    expect(vacationSplitBlock([10])).toBeUndefined()
  })
})
