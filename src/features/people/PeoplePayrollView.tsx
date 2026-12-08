import { Eye, EyeOff, Plus, ReceiptText } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { contractTypes, formatCnpjDisplay, maskedPayLabel } from '../../domain/people'
import { Badge, Button, Empty, LinkButton, Notice, PageHeading, initials } from '../../ui/components'
import { dateLabel } from '../records/Records'
import { PayValue } from './PeopleDialogs'
import {
  computePeopleMetrics, currency, financeApprovalLabel, financeStatusLabel, workspaceToday,
  type Employee, type Overview,
} from './peopleModel'

export function PeoplePayrollView({
  data,
  onSelectEmployee,
  onInvoice,
}: {
  data: Overview
  onSelectEmployee: (employee: Employee) => void
  onInvoice: (employee?: Employee, competence?: string) => void
}) {
  const today = workspaceToday(data)
  const metrics = computePeopleMetrics(data, today)
  const [competence, setCompetence] = useState(metrics.currentComp)
  const [revealed, setRevealed] = useState(false)

  const editablePj = metrics.pjActive.filter(employee => employee.canEdit)
  const invoicesForComp = data.pjInvoices.filter(invoice => invoice.competence === competence)
  const invoiceByEmployee = new Map(invoicesForComp.map(invoice => [invoice.employeeId, invoice]))
  const totalInvoicesComp = invoicesForComp.reduce((sum, invoice) => sum + Number(invoice.amount), 0)

  const formatMaybeMasked = (value: number) => (revealed ? currency.format(value) : maskedPayLabel)

  return (
    <div className="page-stack">
      <PageHeading
        title="Folha e notas fiscais (PJ)"
        description="Acompanhamento mensal de remunerações base CLT/PJ, envio de NF de prestadores e integração com contas a pagar."
        action={data.seesPay && (
          <div className="row-actions">
            <Button variant="outline" aria-pressed={revealed} onClick={() => setRevealed(current => !current)}>
              {revealed ? <><EyeOff size={15} /> Ocultar valores</> : <><Eye size={15} /> Revelar valores</>}
            </Button>
            {editablePj.length > 0 && (
              <Button onClick={() => onInvoice(undefined, competence)}>
                <Plus size={16} /> Lançar NF do mês
              </Button>
            )}
          </div>
        )}
      />

      {!data.seesPay ? (
        <section className="panel form-body">
          <Notice>
            Sua conta não tem acesso ao recurso <code>RH e DP · Remuneração</code>. Valores salariais e controle de notas fiscais PJ ficam ocultos.
          </Notice>
        </section>
      ) : (
        <>
          <section className="metrics hr-kpi-grid" aria-label="Resumo mensal de folha e PJ">
            <div className="panel metric">
              <span className="metric-label">Folha base CLT (ativos)</span>
              <strong>{formatMaybeMasked(metrics.cltMonthlyBase)}</strong>
              <div className="metric-note"><span>{metrics.cltActive.length} colaborador(es) CLT</span></div>
            </div>
            <div className="panel metric">
              <span className="metric-label">Base mensal PJ (ativos)</span>
              <strong>{formatMaybeMasked(metrics.pjMonthlyBase)}</strong>
              <div className="metric-note"><span>{metrics.pjActive.length} prestador(es) PJ</span></div>
            </div>
            <div className="panel metric">
              <span className="metric-label">NFs PJ em {competence}</span>
              <strong>{invoicesForComp.length} de {metrics.pjActive.length}</strong>
              <div className="metric-note">
                <span>
                  {metrics.pjActive.length - invoicesForComp.length > 0
                    ? `${Math.max(0, metrics.pjActive.length - invoicesForComp.length)} pendente(s) de envio`
                    : 'Competência completa'}
                </span>
              </div>
            </div>
            <div className="panel metric">
              <span className="metric-label">Total lançado em {competence}</span>
              <strong>{formatMaybeMasked(totalInvoicesComp)}</strong>
              <div className="metric-note"><span>Integrado ao Financeiro</span></div>
            </div>
          </section>

          <section className="panel hr-directory-panel" aria-label="Controle de notas fiscais PJ">
            <div className="panel-heading">
              <div>
                <h2>Notas fiscais PJ · Competência {competence}</h2>
                <p>Envio de nota fiscal mensal gera título a pagar no Financeiro na categoria Pessoal</p>
              </div>
              <div className="row-actions">
                <label className="hr-inline-label">
                  <span>Competência</span>
                  <input
                    type="month"
                    className="compact-select"
                    aria-label="Competência das notas fiscais"
                    value={competence}
                    onChange={event => { if (event.target.value) setCompetence(event.target.value) }}
                  />
                </label>
                <LinkButton to="/setores/financeiro">Abrir Financeiro</LinkButton>
              </div>
            </div>

            {metrics.pjActive.length === 0 ? (
              <Empty title="Nenhum prestador PJ ativo" description="Cadastre um colaborador com vínculo PJ para controlar as notas fiscais mensais." />
            ) : (
              <>
                <div className="hr-table-desktop">
                  <table className="hr-table">
                    <thead>
                      <tr>
                        <th scope="col">Prestador PJ</th>
                        <th scope="col">CNPJ</th>
                        <th scope="col">Valor base</th>
                        <th scope="col">NF na competência</th>
                        <th scope="col">Status no Financeiro</th>
                        <th scope="col" className="hr-col-actions">Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      {metrics.pjActive.map(employee => {
                        const invoice = invoiceByEmployee.get(employee.id)
                        return (
                          <tr key={employee.id} className="hr-table-row" onClick={() => onSelectEmployee(employee)}>
                            <td>
                              <div className="person-cell">
                                <span className="avatar">{initials(employee.name)}</span>
                                <div className="hr-person-meta">
                                  <button
                                    type="button"
                                    className="hr-name-link"
                                    onClick={event => {
                                      event.stopPropagation()
                                      onSelectEmployee(employee)
                                    }}
                                  >
                                    {employee.name}
                                  </button>
                                  <small>{employee.role} · {employee.unitName}</small>
                                </div>
                              </div>
                            </td>
                            <td>{formatCnpjDisplay(employee.pjCnpj) || '—'}</td>
                            <td>
                              <PayValue
                                employee={employee}
                                seesPay={data.seesPay}
                                revealed={revealed}
                                onToggle={() => setRevealed(current => !current)}
                              />
                            </td>
                            <td>
                              {invoice ? (
                                <div>
                                  <Badge tone="green">NF {invoice.documentRef}</Badge>
                                  <small>{revealed ? currency.format(Number(invoice.amount)) : maskedPayLabel}</small>
                                </div>
                              ) : (
                                <Badge tone="amber">Pendente</Badge>
                              )}
                            </td>
                            <td>
                              {invoice ? (
                                <div className="hr-badge-stack">
                                  <Badge tone={invoice.approvalStatus === 'approved' || invoice.approvalStatus === 'notRequired' ? 'green' : 'amber'}>
                                    {financeApprovalLabel[invoice.approvalStatus] ?? invoice.approvalStatus}
                                  </Badge>
                                  <small>{financeStatusLabel[invoice.titleStatus] ?? invoice.titleStatus}</small>
                                </div>
                              ) : (
                                <span className="muted">Não enviada</span>
                              )}
                            </td>
                            <td className="hr-col-actions" onClick={event => event.stopPropagation()}>
                              {!invoice && employee.canEdit ? (
                                <Button variant="outline" className="hr-btn-xs" onClick={() => onInvoice(employee, competence)}>
                                  <ReceiptText size={14} /> Lançar NF
                                </Button>
                              ) : (
                                <Link className="text-link" to="/setores/financeiro?operacao=contas-a-pagar">Ver título</Link>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="hr-cards-mobile" role="list">
                  {metrics.pjActive.map(employee => {
                    const invoice = invoiceByEmployee.get(employee.id)
                    return (
                      <article key={employee.id} role="listitem" className="hr-compact-card">
                        <div className="hr-compact-card-head">
                          <div className="person-cell">
                            <span className="avatar">{initials(employee.name)}</span>
                            <div className="hr-person-meta">
                              <button type="button" className="hr-name-link" onClick={() => onSelectEmployee(employee)}>
                                {employee.name}
                              </button>
                              <small>{employee.unitName}</small>
                            </div>
                          </div>
                          <Badge tone={invoice ? 'green' : 'amber'}>
                            {invoice ? `NF ${invoice.documentRef}` : 'Pendente'}
                          </Badge>
                        </div>
                        <div className="hr-compact-card-grid">
                          <div>
                            <span>Valor mensal</span>
                            <strong>{revealed && employee.pay ? currency.format(Number(employee.pay)) : maskedPayLabel}</strong>
                          </div>
                          <div>
                            <span>Financeiro</span>
                            <strong>{invoice ? (financeStatusLabel[invoice.titleStatus] ?? invoice.titleStatus) : 'Aguardando NF'}</strong>
                          </div>
                        </div>
                        <div className="hr-compact-card-foot">
                          <small className="muted">{formatCnpjDisplay(employee.pjCnpj)}</small>
                          {!invoice && employee.canEdit && (
                            <Button variant="outline" className="hr-btn-xs" onClick={() => onInvoice(employee, competence)}>
                              Lançar NF
                            </Button>
                          )}
                        </div>
                      </article>
                    )
                  })}
                </div>
              </>
            )}
          </section>

          <section className="panel hr-directory-panel" aria-label="Base salarial de colaboradores ativos">
            <div className="panel-heading">
              <div>
                <h2>Lançamentos e base salarial (CLT e PJ)</h2>
                <p>Referência mensal de remuneração por colaborador ativo</p>
              </div>
            </div>
            {metrics.active.length === 0 ? (
              <Empty title="Nenhum colaborador ativo" description="Cadastre colaboradores para visualizar a base mensal." />
            ) : (
              <>
                <div className="hr-table-desktop">
                  <table className="hr-table">
                    <thead>
                      <tr>
                        <th scope="col">Colaborador</th>
                        <th scope="col">Regime</th>
                        <th scope="col">Jornada</th>
                        <th scope="col">Remuneração mensal</th>
                      </tr>
                    </thead>
                    <tbody>
                      {metrics.active.map(employee => (
                        <tr key={employee.id} className="hr-table-row" onClick={() => onSelectEmployee(employee)}>
                          <td>
                            <strong>{employee.name}</strong>
                            <small>{employee.role} · {employee.unitName}</small>
                          </td>
                          <td><Badge tone={employee.contractType === 'clt' ? 'green' : 'blue'}>{contractTypes[employee.contractType]}</Badge></td>
                          <td>{employee.weeklyHours} h/sem</td>
                          <td>
                            <PayValue
                              employee={employee}
                              seesPay={data.seesPay}
                              revealed={revealed}
                              onToggle={() => setRevealed(current => !current)}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="hr-cards-mobile" role="list">
                  {metrics.active.map(employee => (
                    <article key={employee.id} role="listitem" className="hr-compact-card">
                      <div className="hr-compact-card-head">
                        <div className="hr-person-meta">
                          <button type="button" className="hr-name-link" onClick={() => onSelectEmployee(employee)}>{employee.name}</button>
                          <small>{employee.role} · {employee.unitName}</small>
                        </div>
                        <Badge tone={employee.contractType === 'clt' ? 'green' : 'blue'}>{contractTypes[employee.contractType]}</Badge>
                      </div>
                      <div className="hr-compact-card-foot">
                        <span className="muted">{employee.weeklyHours} h/sem</span>
                        <PayValue
                          employee={employee}
                          seesPay={data.seesPay}
                          revealed={revealed}
                          onToggle={() => setRevealed(current => !current)}
                        />
                      </div>
                    </article>
                  ))}
                </div>
              </>
            )}
          </section>

          {data.pjInvoices.length > 0 && (
            <section className="panel" aria-label="Histórico de notas fiscais PJ">
              <div className="panel-heading">
                <div>
                  <h2>Histórico recente de NFs PJ</h2>
                  <p>Últimos envios registrados no módulo</p>
                </div>
              </div>
              <ul className="hr-queue-list">
                {data.pjInvoices.slice(0, 8).map(invoice => {
                  const emp = data.employees.find(item => item.id === invoice.employeeId)
                  return (
                    <li key={invoice.id}>
                      <div className="hr-queue-info">
                        <strong>{emp?.name ?? 'Prestador PJ'} · NF {invoice.documentRef}</strong>
                        <small>Competência {invoice.competence} · lançada em {dateLabel(invoice.issueDate)}</small>
                      </div>
                      <div className="row-actions">
                        <Badge tone={invoice.titleStatus === 'paid' ? 'green' : 'blue'}>
                          {financeStatusLabel[invoice.titleStatus] ?? invoice.titleStatus}
                        </Badge>
                        <strong>{revealed ? currency.format(Number(invoice.amount)) : maskedPayLabel}</strong>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  )
}
