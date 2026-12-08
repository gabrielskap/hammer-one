import {
  AlertTriangle, ArrowDownLeft, ArrowUpRight, Plus, Scale, Wallet,
} from 'lucide-react'
import { Fragment, useState } from 'react'
import { Link } from 'react-router-dom'
import { approvalStatuses, titleKinds, type FinanceOverview } from '../../domain/finance-titles'
import { Badge, Button, Empty, LinkButton, PageHeading } from '../../ui/components'
import { dateLabel } from '../records/Records'
import {
  brl, buildCashflowSeries, computeFinanceMetrics, daysOverdue, installmentState,
  prioritizeAttentionTitles, titleInstallmentSummary,
  type CashflowMode, type FinanceInstallment, type FinanceTitle,
} from './financeModel'

const compactMoney = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })

function CashflowEvolutionChart({ data, today }: { data: FinanceOverview; today: string }) {
  const [period, setPeriod] = useState<6 | 12>(6)
  const [mode, setMode] = useState<CashflowMode>('projected')
  const [selectedKey, setSelectedKey] = useState<string>()

  const rows = buildCashflowSeries(data, today, period, mode)
  const detail = rows.find(row => row.key === selectedKey) ?? rows.at(-1)
  const peak = Math.max(1000, ...rows.flatMap(row => [row.income, row.costs]))
  const nicePeak = Math.ceil(peak / 3000) * 3000
  const axis = [nicePeak, (nicePeak * 2) / 3, nicePeak / 3, 0]

  return (
    <section className="panel chart-panel" aria-label="Evolução mensal do fluxo de caixa">
      <div className="panel-heading">
        <div>
          <h2>Evolução mensal do fluxo de caixa</h2>
          <p>Comparativo entre entradas (receber) e saídas (pagar) por competência de vencimento ou baixa</p>
        </div>
        <div className="fin-chart-controls">
          <select
            className="compact-select"
            aria-label="Visão do fluxo de caixa"
            value={mode}
            onChange={event => {
              setMode(event.target.value as CashflowMode)
              setSelectedKey(undefined)
            }}
          >
            <option value="projected">Previsto (geral)</option>
            <option value="open">Somente em aberto</option>
            <option value="realized">Realizado (baixado)</option>
          </select>
          <select
            className="compact-select"
            aria-label="Período do fluxo"
            value={period}
            onChange={event => {
              setPeriod(Number(event.target.value) as 6 | 12)
              setSelectedKey(undefined)
            }}
          >
            <option value={6}>6 meses</option>
            <option value={12}>12 meses</option>
          </select>
        </div>
      </div>

      <div className="chart-legend">
        <span><i />Entradas (Receber)</span>
        <span><i className="fin-chart-costs-bar" />Saídas (Pagar)</span>
        {detail && (
          <span className={`fin-chart-legend-net ${detail.net >= 0 ? 'fin-val-in' : 'fin-val-danger'}`}>
            Saldo {detail.month}: {brl(detail.net)}
          </span>
        )}
      </div>

      <div className="plot" aria-label="Gráfico mensal de entradas e saídas">
        <div className="axis" aria-hidden="true">
          {axis.map(value => (
            <span key={value}>{value === 0 ? '0' : compactMoney.format(value)}</span>
          ))}
        </div>
        <div className="chart-body">
          <div className="gridlines" aria-hidden="true">
            {axis.map(value => <i key={value} />)}
          </div>
          {rows.map(row => (
            <button
              className="bar-group"
              type="button"
              key={row.key}
              aria-pressed={row.key === detail?.key}
              aria-label={`${row.month}: entradas ${brl(row.income)}, saídas ${brl(row.costs)}, saldo ${brl(row.net)}`}
              onClick={() => setSelectedKey(row.key)}
            >
              <span className="bars" aria-hidden="true">
                <i style={{ height: `${(row.income / nicePeak) * 100}%` }} />
                <i className="fin-chart-costs-bar" style={{ height: `${(row.costs / nicePeak) * 100}%` }} />
              </span>
              <span className="month">{row.month}</span>
            </button>
          ))}
        </div>
      </div>

      {detail && (
        <div className="chart-detail" aria-live="polite">
          <strong>{detail.month}</strong>
          <span>Entradas {brl(detail.income)}</span>
          <span>Saídas {brl(detail.costs)}</span>
          <span className={detail.net >= 0 ? 'fin-val-in' : 'fin-val-danger'}>
            Saldo líquido {brl(detail.net)}
          </span>
        </div>
      )}
    </section>
  )
}

