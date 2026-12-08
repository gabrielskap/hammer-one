import { ArrowDownLeft, ArrowUpRight, CheckCircle2, FileUp, Landmark, Plus, Search } from 'lucide-react'
import { useState } from 'react'
import { useWorkspaceMutation } from '../../api/client'
import { reconcileResultSchema, type FinanceOverview } from '../../domain/finance-titles'
import { Badge, Button, Empty, ErrorText, PageHeading, normalize } from '../../ui/components'
import { dateLabel } from '../records/Records'
import { brl, computeFinanceMetrics, type FinanceInstallment, type FinanceTitle } from './financeModel'

export function FinanceReconciliationView({
  data,
  today,
  onSettleFromStatement,
  onOpenBankAccountModal,
  onSelectTitle,
}: {
  data: FinanceOverview
  today: string
  onSettleFromStatement: (installment: FinanceInstallment, statement: { id: string; date: string }) => void
  onOpenBankAccountModal: () => void
  onSelectTitle: (title: FinanceTitle) => void
}) {
  const [search, setSearch] = useState('')
  const [bankFilter, setBankFilter] = useState('')
  const metrics = computeFinanceMetrics(data, today)

  const readOfx = useWorkspaceMutation(async (file: File) => {
    const response = await fetch('/api/finance/reconcile', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: await file.text() }),
    })
    if (!response.ok) {
      throw new Error((await response.json().catch(() => undefined))?.message ?? 'Não foi possível ler o extrato.')
    }
    const result = reconcileResultSchema.safeParse(await response.json())
    if (!result.success) throw new Error('Resposta inesperada da conciliação.')
    return result.data
  })

  const installmentById = new Map(
    data.titles.flatMap(title => title.installments.map(item => [item.id, { item, title }] as const)),
  )

  const filteredSettled = metrics.settledInstallments.filter(entry => {
    if (bankFilter && entry.installment.bankAccountId !== bankFilter) return false
    const query = normalize(search)
    if (!query) return true
    return normalize(`${entry.title.counterparty} ${entry.title.unitName} ${entry.bankLabel} ${entry.title.documentRef}`).includes(query)
  })

  return (
    <div className="page-stack">
      <PageHeading
        title="Conciliação bancária"
        description="Conferência de extratos OFX com sugestões automáticas por valor e vencimento (±3 dias) e histórico de baixas."
        action={
          data.canManageAccounts && (
            <Button variant="outline" onClick={onOpenBankAccountModal}>
              <Plus size={16} /> Nova conta bancária
            </Button>
          )
        }
      />

      <section className="metrics fin-kpi-grid" aria-label="Indicadores de conciliação">
        <div className="panel metric fin-kpi-card fin-kpi-payable">
          <span className="metric-label">Parcelas liberadas p/ baixa</span>
          <strong>{metrics.readyToSettleCount}</strong>
          <div className="metric-note"><span>{brl(metrics.readyToSettleAmount)} em aberto</span></div>
        </div>
        <div className="panel metric fin-kpi-card fin-kpi-receivable">
          <span className="metric-label">Parcelas baixadas</span>
          <strong className="fin-val-in">{metrics.settledInstallmentsCount}</strong>
          <div className="metric-note"><span>Total acumulado: {brl(metrics.settledTotalAmount)}</span></div>
        </div>
        <div className="panel metric fin-kpi-card fin-kpi-net-positive">
          <span className="metric-label">Baixas no mês atual</span>
          <strong>{brl(metrics.settledThisMonthReceivable + metrics.settledThisMonthPayable)}</strong>
          <div className="metric-note">
            <span>+{brl(metrics.settledThisMonthReceivable)} / -{brl(metrics.settledThisMonthPayable)}</span>
          </div>
        </div>
        <div className="panel metric fin-kpi-card">
          <span className="metric-label">Contas bancárias ativas</span>
          <strong>{data.bankAccounts.filter(item => item.active).length}</strong>
          <div className="metric-note"><span>Disponíveis para liquidação</span></div>
        </div>
      </section>

      {data.canManageAccounts ? (
        <section className="panel" aria-label="Importação de extrato OFX">
          <div className="panel-heading">
            <div>
              <h2>Conciliação por extrato OFX</h2>
              <p>Sugere a parcela em aberto pelo valor exato e data de vencimento a até 3 dias. A baixa exige confirmação.</p>
            </div>
            <label className="button button-primary">
              <FileUp size={16} aria-hidden="true" /> Abrir extrato (.ofx)
              <input
                type="file"
                hidden
                accept=".ofx,application/x-ofx,text/plain"
                onChange={event => {
                  const file = event.target.files?.[0]
                  if (file) readOfx.mutate(file)
                  event.target.value = ''
                }}
              />
            </label>
          </div>

          <div className="panel-bottom">
            <ErrorText error={readOfx.error} />
          </div>

          {readOfx.data ? (
            <>
              <div className="fin-table-desktop">
                <table className="fin-table">
                  <thead>
                    <tr>
                      <th scope="col">Data</th>
                      <th scope="col">Movimento / Histórico</th>
                      <th scope="col">Valor</th>
                      <th scope="col">Parcela sugerida</th>
                      <th scope="col" className="fin-col-actions">Ação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {readOfx.data.lines.map(line => {
                      const matched = line.installmentId ? installmentById.get(line.installmentId) : undefined
                      const isCredit = line.cents >= 0
                      return (
                        <tr key={line.id} className="fin-table-row">
                          <td>{dateLabel(line.date)}</td>
                          <td>
                            <div className="fin-title-head">
                              <span className={`fin-dir-pill ${isCredit ? 'fin-dir-in' : 'fin-dir-out'}`}>
                                {isCredit ? <ArrowDownLeft size={12} /> : <ArrowUpRight size={12} />}
                                {isCredit ? 'Crédito' : 'Débito'}
                              </span>
                              <span>{line.memo}</span>
                            </div>
                          </td>
                          <td className="fin-amount-cell">
                            <strong className={isCredit ? 'fin-val-in' : 'fin-val-out'}>{brl(Math.abs(line.cents) / 100)}</strong>
                          </td>
                          <td>
                            {matched ? (
                              <div>
                                <strong>{matched.title.counterparty}</strong>
                                <small>{matched.item.number}ª parcela · vence {dateLabel(matched.item.dueDate)}</small>
                              </div>
                            ) : (
                              <span className="muted">Sem parcela correspondente</span>
                            )}
                          </td>
                          <td className="fin-col-actions">
                            {matched ? (
                              matched.item.paidOn ? (
                                <Badge tone="green"><CheckCircle2 size={12} /> Já baixada</Badge>
                              ) : (
                                <Button
                                  variant="outline"
                                  className="fin-btn-xs"
                                  onClick={() => onSettleFromStatement(matched.item, { id: line.id, date: line.date })}
                                >
                                  Confirmar baixa
                                </Button>
                              )
                            ) : (
                              <Badge tone="neutral">Pendente vínculo</Badge>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              <div className="fin-cards-mobile" role="list">
                {readOfx.data.lines.map(line => {
                  const matched = line.installmentId ? installmentById.get(line.installmentId) : undefined
                  const isCredit = line.cents >= 0
                  return (
                    <article key={line.id} role="listitem" className={`fin-compact-card ${isCredit ? 'fin-compact-card-in' : 'fin-compact-card-out'}`}>
                      <div className="fin-compact-card-head">
                        <div className="fin-title-meta">
                          <strong>{line.memo}</strong>
                          <small>{dateLabel(line.date)}</small>
                        </div>
                        <strong className={isCredit ? 'fin-val-in' : 'fin-val-out'}>{brl(Math.abs(line.cents) / 100)}</strong>
                      </div>
                      <div className="fin-compact-card-foot">
                        <span className="muted">
                          {matched ? `${matched.title.counterparty} (${matched.item.number}ª)` : 'Sem correspondência'}
                        </span>
                        {matched && !matched.item.paidOn && (
                          <Button
                            variant="outline"
                            className="fin-btn-xs"
                            onClick={() => onSettleFromStatement(matched.item, { id: line.id, date: line.date })}
                          >
                            Confirmar baixa
                          </Button>
                        )}
                      </div>
                    </article>
                  )
                })}
              </div>
            </>
          ) : (
            <Empty
              title="Nenhum extrato carregado"
              description="Selecione um arquivo .ofx do banco para cruzar débitos e créditos com as parcelas aprovadas."
            />
          )}
        </section>
      ) : (
        <section className="panel form-body">
          <p className="muted">Sua conta não possui permissão de execução financeira para importar extratos OFX ou cadastrar contas.</p>
        </section>
      )}

      <section className="panel" aria-label="Histórico de baixas realizadas">
        <div className="panel-heading">
          <div>
            <h2>Conferência de baixas realizadas</h2>
            <p>Parcelas liquidadas no sistema vinculadas às contas bancárias</p>
          </div>
        </div>
        <div className="fin-toolbar">
          <div className="fin-toolbar-main">
            <label className="filter-search fin-search-input">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                aria-label="Buscar baixa realizada"
                placeholder="Buscar por contraparte, documento, unidade ou banco…"
                value={search}
                onChange={event => setSearch(event.target.value)}
              />
            </label>
            <select
              className="compact-select fin-select"
              aria-label="Filtrar baixas por conta bancária"
              value={bankFilter}
              onChange={event => setBankFilter(event.target.value)}
            >
              <option value="">Todas as contas bancárias</option>
              {data.bankAccounts.map(account => (
                <option key={account.id} value={account.id}>{account.name} · {account.bank}</option>
              ))}
            </select>
          </div>
        </div>

        {filteredSettled.length === 0 ? (
          <Empty title="Nenhuma baixa encontrada" description="As parcelas liquidadas aparecem aqui para conferência." />
        ) : (
          <>
            <div className="fin-table-desktop">
              <table className="fin-table">
                <thead>
                  <tr>
                    <th scope="col">Título</th>
                    <th scope="col">Parcela / Vencimento</th>
                    <th scope="col">Data da baixa</th>
                    <th scope="col">Conta bancária</th>
                    <th scope="col" className="fin-col-actions">Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSettled.map(({ installment, title, bankLabel }) => {
                    const isReceivable = title.kind === 'receivable'
                    return (
                      <tr key={installment.id} className="fin-table-row">
                        <td>
                          <div className="fin-title-head">
                            <span className={`fin-dir-pill ${isReceivable ? 'fin-dir-in' : 'fin-dir-out'}`}>
                              {isReceivable ? 'Entrada' : 'Saída'}
                            </span>
                            <button type="button" className="fin-title-link" onClick={() => onSelectTitle(title)}>
                              {title.counterparty}
                            </button>
                          </div>
                          <small>{title.categoryName} · {title.unitName}</small>
                        </td>
                        <td>{installment.number}ª · vence {dateLabel(installment.dueDate)}</td>
                        <td>{dateLabel(installment.paidOn!)}</td>
                        <td>{bankLabel}</td>
                        <td className="fin-col-actions fin-amount-cell">
                          <strong className={isReceivable ? 'fin-val-in' : undefined}>{brl(installment.amount)}</strong>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            <div className="fin-cards-mobile" role="list">
              {filteredSettled.map(({ installment, title, bankLabel }) => (
                <article key={installment.id} role="listitem" className="fin-compact-card">
                  <div className="fin-compact-card-head">
                    <div className="fin-title-meta">
                      <button type="button" className="fin-title-link" onClick={() => onSelectTitle(title)}>
                        {title.counterparty}
                      </button>
                      <small>{installment.number}ª parcela · baixa em {dateLabel(installment.paidOn!)}</small>
                    </div>
                    <strong>{brl(installment.amount)}</strong>
                  </div>
                  <div className="fin-compact-card-foot">
                    <small className="muted">{bankLabel}</small>
                    <Badge tone="green">Liquidada</Badge>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </section>

      <section className="panel" aria-label="Contas bancárias">
        <div className="panel-heading">
          <div>
            <h2>Contas bancárias cadastradas</h2>
            <p>Contas disponíveis para recebimentos e pagamentos</p>
          </div>
          {data.canManageAccounts && (
            <Button variant="outline" className="fin-btn-xs" onClick={onOpenBankAccountModal}>
              <Plus size={14} /> Cadastrar conta
            </Button>
          )}
        </div>
        {data.bankAccounts.length > 0 ? (
          <div className="fin-bank-grid">
            {data.bankAccounts.map(account => {
              const settledForAccount = metrics.settledInstallments.filter(entry => entry.installment.bankAccountId === account.id)
              return (
                <div key={account.id} className="fin-bank-card">
                  <div className="fin-queue-title-row">
                    <Landmark size={16} aria-hidden="true" />
                    <strong>{account.name}</strong>
                    <Badge tone={account.active ? 'green' : 'neutral'}>{account.active ? 'Ativa' : 'Inativa'}</Badge>
                  </div>
                  <small>{account.bank}</small>
                  <small>{settledForAccount.length} baixa(s) vinculada(s)</small>
                </div>
              )
            })}
          </div>
        ) : (
          <Empty title="Nenhuma conta cadastrada" description="Cadastre uma conta bancária para liberar a baixa de parcelas." />
        )}
      </section>
    </div>
  )
}


