import { describe, expect, it } from 'vitest'
import type { FinanceOverview } from '../../domain/finance-titles'
import {
  buildCashflowSeries, computeFinanceMetrics, daysOverdue, filterFinanceTitles, installmentState, quickFilterCounts,
} from './financeModel'

const today = '2026-12-08'

const sampleOverview: FinanceOverview = {
  canCreate: true,
  canManageAccounts: true,
  units: [
    { id: 'u-eng', name: 'Operações e Engenharia' },
    { id: 'u-rh', name: 'Recursos Humanos e DP' },
  ],
  categories: [
    { id: 'c-rec', code: '1.01', name: 'Receita de serviços', kind: 'income', active: true },
    { id: 'c-soft', code: '2.01', name: 'Softwares e licenças', kind: 'expense', active: true },
    { id: 'c-pes', code: '2.02', name: 'Pessoal e prestadores PJ', kind: 'expense', active: true },
  ],
  bankAccounts: [
    { id: 'b-1', name: 'Conta Principal', bank: 'Itaú', active: true },
  ],
  titles: [
    {
      id: 't-oracle',
      kind: 'payable',
      counterparty: 'Oracle / Licenciamento Anual',
      categoryId: 'c-soft',
      categoryName: 'Softwares e licenças',
      unitId: 'u-eng',
      unitName: 'Operações e Engenharia',
      documentRef: 'NF-2026-01',
      description: 'Renovação anual',
      total: '24000.00',
      issueDate: '2026-12-01',
      createdBy: 'u1',
      createdByName: 'Ana',
      status: 'open',
      approval: 'pending',
      requiredApprovals: 2,
      purchaseId: null,
      canApprove: true,
      canSettle: true,
      canUpdate: true,
      approvals: [],
      installments: [
        { id: 'i-o1', titleId: 't-oracle', number: 1, dueDate: '2026-12-23', amount: '12000.00', paidOn: null, bankAccountId: null },
        { id: 'i-o2', titleId: 't-oracle', number: 2, dueDate: '2027-01-22', amount: '12000.00', paidOn: null, bankAccountId: null },
      ],
    },
    {
      id: 't-aws',
      kind: 'payable',
      counterparty: 'AWS / Cloud Services BR',
      categoryId: 'c-soft',
      categoryName: 'Softwares e licenças',
      unitId: 'u-eng',
      unitName: 'Operações e Engenharia',
      documentRef: 'INV-90',
      description: 'Infraestrutura cloud',
      total: '2350.00',
      issueDate: '2026-11-10',
      createdBy: 'u1',
      createdByName: 'Ana',
      status: 'open',
      approval: 'approved',
      requiredApprovals: 1,
      purchaseId: null,
      canApprove: false,
      canSettle: true,
      canUpdate: true,
      approvals: [{ titleId: 't-aws', approverId: 'u2', approverName: 'Eduardo Lima', decision: 'approved' }],
      installments: [
        { id: 'i-aws1', titleId: 't-aws', number: 1, dueDate: '2026-12-05', amount: '2350.00', paidOn: null, bankAccountId: null },
      ],
    },
    {
      id: 't-cli',
      kind: 'receivable',
      counterparty: 'Cliente Alpha Engenharia',
      categoryId: 'c-rec',
      categoryName: 'Receita de serviços',
      unitId: 'u-eng',
      unitName: 'Operações e Engenharia',
      documentRef: 'FAT-44',
      description: 'Medição mensal',
      total: '30000.00',
      issueDate: '2026-11-20',
      createdBy: 'u2',
      createdByName: 'Eduardo Lima',
      status: 'partial',
      approval: 'notRequired',
      requiredApprovals: 0,
      purchaseId: null,
      canApprove: false,
      canSettle: true,
      canUpdate: false,
      approvals: [],
      installments: [
        { id: 'i-c1', titleId: 't-cli', number: 1, dueDate: '2026-12-01', amount: '10000.00', paidOn: '2026-12-01', bankAccountId: 'b-1' },
        { id: 'i-c2', titleId: 't-cli', number: 2, dueDate: '2026-12-08', amount: '20000.00', paidOn: null, bankAccountId: null },
      ],
    },
    {
      id: 't-canc',
      kind: 'payable',
      counterparty: 'Título Cancelado',
      categoryId: 'c-pes',
      categoryName: 'Pessoal e prestadores PJ',
      unitId: 'u-rh',
      unitName: 'Recursos Humanos e DP',
      documentRef: '',
      description: '',
      total: '5000.00',
      issueDate: '2026-12-01',
      createdBy: 'u1',
      createdByName: 'Ana',
      status: 'cancelled',
      approval: 'pending',
      requiredApprovals: 1,
      purchaseId: null,
      canApprove: false,
      canSettle: false,
      canUpdate: false,
      approvals: [],
      installments: [
        { id: 'i-x1', titleId: 't-canc', number: 1, dueDate: '2026-12-02', amount: '5000.00', paidOn: null, bankAccountId: null },
      ],
    },
  ],
}

