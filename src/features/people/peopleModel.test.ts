import { describe, expect, it } from 'vitest'
import { computePeopleMetrics, filterEmployees, type Overview } from './peopleModel'

const sampleData: Overview = {
  today: '2026-12-08',
  canCreate: true,
  seesPay: true,
  units: [
    { id: 'u-dp', name: 'Recursos Humanos e DP' },
    { id: 'u-eng', name: 'Operações e Engenharia' },
  ],
  users: [],
  employees: [
    {
      id: 'e1',
      name: 'Camila Ferreira Rocha',
      cpf: '11122233396',
      contractType: 'clt',
      role: 'Analista de Departamento Pessoal',
      unitId: 'u-dp',
      unitName: 'Recursos Humanos e DP',
      userId: null,
      admissionDate: '2025-08-08',
      weeklyHours: 44,
      pay: '5800.00',
      pjCnpj: null,
      terminationDate: null,
      terminationReason: null,
      vacation: { periods: [{ starts: '2025-08-08', ends: '2026-08-08', days: 30 }], available: 30 },
      vacationRequests: [],
      steps: [{ position: 0, step: 'Docs', done: true }],
      canEdit: true,
      canApproveVacation: true,
    },
    {
      id: 'e2',
      name: 'Lucas Almeida Santos',
      cpf: '44455566619',
      contractType: 'pj',
      role: 'Arquiteto de Soluções PJ',
      unitId: 'u-eng',
      unitName: 'Operações e Engenharia',
      userId: null,
      admissionDate: '2026-06-11',
      weeklyHours: 40,
      pay: '16000.00',
      pjCnpj: '11222333000181',
      terminationDate: null,
      terminationReason: null,
      vacationRequests: [],
      steps: [{ position: 0, step: 'Contrato', done: false }],
      canEdit: true,
      canApproveVacation: true,
    },
    {
      id: 'e3',
      name: 'Pessoa Desligada',
      cpf: '99988877766',
      contractType: 'clt',
      role: 'Analista',
      unitId: 'u-dp',
      unitName: 'Recursos Humanos e DP',
      userId: null,
      admissionDate: '2024-01-10',
      weeklyHours: 40,
      pay: '4200.00',
      pjCnpj: null,
      terminationDate: '2026-10-15',
      terminationReason: 'Pedido de demissão',
      vacation: { periods: [], available: 0 },
      vacationRequests: [],
      steps: [],
      canEdit: false,
      canApproveVacation: false,
    },
  ],
  pjInvoices: [],
}

describe('peopleModel', () => {
  it('filtra colaboradores por busca textual, CPF, vínculo, admissão pendente e desligados', () => {
    expect(filterEmployees(sampleData.employees, { search: '', quick: 'all', unitId: '' }).map(e => e.id)).toEqual(['e1', 'e2'])
    expect(filterEmployees(sampleData.employees, { search: '', quick: 'clt', unitId: '' }).map(e => e.id)).toEqual(['e1'])
    expect(filterEmployees(sampleData.employees, { search: '', quick: 'pj', unitId: '' }).map(e => e.id)).toEqual(['e2'])
    expect(filterEmployees(sampleData.employees, { search: '', quick: 'pending_admission', unitId: '' }).map(e => e.id)).toEqual(['e2'])
    expect(filterEmployees(sampleData.employees, { search: '', quick: 'terminated', unitId: '' }).map(e => e.id)).toEqual(['e3'])
    expect(filterEmployees(sampleData.employees, { search: '444.555', quick: 'all', unitId: '' }).map(e => e.id)).toEqual(['e2'])
    expect(filterEmployees(sampleData.employees, { search: 'Arquiteto', quick: 'all', unitId: '' }).map(e => e.id)).toEqual(['e2'])
    expect(filterEmployees(sampleData.employees, { search: '', quick: 'all', unitId: 'u-dp' }).map(e => e.id)).toEqual(['e1'])
  })

  it('calcula indicadores de headcount, onboarding, férias e alertas de NF PJ', () => {
    const metrics = computePeopleMetrics(sampleData, '2026-12-08')
    expect(metrics.active).toHaveLength(2)
    expect(metrics.terminated).toHaveLength(1)
    expect(metrics.cltActive).toHaveLength(1)
    expect(metrics.pjActive).toHaveLength(1)
    expect(metrics.pendingAdmissions).toHaveLength(1)
    expect(metrics.expiringVacations).toHaveLength(1)
    expect(metrics.pjMissingInvoice.map(e => e.id)).toEqual(['e2'])
    expect(metrics.cltMonthlyBase).toBe(5800)
    expect(metrics.pjMonthlyBase).toBe(16000)

    const withInvoice = computePeopleMetrics({
      ...sampleData,
      pjInvoices: [{
        id: 'inv1', employeeId: 'e2', competence: '2026-12', amount: '16000.00',
        documentRef: 'NF-100', financeTitleId: 'ft1', titleStatus: 'open', approvalStatus: 'pending', issueDate: '2026-12-05',
      }],
    }, '2026-12-08')
    expect(withInvoice.pjMissingInvoice).toHaveLength(0)
    expect(withInvoice.pjPendingApproval).toHaveLength(1)
  })
})
