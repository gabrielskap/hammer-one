import { z } from 'zod'
import { addDaysIso, contractTypes, hasExpiringVacation } from '../../domain/people'

export const peopleKey = ['people'] as const
export const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

export const balanceSchema = z.object({
  periods: z.array(z.object({ starts: z.string(), ends: z.string(), days: z.number() })),
  available: z.number(),
})

export const requestSchema = z.object({
  id: z.string(),
  startsOn: z.string(),
  days: z.number(),
  status: z.string(),
  canDecide: z.boolean().optional(),
})

export const pjInvoiceSchema = z.object({
  id: z.string(),
  employeeId: z.string(),
  competence: z.string(),
  amount: z.string(),
  documentRef: z.string(),
  financeTitleId: z.string(),
  titleStatus: z.string(),
  approvalStatus: z.string(),
  issueDate: z.string(),
})

export const employeeSchema = z.object({
  id: z.string(),
  name: z.string(),
  cpf: z.string(),
  contractType: z.enum(['clt', 'pj']),
  role: z.string(),
  unitId: z.string(),
  unitName: z.string(),
  userId: z.string().nullable(),
  admissionDate: z.string(),
  weeklyHours: z.number(),
  pay: z.string().optional(),
  pjCnpj: z.string().nullable(),
  terminationDate: z.string().nullable(),
  terminationReason: z.string().nullable(),
  vacation: balanceSchema.optional(),
  vacationRequests: z.array(requestSchema),
  steps: z.array(z.object({ position: z.number(), step: z.string(), done: z.boolean() })),
  canEdit: z.boolean(),
  canApproveVacation: z.boolean(),
})

export const overviewSchema = z.object({
  today: z.string().optional(),
  employees: z.array(employeeSchema),
  pjInvoices: z.array(pjInvoiceSchema).default([]),
  units: z.array(z.object({ id: z.string(), name: z.string() })),
  users: z.array(z.object({ id: z.string(), name: z.string() })),
  canCreate: z.boolean(),
  seesPay: z.boolean(),
})

export type Overview = z.infer<typeof overviewSchema>
export type Employee = Overview['employees'][number]
export type PjInvoice = Overview['pjInvoices'][number]
export type VacationRequest = Employee['vacationRequests'][number]

export type PeopleSection = 'visao-geral' | 'colaboradores' | 'admissoes' | 'ferias' | 'folha-nf' | 'desligamentos'

export const vacationStatusLabel: Record<string, string> = {
  pending: 'Pendente',
  approved: 'Aprovada',
  rejected: 'Recusada',
}

export const financeStatusLabel: Record<string, string> = {
  open: 'Em aberto',
  partial: 'Parcialmente pago',
  paid: 'Liquidado',
  cancelled: 'Cancelado',
}

export const financeApprovalLabel: Record<string, string> = {
  pending: 'Aguardando aprovação',
  approved: 'Aprovado',
  rejected: 'Reprovado',
  notRequired: 'Sem aprovação',
}

export function workspaceToday(data: Overview) {
  return data.today ?? new Date().toISOString().slice(0, 10)
}

export function admissionSummary(employee: Employee) {
  const total = employee.steps.length
  const done = employee.steps.filter(step => step.done).length
  const pending = total - done
  const percent = total ? Math.round((done / total) * 100) : 100
  const nextStep = employee.steps.find(step => !step.done)
  return { total, done, pending, percent, nextStep }
}

export type QuickFilter = 'all' | 'clt' | 'pj' | 'pending_admission' | 'terminated'

export type DirectoryFilters = {
  search: string
  quick: QuickFilter
  unitId: string
}

export function normalizeDigits(value: string) {
  return value.replace(/\D/g, '')
}

export function filterEmployees(employees: Employee[], filters: DirectoryFilters) {
  const query = filters.search.trim().toLocaleLowerCase('pt-BR')
  const queryDigits = normalizeDigits(query)
  return employees.filter(employee => {
    if (filters.quick === 'terminated') {
      if (!employee.terminationDate) return false
    } else if (employee.terminationDate) {
      return false
    }

    if (filters.quick === 'clt' && employee.contractType !== 'clt') return false
    if (filters.quick === 'pj' && employee.contractType !== 'pj') return false
    if (filters.quick === 'pending_admission' && admissionSummary(employee).pending === 0) return false
    if (filters.unitId && employee.unitId !== filters.unitId) return false

    if (!query) return true
    const haystack = `${employee.name} ${employee.role} ${employee.unitName} ${contractTypes[employee.contractType]}`.toLocaleLowerCase('pt-BR')
    if (haystack.includes(query)) return true
    if (queryDigits && normalizeDigits(employee.cpf).includes(queryDigits)) return true
    return false
  })
}

export function computePeopleMetrics(data: Overview, today: string) {
  const active = data.employees.filter(employee => !employee.terminationDate)
  const terminated = data.employees.filter(employee => Boolean(employee.terminationDate))
  const cltActive = active.filter(employee => employee.contractType === 'clt')
  const pjActive = active.filter(employee => employee.contractType === 'pj')
  const pendingAdmissions = active.filter(employee => admissionSummary(employee).pending > 0)
  const pendingStepsTotal = pendingAdmissions.reduce((sum, employee) => sum + admissionSummary(employee).pending, 0)

  const pendingVacations = active.flatMap(employee =>
    employee.vacationRequests
      .filter(request => request.status === 'pending')
      .map(request => ({ employee, request })),
  )
  const scheduledVacations = active.flatMap(employee =>
    employee.vacationRequests
      .filter(request => request.status === 'approved' && addDaysIso(request.startsOn, request.days - 1) >= today)
      .map(request => ({ employee, request })),
  )
  const expiringVacations = cltActive.filter(employee =>
    employee.vacation ? hasExpiringVacation(employee.vacation.periods, employee.vacation.available) : false,
  )

  const currentComp = today.slice(0, 7)
  const invoicesThisMonth = new Set(
    data.pjInvoices.filter(invoice => invoice.competence === currentComp).map(invoice => invoice.employeeId),
  )
  const pjMissingInvoice = data.seesPay ? pjActive.filter(employee => !invoicesThisMonth.has(employee.id)) : []
  const pjPendingApproval = data.pjInvoices.filter(
    invoice => invoice.competence === currentComp && invoice.approvalStatus === 'pending',
  )

  const cltMonthlyBase = cltActive.reduce((sum, employee) => sum + Number(employee.pay ?? 0), 0)
  const pjMonthlyBase = pjActive.reduce((sum, employee) => sum + Number(employee.pay ?? 0), 0)

  return {
    active,
    terminated,
    cltActive,
    pjActive,
    pendingAdmissions,
    pendingStepsTotal,
    pendingVacations,
    scheduledVacations,
    expiringVacations,
    currentComp,
    pjMissingInvoice,
    pjPendingApproval,
    cltMonthlyBase,
    pjMonthlyBase,
  }
}

export function availableFilterUnits(data: Overview) {
  const map = new Map<string, string>()
  for (const unit of data.units) map.set(unit.id, unit.name)
  for (const employee of data.employees) map.set(employee.unitId, employee.unitName)
  return Array.from(map, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
}