describe('financeModel', () => {
  it('classifica vencimentos e calcula métricas consolidadas corretamente', () => {
    expect(installmentState(sampleOverview.titles[1].installments[0], 'open', today)).toBe('overdue')
    expect(daysOverdue('2026-12-05', today)).toBe(3)
    expect(installmentState(sampleOverview.titles[2].installments[0], 'partial', today)).toBe('paid')
    expect(installmentState(sampleOverview.titles[2].installments[1], 'partial', today)).toBe('due_today')
    expect(installmentState(sampleOverview.titles[0].installments[0], 'open', today)).toBe('upcoming')
    expect(installmentState(sampleOverview.titles[3].installments[0], 'cancelled', today)).toBe('cancelled')

    const metrics = computeFinanceMetrics(sampleOverview, today)
    expect(metrics.openReceivableAmount).toBe(20000)
    expect(metrics.openPayableAmount).toBe(26350)
    expect(metrics.netProjected).toBe(-6350)
    expect(metrics.pendingApprovalCount).toBe(1)
    expect(metrics.overdueTitlesCount).toBe(1)
    expect(metrics.overdueAmount).toBe(2350)
    expect(metrics.dueTodayCount).toBe(1)
    expect(metrics.dueTodayAmount).toBe(20000)
    expect(metrics.settledThisMonthReceivable).toBe(10000)
    expect(metrics.settledInstallments).toHaveLength(1)
  })

  it('filtra por direção, status de aprovação, vencidos, período, centro de custo e busca sem acento', () => {
    const base = {
      mode: 'all' as const,
      quick: 'all' as const,
      unitId: '',
      categoryId: '',
      period: 'all' as const,
      customFrom: '',
      customTo: '',
      search: '',
    }

    expect(filterFinanceTitles(sampleOverview.titles, base, today)).toHaveLength(4)
    expect(filterFinanceTitles(sampleOverview.titles, { ...base, quick: 'payable' }, today).map(t => t.id)).toEqual(['t-oracle', 't-aws', 't-canc'])
    expect(filterFinanceTitles(sampleOverview.titles, { ...base, quick: 'receivable' }, today).map(t => t.id)).toEqual(['t-cli'])
    expect(filterFinanceTitles(sampleOverview.titles, { ...base, quick: 'pending' }, today).map(t => t.id)).toEqual(['t-oracle'])
    expect(filterFinanceTitles(sampleOverview.titles, { ...base, quick: 'approved' }, today).map(t => t.id)).toEqual(['t-aws', 't-cli'])
    expect(filterFinanceTitles(sampleOverview.titles, { ...base, quick: 'overdue' }, today).map(t => t.id)).toEqual(['t-aws'])
    expect(filterFinanceTitles(sampleOverview.titles, { ...base, period: 'next_30' }, today).map(t => t.id)).toEqual(['t-oracle', 't-cli'])
    expect(filterFinanceTitles(sampleOverview.titles, { ...base, period: 'custom', customFrom: '2027-01-01', customTo: '2027-01-31' }, today).map(t => t.id)).toEqual(['t-oracle'])
    expect(filterFinanceTitles(sampleOverview.titles, { ...base, search: 'operacoes' }, today).map(t => t.id)).toEqual(['t-oracle', 't-aws', 't-cli'])

    const counts = quickFilterCounts(sampleOverview.titles, 'all', today)
    expect(counts).toEqual({ all: 4, payable: 3, receivable: 1, pending: 1, approved: 2, overdue: 1 })
  })

  it('constrói série mensal de fluxo de caixa incluindo vencimentos futuros', () => {
    const series = buildCashflowSeries(sampleOverview, today, 6, 'projected')
    expect(series).toHaveLength(6)
    const jan27 = series.find(point => point.key === '2027-01')
    expect(jan27).toMatchObject({ income: 0, costs: 12000, net: -12000 })
    const dec26 = series.find(point => point.key === '2026-12')
    expect(dec26).toMatchObject({ income: 30000, costs: 14350, net: 15650 })
  })
})
