import { describe, expect, it } from 'vitest'
import { billingTermsSchema, measurementCents, projectMargin, rateOn } from './billing'

describe('faturamento e margem do projeto', () => {
  it('calcula a medição em centavos sem erro de ponto flutuante', () => {
    expect(measurementCents('12.5', '187.30')).toBe(234125)
    expect(measurementCents('0.1', '0.3')).toBe(3)
  })

  it('usa o custo-hora vigente na data de cada apontamento', () => {
    const rates = [
      { userId: 'ana', validFrom: '2026-01-01', hourlyCost: '80.00' },
      { userId: 'ana', validFrom: '2026-07-01', hourlyCost: '95.50' },
    ]
    expect(rateOn(rates, 'ana', '2026-06-30')).toBe(8000)
    expect(rateOn(rates, 'ana', '2026-07-01')).toBe(9550)
    expect(rateOn(rates, 'ana', '2025-12-31')).toBeUndefined()
  })

  it('considera só horas aprovadas no custo e aponta quem está sem custo-hora', () => {
    const result = projectMargin({
      revenueCents: [1_000_000],
      costCents: [50_000],
      rates: [{ userId: 'ana', validFrom: '2026-01-01', hourlyCost: '100' }],
      hours: [
        { ownerId: 'ana', date: '2026-03-02', hundredths: 1050, status: 'approved' },
        { ownerId: 'ana', date: '2026-03-03', hundredths: 800, status: 'pending' },
        { ownerId: 'bia', date: '2026-03-03', hundredths: 200, status: 'approved' },
        { ownerId: 'bia', date: '2026-03-04', hundredths: 300, status: 'returned' },
      ],
    })
    expect(result).toMatchObject({ revenue: 1_000_000, labor: 105_000, costs: 50_000, margin: 845_000, marginPercent: 84.5,
      approvedHundredths: 1250, pendingHundredths: 800, unpricedOwners: ['bia'] })
  })

  it('valida a vigência e o preço das condições de cobrança', () => {
    const base = { clientName: 'Cliente fictício', contractRef: 'CT-01', billingMode: 'ust', unitPrice: '150,00', startsOn: '2026-01-01', endsOn: '' }
    expect(billingTermsSchema.parse(base).unitPrice).toBe('150.00')
    expect(billingTermsSchema.safeParse({ ...base, endsOn: '2025-12-31' }).success).toBe(false)
    expect(billingTermsSchema.safeParse({ ...base, unitPrice: '1,234' }).success).toBe(false)
  })
})
