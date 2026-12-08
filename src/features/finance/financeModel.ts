import type { FinanceOverview, TitleKind, TitleStatus } from '../../domain/finance-titles'
import { normalize } from '../../ui/components'

export const financeOverviewKey = ['finance'] as const

const brlFormatter = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const monthLabelFormatter = new Intl.DateTimeFormat('pt-BR', { month: 'short', year: '2-digit', timeZone: 'UTC' })

export const brl = (value: string | number) => brlFormatter.format(Number(value))

export type FinanceTitle = FinanceOverview['titles'][number]
export type FinanceInstallment = FinanceTitle['installments'][number]
export type FinanceCategory = FinanceOverview['categories'][number]
export type FinanceBankAccount = FinanceOverview['bankAccounts'][number]

export type FinanceSection =
  | 'visao-geral'
  | 'todos-os-lancamentos'
  | 'contas-a-pagar'
  | 'contas-a-receber'
  | 'conciliacao-bancaria'
  | 'centros-custo-categorias'

export type FinanceListMode = 'all' | 'payable' | 'receivable'
export type FinanceQuickFilter = 'all' | 'payable' | 'receivable' | 'pending' | 'approved' | 'overdue'
export type FinancePeriodPreset = 'all' | 'this_month' | 'next_30' | 'overdue' | 'custom'
export type InstallmentState = 'paid' | 'cancelled' | 'overdue' | 'due_today' | 'upcoming'

export type FinanceTitleFilters = {
  mode: FinanceListMode
  quick: FinanceQuickFilter
  unitId: string
  categoryId: string
  period: FinancePeriodPreset
  customFrom: string
  customTo: string
  search: string
}

export function addDaysIso(isoDate: string, deltaDays: number) {
  const [year, month, day] = isoDate.split('-').map(Number)
  const target = new Date(Date.UTC(year, month - 1, day + deltaDays))
  return target.toISOString().slice(0, 10)
}

export function monthStartIso(isoDate: string) {
  return `${isoDate.slice(0, 7)}-01`
}

export function monthEndIso(isoDate: string) {
  const [year, month] = isoDate.split('-').map(Number)
  const target = new Date(Date.UTC(year, month, 0))
  return target.toISOString().slice(0, 10)
}