export function FinanceOverviewView({
  data,
  today,
  deciding,
  onCreateTitle,
  onSelectTitle,
  onApprove,
  onReject,
  onSettle,
}: {
  data: FinanceOverview
  today: string
  deciding: boolean
  onCreateTitle: () => void
  onSelectTitle: (title: FinanceTitle) => void
  onApprove: (title: FinanceTitle) => void
  onReject: (title: FinanceTitle) => void
  onSettle: (title: FinanceTitle, installment: FinanceInstallment) => void
}) {
  const metrics = computeFinanceMetrics(data, today)
  const attentionQueue = prioritizeAttentionTitles(data.titles, today).slice(0, 8)
  const topUnits = metrics.unitSummaries.slice(0, 5)

  return (
    <div className="page-stack">
      <PageHeading
        title="Visão geral · Fluxo de caixa"
        description="Resumo executivo de contas a receber, obrigações a pagar, saldo líquido previsto e fila de decisões."
        action={data.canCreate && <Button onClick={onCreateTitle}><Plus size={16} /> Novo título</Button>}
      />

      <section className="metrics fin-kpi-grid" aria-label="Indicadores financeiros">
        <Link to="/setores/financeiro?operacao=contas-a-receber" className="panel metric fin-kpi-card fin-kpi-receivable">
          <div className="metric-top">
            <span className="tile-icon tile-mint"><ArrowDownLeft size={19} aria-hidden="true" /></span>
            <ArrowUpRight size={16} className="metric-arrow" aria-hidden="true" />
          </div>
          <span className="metric-label">A receber em aberto</span>
          <strong className="fin-val-in">{brl(metrics.openReceivableAmount)}</strong>
          <div className="metric-note">
            <span>{metrics.openReceivableCount} título(s) · {metrics.openReceivableInstallments} parcela(s)</span>
          </div>
        </Link>

        <Link to="/setores/financeiro?operacao=contas-a-pagar" className="panel metric fin-kpi-card fin-kpi-payable">
          <div className="metric-top">
            <span className="tile-icon tile-amber"><ArrowUpRight size={19} aria-hidden="true" /></span>
            <ArrowUpRight size={16} className="metric-arrow" aria-hidden="true" />
          </div>
          <span className="metric-label">A pagar em aberto</span>
          <strong className="fin-val-out">{brl(metrics.openPayableAmount)}</strong>
          <div className="metric-note">
            <span>{metrics.openPayableCount} título(s) · {metrics.openPayableInstallments} parcela(s)</span>
          </div>
        </Link>

        <Link
          to="/setores/financeiro?operacao=todos-os-lancamentos"
          className={`panel metric fin-kpi-card ${metrics.netProjected >= 0 ? 'fin-kpi-net-positive' : 'fin-kpi-net-negative'}`}
        >
          <div className="metric-top">
            <span className={`tile-icon ${metrics.netProjected >= 0 ? 'tile-blue' : 'tile-danger'}`}>
              <Scale size={19} aria-hidden="true" />
            </span>
            <ArrowUpRight size={16} className="metric-arrow" aria-hidden="true" />
          </div>
          <span className="metric-label">Saldo líquido previsto</span>
          <strong className={metrics.netProjected >= 0 ? undefined : 'fin-val-danger'}>{brl(metrics.netProjected)}</strong>
          <div className="metric-note">
            <span>Realizado no mês: +{brl(metrics.settledThisMonthReceivable)} / -{brl(metrics.settledThisMonthPayable)}</span>
          </div>
        </Link>

        <Link
          to={`/setores/financeiro?operacao=todos-os-lancamentos&filtro=${metrics.overdueTitlesCount > 0 ? 'overdue' : 'pending'}`}
          className={`panel metric fin-kpi-card ${metrics.actionAlertCount > 0 ? 'fin-kpi-alert' : ''}`}
        >
          <div className="metric-top">
            <span className={`tile-icon ${metrics.overdueTitlesCount > 0 ? 'tile-danger' : 'tile-amber'}`}>
              <AlertTriangle size={19} aria-hidden="true" />
            </span>
            <ArrowUpRight size={16} className="metric-arrow" aria-hidden="true" />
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
        </Link>
      </section>

      <CashflowEvolutionChart data={data} today={today} />

      <div className="dashboard-grid">
        <section className="panel" aria-label="Fila de atenção financeira">
          <div className="panel-heading">
            <div>
              <h2>Fila de atenção e próximos títulos</h2>
              <p>Parcelas vencidas, vencimentos próximos e títulos aguardando aprovação</p>
            </div>
            <LinkButton to="/setores/financeiro?operacao=todos-os-lancamentos">Ver todos</LinkButton>
          </div>

          {attentionQueue.length > 0 ? (
            <ul className="fin-queue-list">
              {attentionQueue.map(title => {
                const summary = titleInstallmentSummary(title, today)
                const next = summary.nextInstallment
                const nextState = next ? installmentState(next, title.status, today) : undefined
                const isReceivable = title.kind === 'receivable'
                return (
                  <li key={title.id}>
                    <div className="fin-queue-info">
                      <div className="fin-queue-title-row">
                        <span className={`fin-dir-pill ${isReceivable ? 'fin-dir-in' : 'fin-dir-out'}`}>
                          {isReceivable ? <ArrowDownLeft size={12} aria-hidden="true" /> : <ArrowUpRight size={12} aria-hidden="true" />}
                          {isReceivable ? 'Entrada' : 'Saída'}
                        </span>
                        <button type="button" className="fin-title-link" onClick={() => onSelectTitle(title)}>
                          {title.counterparty}
                        </button>
                        {summary.hasOverdue && next && (
                          <Badge tone="danger">Vencida ({daysOverdue(next.dueDate, today)}d)</Badge>
                        )}
                        {!summary.hasOverdue && nextState === 'due_today' && (
                          <Badge tone="amber">Vence hoje</Badge>
                        )}
                      </div>
                      <small>
                        {titleKinds[title.kind]} · {title.categoryName} · {title.unitName}
                        {next ? ` · ${next.number}ª parcela ${dateLabel(next.dueDate)}` : ''}
                      </small>
                    </div>

                    <div className="fin-queue-right">
                      <div className="fin-badge-stack">
                        <strong>{brl(title.total)}</strong>
                        <Badge
                          tone={
                            title.approval === 'approved'
                              ? 'green'
                              : title.approval === 'notRequired'
                                ? 'blue'
                                : title.approval === 'rejected'
                                  ? 'danger'
                                  : 'amber'
                          }
                        >
                          {approvalStatuses[title.approval]}
                        </Badge>
                      </div>

                      {title.canApprove && (
                        <div className="row-actions">
                          <Button
                            variant="outline"
                            className="fin-btn-xs fin-btn-approve"
                            disabled={deciding}
                            onClick={() => onApprove(title)}
                          >
                            Aprovar
                          </Button>
                          <Button variant="ghost" className="fin-btn-xs" disabled={deciding} onClick={() => onReject(title)}>
                            Reprovar
                          </Button>
                        </div>
                      )}

                      {!title.canApprove && summary.canSettleNow && next && (
                        <Button variant="outline" className="fin-btn-xs" onClick={() => onSettle(title, next)}>
                          Baixar parcela
                        </Button>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          ) : (
            <Empty title="Sem pendências financeiras" description="Os novos títulos cadastrados aparecem aqui." />
          )}
        </section>

        <section className="panel" aria-label="Centros de custo em aberto">
          <div className="panel-heading">
            <div>
              <h2>Exposição por centro de custo</h2>
              <p>Entradas e saídas em aberto por unidade organizacional</p>
            </div>
            <LinkButton to="/setores/financeiro?operacao=centros-custo-categorias">Classificações</LinkButton>
          </div>

          {topUnits.length > 0 ? (
            <div className="fin-unit-bars">
              {topUnits.map(unit => {
                const total = unit.openReceivable + unit.openPayable
                const inPct = total > 0 ? (unit.openReceivable / total) * 100 : 0
                const outPct = total > 0 ? 100 - inPct : 0
                return (
                  <Fragment key={unit.unitId}>
                    <div className="fin-unit-row">
                      <div className="fin-unit-row-head">
                        <Link
                          to={`/setores/financeiro?operacao=todos-os-lancamentos&unidade=${encodeURIComponent(unit.unitId)}`}
                          className="fin-title-link"
                        >
                          {unit.unitName}
                        </Link>
                        <div className="fin-unit-amounts">
                          <span className="fin-val-in">+{brl(unit.openReceivable)}</span>
                          <span className="fin-val-out">-{brl(unit.openPayable)}</span>
                        </div>
                      </div>
                      <div className="fin-split-track" aria-hidden="true">
                        <span className="fin-split-in" style={{ width: `${inPct}%` }} />
                        <span className="fin-split-out" style={{ width: `${outPct}%` }} />
                      </div>
                      <small className="muted">
                        {unit.titleCount} título(s)
                        {unit.overdueCount > 0 ? ` · ${unit.overdueCount} parcela(s) vencida(s)` : ''}
                      </small>
                    </div>
                  </Fragment>
                )
              })}
            </div>
          ) : (
            <Empty
              title="Sem movimentação"
              description="Cadastre títulos para acompanhar o saldo por centro de custo."
              action={<Wallet size={18} aria-hidden="true" />}
            />
          )}
        </section>
      </div>
    </div>
  )
}
