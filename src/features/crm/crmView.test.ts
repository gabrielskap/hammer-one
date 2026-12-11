import { expect, it } from 'vitest'
import type { Deal } from '../../domain/crm'
import { forecastSignal, pipelineMetrics } from './crmView'

const base = { id: 'deal', title: 'Acompanhamento comercial', clientId: 'company', ownerId: 'owner', unitId: 'unit',
  value: '1300.25', expectedClose: '2026-12-06', lostReason: '', canMove: true }

it('calcula valores em aberto e conversão do mês pelas datas de fechamento', () => {
  const overdue: Deal = { ...base, stage: 'qualification' }
  const due: Deal = { ...base, stage: 'proposal', value: '2200.50', expectedClose: '2026-12-18' }
  const future: Deal = { ...base, stage: 'lead', value: '99.75', expectedClose: '2027-01-04' }
  const won: Deal = { ...base, stage: 'won', closedOn: '2026-12-04' }
  const lost: Deal = { ...base, stage: 'lost', closedOn: '2026-12-10' }
  const today = '2026-12-11'
  expect(pipelineMetrics([overdue, due, future, won, lost], today)).toEqual({
    value: 360050, monthly: 350075, active: 3, overdue: 1, conversion: 0.5, wonValue: 130025,
  })
  expect(forecastSignal(overdue, today)?.tone).toBe('late')
  expect(forecastSignal(due, today)?.tone).toBe('soon')
  expect(forecastSignal(won, today)).toBeUndefined()
})
