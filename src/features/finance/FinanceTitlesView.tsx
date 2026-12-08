import {
  AlertTriangle, ArrowDownLeft, ArrowUpRight, Check, Eye, Plus, Scale, Search, SlidersHorizontal, X,
} from 'lucide-react'
import { Fragment, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { approvalStatuses, titleKinds, titleStatuses, type FinanceOverview, type TitleKind } from '../../domain/finance-titles'
import { Badge, Button, Empty, PageHeading } from '../../ui/components'
import { dateLabel } from '../records/Records'
import { ExpandChevron, TitleActionMenu } from './FinanceDialogs'
import {
  availableFilterCategories, availableFilterUnits, brl, computeFinanceMetrics, daysOverdue,
  defaultKindForMode, filterFinanceTitles, installmentState, quickFilterCounts, titleInstallmentSummary,
  type FinanceInstallment, type FinanceListMode, type FinancePeriodPreset, type FinanceQuickFilter, type FinanceTitle,
} from './financeModel'

const quickOptions = new Set<FinanceQuickFilter>(['all', 'payable', 'receivable', 'pending', 'approved', 'overdue'])

const modeMeta: Record<FinanceListMode, { title: string; description: string }> = {
  all: {
    title: 'Contas a pagar e receber',
    description: 'Listagem unificada com filtros por fluxo, alçada de aprovação, vencimentos e baixa por parcela.',
  },
  payable: {
    title: 'Contas a pagar',
    description: 'Obrigações com fornecedores, prestadores PJ, alçadas de aprovação e programação de pagamentos.',
  },
  receivable: {
    title: 'Contas a receber',
    description: 'Faturamento, clientes, cobranças em aberto e acompanhamento de recebimentos.',
  },
}

function approvalBadgeTone(approval: FinanceTitle['approval']) {
  if (approval === 'approved') return 'green' as const
  if (approval === 'notRequired') return 'blue' as const
  if (approval === 'rejected') return 'danger' as const
  return 'amber' as const
}

export function FinanceTitlesView({
  data,
  mode,
  today,
  deciding,
  onCreateTitle,
  onSelectTitle,
  onEditTitle,
  onApproveTitle,
  onRejectTitle,
  onCancelTitle,
  onSettleInstallment,
}: {
  data: FinanceOverview
  mode: FinanceListMode
  today: string
  deciding: boolean
  onCreateTitle: (defaultKind?: TitleKind) => void
  onSelectTitle: (title: FinanceTitle) => void
  onEditTitle: (title: FinanceTitle) => void
  onApproveTitle: (title: FinanceTitle) => void
  onRejectTitle: (title: FinanceTitle) => void
  onCancelTitle: (title: FinanceTitle) => void
  onSettleInstallment: (title: FinanceTitle, installment: FinanceInstallment) => void
}) {
  const [searchParams] = useSearchParams()
  const initialFilterParam = searchParams.get('filtro') as FinanceQuickFilter | null
  const initialUnitParam = searchParams.get('unidade') ?? ''

  const [search, setSearch] = useState('')
  const [quick, setQuick] = useState<FinanceQuickFilter>(
    initialFilterParam && quickOptions.has(initialFilterParam) ? initialFilterParam : 'all',
  )
  const [unitId, setUnitId] = useState(initialUnitParam)
  const [categoryId, setCategoryId] = useState('')
  const [period, setPeriod] = useState<FinancePeriodPreset>('all')
  const [customFrom, setCustomFrom] = useState('')
  const [customTo, setCustomTo] = useState('')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({})

  const metrics = computeFinanceMetrics(data, today)
  const units = availableFilterUnits(data)
  const categories = availableFilterCategories(data, mode)
  const counts = quickFilterCounts(data.titles, mode, today)

  const filtered = filterFinanceTitles(
    data.titles,
    { mode, quick, unitId, categoryId, period, customFrom, customTo, search },
    today,
  )

  const quickTabs: { id: FinanceQuickFilter; label: string; count: number }[] =
    mode === 'all'
      ? [
          { id: 'all', label: 'Todos', count: counts.all },
          { id: 'payable', label: 'A pagar', count: counts.payable },
          { id: 'receivable', label: 'A receber', count: counts.receivable },
          { id: 'pending', label: 'Aguardando aprovação', count: counts.pending },
          { id: 'approved', label: 'Aprovados', count: counts.approved },
          { id: 'overdue', label: 'Vencidos', count: counts.overdue },
        ]
      : mode === 'payable'
        ? [
            { id: 'all', label: 'Todos', count: counts.all },
            { id: 'pending', label: 'Aguardando aprovação', count: counts.pending },
            { id: 'approved', label: 'Aprovados', count: counts.approved },
            { id: 'overdue', label: 'Vencidos', count: counts.overdue },
          ]
        : [
            { id: 'all', label: 'Todos', count: counts.all },
            { id: 'approved', label: 'Em aberto / Liberados', count: counts.approved },
            { id: 'overdue', label: 'Vencidos', count: counts.overdue },
          ]

  const activeFiltersCount =
    (quick !== 'all' ? 1 : 0) + (unitId ? 1 : 0) + (categoryId ? 1 : 0) + (period !== 'all' ? 1 : 0)

  const hasAnyFilter = Boolean(search || activeFiltersCount > 0)

  function clearFilters() {
    setSearch('')
    setQuick('all')
    setUnitId('')
    setCategoryId('')
    setPeriod('all')
    setCustomFrom('')
    setCustomTo('')
  }

  function toggleExpand(id: string) {
    setExpandedIds(current => ({ ...current, [id]: !current[id] }))
  }

  const heading = modeMeta[mode]
  const bankMap = new Map(data.bankAccounts.map(account => [account.id, account]))

  function renderInstallmentSummary(title: FinanceTitle) {
    const summary = titleInstallmentSummary(title, today)
    const next = summary.nextInstallment
    const isExpanded = Boolean(expandedIds[title.id])
    const totalCount = title.installments.length
    const openCount = summary.openInstallments.length
    const nextState = next ? installmentState(next, title.status, today) : undefined

    return (
      <div className="fin-installment-cell">
        <div className="fin-installment-top">
          {next ? (
            <span>
              <strong>{next.number}ª</strong> · {dateLabel(next.dueDate)} · {brl(next.amount)}
            </span>
          ) : (
            <span className="muted">Sem parcelas</span>
          )}
          {summary.hasOverdue && next && (
            <Badge tone="danger">
              {summary.overdueInstallments.length > 1
                ? `${summary.overdueInstallments.length} vencidas`
                : `Vencida (${daysOverdue(next.dueDate, today)}d)`}
            </Badge>
          )}
          {!summary.hasOverdue && nextState === 'due_today' && (
            <Badge tone="amber">Vence hoje</Badge>
          )}
          {openCount === 0 && title.status === 'paid' && <Badge tone="green">Quitado</Badge>}
        </div>

        <button
          type="button"
          className="fin-expand-btn"
          aria-expanded={isExpanded}
          onClick={event => {
            event.stopPropagation()
            toggleExpand(title.id)
          }}
        >
          <ExpandChevron expanded={isExpanded} />
          {totalCount === 1
            ? 'Ver parcela'
            : `${totalCount} parcelas (${openCount} em aberto)`}
        </button>
      </div>
    )
  }

  function renderExpandedInstallments(title: FinanceTitle) {
    const summary = titleInstallmentSummary(title, today)
    return (
      <ul className="fin-installment-list" aria-label={`Parcelas de ${title.counterparty}`}>
        {summary.sorted.map(item => {
          const state = installmentState(item, title.status, today)
          const bank = item.bankAccountId ? bankMap.get(item.bankAccountId) : undefined
          return (
            <li key={item.id} className="fin-installment-item">
              <div className="fin-installment-item-info">
                <strong>{item.number}ª</strong>
                <span>{dateLabel(item.dueDate)}</span>
                {state === 'paid' && <Badge tone="green">Paga em {dateLabel(item.paidOn!)}</Badge>}
                {state === 'overdue' && <Badge tone="danger">Vencida há {daysOverdue(item.dueDate, today)}d</Badge>}
                {state === 'due_today' && <Badge tone="amber">Vence hoje</Badge>}
                {state === 'upcoming' && <Badge tone="neutral">A vencer</Badge>}
                {state === 'cancelled' && <Badge tone="neutral">Cancelada</Badge>}
                {bank && <small className="muted">{bank.name}</small>}
              </div>
              <div className="fin-installment-item-actions">
                <strong>{brl(item.amount)}</strong>
                {!item.paidOn && summary.canSettleNow && (
                  <Button
                    variant="outline"
                    className="fin-btn-xs"
                    onClick={event => {
                      event.stopPropagation()
                      onSettleInstallment(title, item)
                    }}
                  >
                    Baixar
                  </Button>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    )
  }

  function renderContextualAction(title: FinanceTitle) {
    const summary = titleInstallmentSummary(title, today)
    if (title.status !== 'cancelled' && title.canApprove) {
      return (
        <>
          <Button
            variant="outline"
            className="fin-btn-xs fin-btn-approve"
            disabled={deciding}
            onClick={() => onApproveTitle(title)}
          >
            <Check size={14} aria-hidden="true" /> Aprovar
          </Button>
          <Button
            variant="ghost"
            className="fin-btn-xs"
            disabled={deciding}
            onClick={() => onRejectTitle(title)}
          >
            <X size={14} aria-hidden="true" /> Reprovar
          </Button>
        </>
      )
    }

    if (summary.canSettleNow && summary.nextInstallment) {
      return (
        <Button
          variant="outline"
          className="fin-btn-xs"
          onClick={() => onSettleInstallment(title, summary.nextInstallment!)}
        >
          Baixar parcela
        </Button>
      )
    }

    return (
      <Button variant="ghost" className="fin-btn-xs" onClick={() => onSelectTitle(title)}>
        <Eye size={14} aria-hidden="true" /> Detalhes
      </Button>
    )
  }

  return (
    <div className="page-stack">
      <PageHeading
        title={heading.title}
        description={heading.description}
        action={
          data.canCreate && (
            <Button onClick={() => onCreateTitle(defaultKindForMode(mode))}>
              <Plus size={16} /> Novo título
            </Button>
          )
        }
      />

      {/* Faixa de 4 KPIs Compactos em Grid Responsivo */}
      {mode === 'all' && (
        <section className="metrics fin-kpi-grid" aria-label="Indicadores de lançamentos">
          <button
            type="button"
            className="panel metric fin-kpi-card fin-kpi-receivable"
            aria-pressed={quick === 'receivable'}
            onClick={() => setQuick(current => (current === 'receivable' ? 'all' : 'receivable'))}
          >
            <div className="metric-top">
              <span className="tile-icon tile-mint"><ArrowDownLeft size={18} aria-hidden="true" /></span>
            </div>
            <span className="metric-label">A receber em aberto</span>
            <strong className="fin-val-in">{brl(metrics.openReceivableAmount)}</strong>
            <div className="metric-note">
              <span>{metrics.openReceivableCount} título(s) · {metrics.openReceivableInstallments} parcela(s)</span>
            </div>
          </button>

          <button
            type="button"
            className="panel metric fin-kpi-card fin-kpi-payable"
            aria-pressed={quick === 'payable'}
            onClick={() => setQuick(current => (current === 'payable' ? 'all' : 'payable'))}
          >
            <div className="metric-top">
              <span className="tile-icon tile-amber"><ArrowUpRight size={18} aria-hidden="true" /></span>
            </div>
            <span className="metric-label">A pagar em aberto</span>
            <strong className="fin-val-out">{brl(metrics.openPayableAmount)}</strong>
            <div className="metric-note">
              <span>{metrics.openPayableCount} título(s) · {metrics.openPayableInstallments} parcela(s)</span>
            </div>
          </button>

          <button
            type="button"
            className={`panel metric fin-kpi-card ${metrics.netProjected >= 0 ? 'fin-kpi-net-positive' : 'fin-kpi-net-negative'}`}
            aria-pressed={quick === 'all'}
            onClick={() => setQuick('all')}
          >
            <div className="metric-top">
              <span className={`tile-icon ${metrics.netProjected >= 0 ? 'tile-blue' : 'tile-danger'}`}>
                <Scale size={18} aria-hidden="true" />
              </span>
            </div>
            <span className="metric-label">Saldo líquido previsto</span>
            <strong className={metrics.netProjected >= 0 ? undefined : 'fin-val-danger'}>{brl(metrics.netProjected)}</strong>
            <div className="metric-note"><span>Receber menos pagar em aberto</span></div>
          </button>

          <button
            type="button"
            className={`panel metric fin-kpi-card ${metrics.actionAlertCount > 0 ? 'fin-kpi-alert' : ''}`}
            aria-pressed={quick === 'overdue' || quick === 'pending'}
            onClick={() =>
              setQuick(current => {
                const preferred = metrics.overdueTitlesCount > 0 ? 'overdue' : 'pending'
                return current === preferred ? 'all' : preferred
              })
            }
          >
            <div className="metric-top">
              <span className={`tile-icon ${metrics.overdueTitlesCount > 0 ? 'tile-danger' : 'tile-amber'}`}>
                <AlertTriangle size={18} aria-hidden="true" />
              </span>
            </div>
            <span className="metric-label">Aguardando aprovação / Vencidos</span>
            <strong className={metrics.overdueTitlesCount > 0 ? 'fin-val-danger' : undefined}>
              {metrics.pendingApprovalCount} / {metrics.overdueInstallmentsCount}
            </strong>
            <div className="metric-note">
              <span>
                {metrics.overdueInstallmentsCount > 0
                  ? `${brl(metrics.overdueAmount)} vencido(s) · ${metrics.dueTodayCount} vence(m) hoje`
                  : `${metrics.pendingApprovalCount} pendente(s) · ${metrics.dueTodayCount} vence(m) hoje`}
              </span>
            </div>
          </button>
        </section>
      )}

      {mode === 'payable' && (
        <section className="metrics fin-kpi-grid" aria-label="Indicadores de contas a pagar">
          <button
            type="button"
            className="panel metric fin-kpi-card fin-kpi-payable"
            aria-pressed={quick === 'all'}
            onClick={() => setQuick('all')}
          >
            <span className="metric-label">A pagar em aberto</span>
            <strong className="fin-val-out">{brl(metrics.openPayableAmount)}</strong>
            <div className="metric-note"><span>{metrics.openPayableCount} obrigação(ões) ativa(s)</span></div>
          </button>
          <button
            type="button"
            className="panel metric fin-kpi-card"
            aria-pressed={quick === 'pending'}
            onClick={() => setQuick(current => (current === 'pending' ? 'all' : 'pending'))}
          >
            <span className="metric-label">Aguardando aprovação</span>
            <strong>{metrics.pendingApprovalCount}</strong>
            <div className="metric-note"><span>{brl(metrics.pendingApprovalAmount)} em alçada</span></div>
          </button>
          <button
            type="button"
            className={`panel metric fin-kpi-card ${metrics.overduePayableCount > 0 ? 'fin-kpi-alert' : ''}`}
            aria-pressed={quick === 'overdue'}
            onClick={() => setQuick(current => (current === 'overdue' ? 'all' : 'overdue'))}
          >
            <span className="metric-label">Parcelas vencidas</span>
            <strong className={metrics.overduePayableCount > 0 ? 'fin-val-danger' : undefined}>{metrics.overduePayableCount}</strong>
            <div className="metric-note"><span>{brl(metrics.overduePayableAmount)} em atraso</span></div>
          </button>
          <div className="panel metric fin-kpi-card fin-kpi-net-positive">
            <span className="metric-label">Pago no mês</span>
            <strong className="fin-val-in">{brl(metrics.settledThisMonthPayable)}</strong>
            <div className="metric-note"><span>A vencer em 30d: {brl(metrics.upcoming30Payable)}</span></div>
          </div>
        </section>
      )}

      {mode === 'receivable' && (
        <section className="metrics fin-kpi-grid" aria-label="Indicadores de contas a receber">
          <button
            type="button"
            className="panel metric fin-kpi-card fin-kpi-receivable"
            aria-pressed={quick === 'all'}
            onClick={() => setQuick('all')}
          >
            <span className="metric-label">A receber em aberto</span>
            <strong className="fin-val-in">{brl(metrics.openReceivableAmount)}</strong>
            <div className="metric-note"><span>{metrics.openReceivableCount} título(s) em aberto</span></div>
          </button>
          <div className="panel metric fin-kpi-card fin-kpi-net-positive">
            <span className="metric-label">A vencer em 30 dias</span>
            <strong>{brl(metrics.upcoming30Receivable)}</strong>
            <div className="metric-note"><span>Previsão de entradas próximas</span></div>
          </div>
          <button
            type="button"
            className={`panel metric fin-kpi-card ${metrics.overdueReceivableCount > 0 ? 'fin-kpi-alert' : ''}`}
            aria-pressed={quick === 'overdue'}
            onClick={() => setQuick(current => (current === 'overdue' ? 'all' : 'overdue'))}
          >
            <span className="metric-label">Cobranças vencidas</span>
            <strong className={metrics.overdueReceivableCount > 0 ? 'fin-val-danger' : undefined}>{metrics.overdueReceivableCount}</strong>
            <div className="metric-note"><span>{brl(metrics.overdueReceivableAmount)} vencido(s)</span></div>
          </button>
          <div className="panel metric fin-kpi-card fin-kpi-receivable">
            <span className="metric-label">Recebido no mês</span>
            <strong className="fin-val-in">{brl(metrics.settledThisMonthReceivable)}</strong>
            <div className="metric-note"><span>Baixas confirmadas na competência</span></div>
          </div>
        </section>
      )}

      <section className="panel fin-directory-panel" aria-label="Títulos">
        <div className="fin-toolbar">
          <div className="fin-toolbar-main">
            <label className="filter-search fin-search-input">
              <Search size={17} aria-hidden="true" />
              <input
                type="search"
                aria-label="Buscar título, fornecedor, documento ou centro de custo"
                placeholder="Buscar por título, fornecedor, cliente, documento ou centro de custo…"
                value={search}
                onChange={event => setSearch(event.target.value)}
              />
            </label>

            <div className="fin-toolbar-controls">
              <Button
                variant="outline"
                className="fin-mobile-filters-toggle"
                aria-expanded={filtersOpen}
                onClick={() => setFiltersOpen(current => !current)}
              >
                <SlidersHorizontal size={15} aria-hidden="true" />
                Filtros{activeFiltersCount > 0 ? ` (${activeFiltersCount})` : ''}
              </Button>
              {hasAnyFilter && (
                <Button variant="ghost" className="fin-btn-xs" onClick={clearFilters}>
                  Limpar filtros
                </Button>
              )}
            </div>
          </div>

          <div className={`fin-toolbar-filters${filtersOpen ? ' fin-toolbar-filters-open' : ''}`}>
            <div className="tabs fin-quick-tabs" role="group" aria-label="Filtros rápidos de lançamentos">
              {quickTabs.map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={quick === tab.id}
                  onClick={() => setQuick(tab.id)}
                >
                  {tab.label} <span className="fin-tab-count">{tab.count}</span>
                </button>
              ))}
            </div>

            <div className="fin-toolbar-selects">
              <select
                className="compact-select fin-select"
                aria-label="Filtrar por centro de custo"
                value={unitId}
                onChange={event => setUnitId(event.target.value)}
              >
                <option value="">Todos os centros de custo</option>
                {units.map(unit => (
                  <option key={unit.id} value={unit.id}>{unit.name}</option>
                ))}
              </select>

              <select
                className="compact-select fin-select"
                aria-label="Filtrar por categoria"
                value={categoryId}
                onChange={event => setCategoryId(event.target.value)}
              >
                <option value="">Todas as categorias</option>
                {categories.map(category => (
                  <option key={category.id} value={category.id}>{category.code} · {category.name}</option>
                ))}
              </select>

              <select
                className="compact-select fin-select"
                aria-label="Filtrar por período de vencimento"
                value={period}
                onChange={event => setPeriod(event.target.value as FinancePeriodPreset)}
              >
                <option value="all">Todos os períodos</option>
                <option value="this_month">Este mês</option>
                <option value="next_30">Próximos 30 dias</option>
                <option value="overdue">Somente vencidos</option>
                <option value="custom">Período personalizado</option>
              </select>
            </div>
          </div>

          {period === 'custom' && (
            <div className="fin-custom-dates">
              <label className="fin-inline-label">
                <span>Vencimento de</span>
                <input
                  type="date"
                  className="compact-select"
                  value={customFrom}
                  onChange={event => setCustomFrom(event.target.value)}
                />
              </label>
              <label className="fin-inline-label">
                <span>até</span>
                <input
                  type="date"
                  className="compact-select"
                  value={customTo}
                  onChange={event => setCustomTo(event.target.value)}
                />
              </label>
            </div>
          )}
        </div>

        {filtered.length === 0 ? (
          <Empty
            title="Nenhum título encontrado"
            description="Ajuste a busca ou os filtros selecionados para visualizar os lançamentos."
            action={
              hasAnyFilter && (
                <Button variant="outline" onClick={clearFilters}>Limpar filtros</Button>
              )
            }
          />
        ) : (
          <>
            {/* Tabela Desktop (>= 1024px) fluida sem rolagem horizontal */}
            <div className="fin-table-desktop">
              <table className="fin-table">
                <thead>
                  <tr>
                    <th scope="col">Título e fluxo</th>
                    <th scope="col">Valor</th>
                    <th scope="col">Aprovação</th>
                    <th scope="col">Parcelas e vencimentos</th>
                    <th scope="col" className="fin-col-actions">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(title => {
                    const summary = titleInstallmentSummary(title, today)
                    const isReceivable = title.kind === 'receivable'
                    const isExpanded = Boolean(expandedIds[title.id])

                    return (
                      <Fragment key={title.id}>
                        <tr
                          className={`fin-table-row ${isReceivable ? 'fin-table-row-in' : 'fin-table-row-out'}${summary.hasOverdue ? ' fin-table-row-overdue' : ''}`}
                        >
                          <td>
                            <div className="fin-title-cell">
                              <span
                                className={`fin-dir-icon ${isReceivable ? 'fin-dir-in' : 'fin-dir-out'}`}
                                aria-hidden="true"
                              >
                                {isReceivable ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}
                              </span>
                              <div className="fin-title-meta">
                                <div className="fin-title-head">
                                  <button type="button" className="fin-title-link" onClick={() => onSelectTitle(title)}>
                                    {title.counterparty}
                                  </button>
                                  <span className={`fin-dir-pill ${isReceivable ? 'fin-dir-in' : 'fin-dir-out'}`}>
                                    {isReceivable ? 'Entrada · Receber' : 'Saída · Pagar'}
                                  </span>
                                </div>
                                <small>
                                  {title.categoryName} · {title.unitName}
                                  {title.documentRef ? ` · Doc ${title.documentRef}` : ''}
                                </small>
                              </div>
                            </div>
                          </td>

                          <td className="fin-amount-cell">
                            <strong className={isReceivable ? 'fin-val-in' : undefined}>{brl(title.total)}</strong>
                            <small>
                              {title.status === 'partial'
                                ? `Restam ${brl(summary.openAmount)}`
                                : titleStatuses[title.status]}
                            </small>
                          </td>

                          <td>
                            <div className="fin-badge-stack">
                              <Badge tone={approvalBadgeTone(title.approval)}>
                                {approvalStatuses[title.approval]}
                              </Badge>
                              {title.requiredApprovals > 1 && title.approval === 'pending' && (
                                <small>{title.approvals.length}/{title.requiredApprovals} aprovações</small>
                              )}
                              {title.approvals.length > 0 && (
                                <small>{title.approvals.map(item => item.approverName).join(', ')}</small>
                              )}
                            </div>
                          </td>

                          <td>{renderInstallmentSummary(title)}</td>

                          <td className="fin-col-actions">
                            <div className="fin-row-controls">
                              {renderContextualAction(title)}
                              <TitleActionMenu
                                title={title}
                                expanded={isExpanded}
                                onToggleExpand={() => toggleExpand(title.id)}
                                onDetails={() => onSelectTitle(title)}
                                onEdit={() => onEditTitle(title)}
                                onCancel={() => onCancelTitle(title)}
                              />
                            </div>
                          </td>
                        </tr>

                        {isExpanded && (
                          <tr className="fin-expanded-row">
                            <td colSpan={5}>{renderExpandedInstallments(title)}</td>
                          </tr>
                        )}
                      </Fragment>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {/* Cards Empilhados 100% para Tablet/Mobile (< 1024px) */}
            <div className="fin-cards-mobile" role="list" aria-label="Lista de títulos">
              {filtered.map(title => {
                const summary = titleInstallmentSummary(title, today)
                const isReceivable = title.kind === 'receivable'
                const isExpanded = Boolean(expandedIds[title.id])

                return (
                  <article
                    key={title.id}
                    role="listitem"
                    className={`fin-compact-card ${isReceivable ? 'fin-compact-card-in' : 'fin-compact-card-out'}`}
                  >
                    <div className="fin-compact-card-head">
                      <div className="fin-title-cell">
                        <span className={`fin-dir-icon ${isReceivable ? 'fin-dir-in' : 'fin-dir-out'}`} aria-hidden="true">
                          {isReceivable ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}
                        </span>
                        <div className="fin-title-meta">
                          <button type="button" className="fin-title-link" onClick={() => onSelectTitle(title)}>
                            {title.counterparty}
                          </button>
                          <small>{titleKinds[title.kind]} · {title.categoryName} · {title.unitName}</small>
                        </div>
                      </div>

                      <div className="fin-compact-card-right">
                        <TitleActionMenu
                          title={title}
                          expanded={isExpanded}
                          onToggleExpand={() => toggleExpand(title.id)}
                          onDetails={() => onSelectTitle(title)}
                          onEdit={() => onEditTitle(title)}
                          onCancel={() => onCancelTitle(title)}
                        />
                      </div>
                    </div>

                    <div className="fin-compact-card-value-row">
                      <div className="fin-compact-card-amount">
                        <strong className={isReceivable ? 'fin-val-in' : undefined}>{brl(title.total)}</strong>
                        <small>
                          {title.status === 'partial'
                            ? `Em aberto: ${brl(summary.openAmount)}`
                            : titleStatuses[title.status]}
                        </small>
                      </div>
                      <div className="fin-badge-stack">
                        <Badge tone={approvalBadgeTone(title.approval)}>
                          {approvalStatuses[title.approval]}
                        </Badge>
                      </div>
                    </div>

                    <div className="fin-compact-card-installments">
                      {renderInstallmentSummary(title)}
                      {isExpanded && renderExpandedInstallments(title)}
                    </div>

                    <div className="fin-compact-card-foot">
                      <small className="muted">
                        {title.documentRef ? `Doc ${title.documentRef}` : `Emissão ${dateLabel(title.issueDate)}`}
                      </small>
                      <div className="row-actions">{renderContextualAction(title)}</div>
                    </div>
                  </article>
                )
              })}
            </div>
          </>
        )}

        <div className="table-pagination">
          <span>Exibindo {filtered.length} de {data.titles.length} título(s)</span>
        </div>
      </section>
    </div>
  )
}