export function daysOverdue(dueDate: string, today: string) {
  const diff = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${dueDate}T00:00:00Z`)) / 86_400_000)
  return Math.max(0, diff)
}

export function installmentState(installment: Pick<FinanceInstallment, 'dueDate' | 'paidOn'>, titleStatus: TitleStatus, today: string): InstallmentState {
  if (installment.paidOn) return 'paid'
  if (titleStatus === 'cancelled') return 'cancelled'
  if (installment.dueDate < today) return 'overdue'
  if (installment.dueDate === today) return 'due_today'
  return 'upcoming'
}

export function titleInstallmentSummary(title: FinanceTitle, today: string) {
  const sorted = [...title.installments].sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.number - b.number)
  const isCancelled = title.status === 'cancelled'
  const openInstallments = isCancelled ? [] : sorted.filter(item => !item.paidOn)
  const paidInstallments = sorted.filter(item => Boolean(item.paidOn))
  const overdueInstallments = openInstallments.filter(item => item.dueDate < today)
  const dueTodayInstallments = openInstallments.filter(item => item.dueDate === today)
  const openAmount = openInstallments.reduce((sum, item) => sum + Number(item.amount), 0)
  const paidAmount = paidInstallments.reduce((sum, item) => sum + Number(item.amount), 0)
  const nextInstallment = openInstallments[0] ?? sorted[sorted.length - 1]
  const canSettleNow =
    title.canSettle &&
    !isCancelled &&
    (title.approval === 'approved' || title.approval === 'notRequired') &&
    openInstallments.length > 0

  return {
    sorted,
    openInstallments,
    paidInstallments,
    overdueInstallments,
    dueTodayInstallments,
    openAmount,
    paidAmount,
    nextInstallment,
    canSettleNow,
    hasOverdue: overdueInstallments.length > 0,
    hasDueToday: dueTodayInstallments.length > 0,
  }
}

function titleMatchesPeriod(title: FinanceTitle, period: FinancePeriodPreset, customFrom: string, customTo: string, today: string) {
  if (period === 'all') return true
  const candidates = title.status === 'cancelled'
    ? title.installments.map(item => item.dueDate)
    : title.installments.some(item => !item.paidOn)
      ? title.installments.filter(item => !item.paidOn).map(item => item.dueDate)
      : title.installments.map(item => item.paidOn ?? item.dueDate)

  if (period === 'this_month') {
    const start = monthStartIso(today)
    const end = monthEndIso(today)
    return candidates.some(date => date >= start && date <= end)
  }
  if (period === 'next_30') {
    const end = addDaysIso(today, 30)
    return candidates.some(date => date >= today && date <= end)
  }
  if (period === 'overdue') {
    return title.status !== 'cancelled' && title.installments.some(item => !item.paidOn && item.dueDate < today)
  }
  if (period === 'custom') {
    if (!customFrom && !customTo) return true
    return candidates.some(date => (!customFrom || date >= customFrom) && (!customTo || date <= customTo))
  }
  return true
}

export function matchesQuickFilter(title: FinanceTitle, quick: FinanceQuickFilter, today: string) {
  if (quick === 'all') return true
  if (quick === 'payable') return title.kind === 'payable'
  if (quick === 'receivable') return title.kind === 'receivable'
  if (quick === 'pending') return title.status !== 'cancelled' && title.approval === 'pending'
  if (quick === 'approved') return title.status !== 'cancelled' && (title.approval === 'approved' || title.approval === 'notRequired')
  if (quick === 'overdue') return title.status !== 'cancelled' && title.installments.some(item => !item.paidOn && item.dueDate < today)
  return true
}

export function filterFinanceTitles(titles: FinanceTitle[], filters: FinanceTitleFilters, today: string) {
  const query = normalize(filters.search)
  return titles.filter(title => {
    if (filters.mode === 'payable' && title.kind !== 'payable') return false
    if (filters.mode === 'receivable' && title.kind !== 'receivable') return false
    if (!matchesQuickFilter(title, filters.quick, today)) return false
    if (filters.unitId && title.unitId !== filters.unitId) return false
    if (filters.categoryId && title.categoryId !== filters.categoryId) return false
    if (!titleMatchesPeriod(title, filters.period, filters.customFrom, filters.customTo, today)) return false
    if (!query) return true
    const haystack = normalize([title.counterparty, title.documentRef, title.description, title.categoryName, title.unitName, title.createdByName].join(' '))
    return haystack.includes(query)
  })
}

export function availableFilterUnits(data: FinanceOverview) {
  const map = new Map<string, string>()
  for (const unit of data.units) map.set(unit.id, unit.name)
  for (const title of data.titles) map.set(title.unitId, title.unitName)
  return Array.from(map, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
}

export function availableFilterCategories(data: FinanceOverview, mode: FinanceListMode) {
  return data.categories.filter(item => {
    if (mode === 'payable') return item.kind === 'expense'
    if (mode === 'receivable') return item.kind === 'income'
    return true
  })
}

export type CashflowMode = 'projected' | 'open' | 'realized'

export type CashflowPoint = {
  key: string
  month: string
  income: number
  costs: number
  net: number
}

export function buildCashflowSeries(data: FinanceOverview, today: string, monthsCount = 6, mode: CashflowMode = 'projected'): CashflowPoint[] {
  const byMonth = new Map<string, { income: number; costs: number }>()
  let end = today.slice(0, 7)

  for (const title of data.titles) {
    if (title.status === 'cancelled') continue
    for (const installment of title.installments) {
      const include =
        mode === 'projected'
          ? true
          : mode === 'open'
            ? !installment.paidOn
            : Boolean(installment.paidOn)
      if (!include) continue
      const targetDate = mode === 'realized' ? installment.paidOn! : installment.paidOn ?? installment.dueDate
      const monthKey = targetDate.slice(0, 7)
      const current = byMonth.get(monthKey) ?? { income: 0, costs: 0 }
      const cents = Math.round(Number(installment.amount) * 100)
      if (title.kind === 'receivable') current.income += cents
      else current.costs += cents
      byMonth.set(monthKey, current)
      if (mode !== 'realized' && monthKey > end) end = monthKey
    }
  }

  const last = new Date(`${end}-01T00:00:00Z`)
  return Array.from({ length: monthsCount }, (_, index) => {
    const cursor = new Date(last)
    cursor.setUTCMonth(last.getUTCMonth() + index - (monthsCount - 1))
    const key = cursor.toISOString().slice(0, 7)
    const totals = byMonth.get(key)
    const income = (totals?.income ?? 0) / 100
    const costs = (totals?.costs ?? 0) / 100
    return {
      key,
      month: monthLabelFormatter.format(cursor),
      income,
      costs,
      net: income - costs,
    }
  })
}

export function computeFinanceMetrics(data: FinanceOverview, today: string) {
  const currentMonth = today.slice(0, 7)
  const next30Limit = addDaysIso(today, 30)
  const activeTitles = data.titles.filter(title => title.status !== 'cancelled')

  let openReceivableAmount = 0
  let openReceivableCount = 0
  let openReceivableInstallments = 0
  let openPayableAmount = 0
  let openPayableCount = 0
  let openPayableInstallments = 0
  let settledThisMonthReceivable = 0
  let settledThisMonthPayable = 0
  let settledTotalAmount = 0
  let settledInstallmentsCount = 0
  let readyToSettleCount = 0
  let readyToSettleAmount = 0
  let upcoming30Receivable = 0
  let upcoming30Payable = 0
  let pendingApprovalAmount = 0
  let overdueInstallmentsCount = 0
  let overdueAmount = 0
  let overduePayableAmount = 0
  let overduePayableCount = 0
  let overdueReceivableAmount = 0
  let overdueReceivableCount = 0
  let dueTodayCount = 0
  let dueTodayAmount = 0

  const pendingApprovalTitles: FinanceTitle[] = []
  const overdueTitles: FinanceTitle[] = []
  const attentionTitleIds = new Set<string>()
  const bankMap = new Map(data.bankAccounts.map(account => [account.id, account]))
  const settledInstallments: {
    installment: FinanceInstallment
    title: FinanceTitle
    bankLabel: string
  }[] = []

  const unitTotals = new Map<string, { unitId: string; unitName: string; titleCount: number; openReceivable: number; openPayable: number; overdueCount: number }>()
  for (const unit of availableFilterUnits(data)) {
    unitTotals.set(unit.id, { unitId: unit.id, unitName: unit.name, titleCount: 0, openReceivable: 0, openPayable: 0, overdueCount: 0 })
  }

  const categoryTotals = new Map<string, {
    categoryId: string; code: string; name: string; kind: 'income' | 'expense'; active: boolean
    titleCount: number; totalAmount: number; openAmount: number
  }>()
  for (const category of data.categories) {
    categoryTotals.set(category.id, {
      categoryId: category.id, code: category.code, name: category.name, kind: category.kind, active: category.active,
      titleCount: 0, totalAmount: 0, openAmount: 0,
    })
  }

  for (const title of activeTitles) {
    const summary = titleInstallmentSummary(title, today)
    if (title.kind === 'receivable') {
      if (summary.openInstallments.length > 0) openReceivableCount += 1
      openReceivableInstallments += summary.openInstallments.length
      openReceivableAmount += summary.openAmount
    } else {
      if (summary.openInstallments.length > 0) openPayableCount += 1
      openPayableInstallments += summary.openInstallments.length
      openPayableAmount += summary.openAmount
    }

    if (title.approval === 'pending') {
      pendingApprovalTitles.push(title)
      pendingApprovalAmount += summary.openAmount
      attentionTitleIds.add(title.id)
    }

    if (summary.hasOverdue) {
      overdueTitles.push(title)
      attentionTitleIds.add(title.id)
    }

    const unitEntry = unitTotals.get(title.unitId) ?? {
      unitId: title.unitId, unitName: title.unitName, titleCount: 0, openReceivable: 0, openPayable: 0, overdueCount: 0,
    }
    unitEntry.titleCount += 1
    if (title.kind === 'receivable') unitEntry.openReceivable += summary.openAmount
    else unitEntry.openPayable += summary.openAmount
    if (summary.hasOverdue) unitEntry.overdueCount += summary.overdueInstallments.length
    unitTotals.set(title.unitId, unitEntry)

    const catEntry = categoryTotals.get(title.categoryId)
    if (catEntry) {
      catEntry.titleCount += 1
      catEntry.totalAmount += Number(title.total)
      catEntry.openAmount += summary.openAmount
    }

    for (const item of summary.sorted) {
      const amount = Number(item.amount)
      if (item.paidOn) {
        settledInstallmentsCount += 1
        settledTotalAmount += amount
        if (item.paidOn.startsWith(currentMonth)) {
          if (title.kind === 'receivable') settledThisMonthReceivable += amount
          else settledThisMonthPayable += amount
        }
        const account = item.bankAccountId ? bankMap.get(item.bankAccountId) : undefined
        settledInstallments.push({
          installment: item,
          title,
          bankLabel: account ? `${account.name} · ${account.bank}` : 'Conta não informada',
        })
      } else {
        if (title.approval === 'approved' || title.approval === 'notRequired') {
          readyToSettleCount += 1
          readyToSettleAmount += amount
        }
        if (item.dueDate >= today && item.dueDate <= next30Limit) {
          if (title.kind === 'receivable') upcoming30Receivable += amount
          else upcoming30Payable += amount
        }
        if (item.dueDate < today) {
          overdueInstallmentsCount += 1
          overdueAmount += amount
          if (title.kind === 'payable') {
            overduePayableCount += 1
            overduePayableAmount += amount
          } else {
            overdueReceivableCount += 1
            overdueReceivableAmount += amount
          }
        } else if (item.dueDate === today) {
          dueTodayCount += 1
          dueTodayAmount += amount
        }
      }
    }
  }

  settledInstallments.sort((a, b) => (b.installment.paidOn ?? '').localeCompare(a.installment.paidOn ?? ''))

  const unitSummaries = [...unitTotals.values()].sort((a, b) =>
    (b.openPayable + b.openReceivable) - (a.openPayable + a.openReceivable) || a.unitName.localeCompare(b.unitName, 'pt-BR'),
  )
  const categorySummaries = [...categoryTotals.values()].sort((a, b) => a.code.localeCompare(b.code, 'pt-BR'))

  return {
    activeTitles,
    openReceivableAmount,
    openReceivableCount,
    openReceivableInstallments,
    openPayableAmount,
    openPayableCount,
    openPayableInstallments,
    netProjected: openReceivableAmount - openPayableAmount,
    pendingApprovalTitles,
    pendingApprovalCount: pendingApprovalTitles.length,
    pendingApprovalAmount,
    overdueTitles,
    overdueTitlesCount: overdueTitles.length,
    overdueInstallmentsCount,
    overdueAmount,
    overduePayableAmount,
    overduePayableCount,
    overdueReceivableAmount,
    overdueReceivableCount,
    dueTodayCount,
    dueTodayAmount,
    actionAlertCount: attentionTitleIds.size,
    settledThisMonthReceivable,
    settledThisMonthPayable,
    settledTotalAmount,
    settledInstallmentsCount,
    readyToSettleCount,
    readyToSettleAmount,
    upcoming30Receivable,
    upcoming30Payable,
    settledInstallments,
    unitSummaries,
    categorySummaries,
  }
}

export function quickFilterCounts(titles: FinanceTitle[], mode: FinanceListMode, today: string) {
  const scoped = mode === 'all' ? titles : titles.filter(item => item.kind === mode)
  return {
    all: scoped.length,
    payable: scoped.filter(item => item.kind === 'payable').length,
    receivable: scoped.filter(item => item.kind === 'receivable').length,
    pending: scoped.filter(item => matchesQuickFilter(item, 'pending', today)).length,
    approved: scoped.filter(item => matchesQuickFilter(item, 'approved', today)).length,
    overdue: scoped.filter(item => matchesQuickFilter(item, 'overdue', today)).length,
  }
}

export function prioritizeAttentionTitles(titles: FinanceTitle[], today: string) {
  const score = (title: FinanceTitle) => {
    if (title.status === 'cancelled' || title.status === 'paid') return 5
    const summary = titleInstallmentSummary(title, today)
    if (summary.hasOverdue) return 0
    if (title.approval === 'pending') return 1
    if (summary.hasDueToday) return 2
    if (summary.openInstallments.length > 0) return 3
    return 4
  }
  return [...titles]
    .filter(item => item.status !== 'cancelled')
    .sort((a, b) => {
      const diff = score(a) - score(b)
      if (diff !== 0) return diff
      const aDue = titleInstallmentSummary(a, today).nextInstallment?.dueDate ?? a.issueDate
      const bDue = titleInstallmentSummary(b, today).nextInstallment?.dueDate ?? b.issueDate
      return aDue.localeCompare(bDue)
    })
}

export function defaultKindForMode(mode: FinanceListMode): TitleKind {
  return mode === 'receivable' ? 'receivable' : 'payable'
}
