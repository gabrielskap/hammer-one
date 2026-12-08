import * as Dialog from '@radix-ui/react-dialog'
import { CalendarPlus, Check, CheckCircle2, Circle, Eye, EyeOff, Pencil, ReceiptText, UserMinus, X } from 'lucide-react'
import { useState } from 'react'
import { useWorkspaceMutation } from '../../api/client'
import { apiClient } from '../../api/http-client'
import { addDaysIso, contractTypes, formatCnpjDisplay, tenureLabel } from '../../domain/people'
import { Badge, Button, ErrorText, IconButton, initials } from '../../ui/components'
import { dateLabel } from '../records/Records'
import { CpfValue, PayValue } from './PeopleDialogs'
import {
  admissionSummary, currency, financeApprovalLabel, financeStatusLabel, peopleKey, vacationStatusLabel, workspaceToday,
  type Employee, type Overview,
} from './peopleModel'

export function EmployeeDrawer({
  data,
  employee,
  onClose,
  onEdit,
  onVacation,
  onInvoice,
  onTerminate,
  onNotice,
}: {
  data: Overview
  employee: Employee
  onClose: () => void
  onEdit: (employee: Employee) => void
  onVacation: (employee: Employee) => void
  onInvoice: (employee: Employee) => void
  onTerminate: (employee: Employee) => void
  onNotice: (message: string) => void
}) {
  const [revealed, setRevealed] = useState(false)
  const today = workspaceToday(data)
  const summary = admissionSummary(employee)
  const linkedUser = data.users.find(user => user.id === employee.userId)
  const invoices = data.pjInvoices.filter(invoice => invoice.employeeId === employee.id)

  const completeStep = useWorkspaceMutation(
    (position: number) => apiClient.write(`people/${encodeURIComponent(employee.id)}/admission/${position}`, 'PATCH', {}),
    [peopleKey],
  )
  const decideVacation = useWorkspaceMutation(
    (input: { id: string; decision: 'approved' | 'rejected' }) =>
      apiClient.write(`vacations/${encodeURIComponent(input.id)}/decision`, 'PATCH', { decision: input.decision }),
    [peopleKey],
  )

  return (
    <Dialog.Root open onOpenChange={open => { if (!open) onClose() }}>
      <Dialog.Portal>
        <Dialog.Overlay className="modal-overlay" />
        <Dialog.Content className="hr-drawer" aria-label={`Perfil de ${employee.name}`}>
          <div className="hr-drawer-head">
            <div className="hr-drawer-identity">
              <span className="avatar hr-avatar-lg">{initials(employee.name)}</span>
              <div>
                <Dialog.Title>{employee.name}</Dialog.Title>
                <Dialog.Description>{employee.role} · {employee.unitName}</Dialog.Description>
                <div className="hr-drawer-badges">
                  <Badge tone={employee.contractType === 'clt' ? 'green' : 'blue'}>{contractTypes[employee.contractType]}</Badge>
                  <Badge tone={employee.terminationDate ? 'neutral' : 'green'}>
                    {employee.terminationDate ? `Desligado em ${dateLabel(employee.terminationDate)}` : 'Ativo'}
                  </Badge>
                </div>
              </div>
            </div>
            <Dialog.Close asChild><IconButton label="Fechar perfil"><X size={19} /></IconButton></Dialog.Close>
          </div>

          <div className="hr-drawer-body">
            {data.seesPay && (
              <div className="hr-drawer-privacy-bar">
                <span>Dados sensíveis protegidos por padrão</span>
                <Button variant="outline" onClick={() => setRevealed(current => !current)}>
                  {revealed ? <><EyeOff size={15} /> Ocultar CPF e salário</> : <><Eye size={15} /> Revelar CPF e salário</>}
                </Button>
              </div>
            )}

            <section className="hr-drawer-section" aria-label="Dados funcionais">
              <h3>Cadastro funcional</h3>
              <dl className="hr-kv-grid">
                <div>
                  <dt>CPF</dt>
                  <dd>
                    <CpfValue
                      employee={employee}
                      seesPay={data.seesPay}
                      revealed={revealed}
                      onToggle={() => setRevealed(current => !current)}
                    />
                  </dd>
                </div>
                <div>
                  <dt>{employee.contractType === 'clt' ? 'Salário mensal' : 'Valor mensal PJ'}</dt>
                  <dd>
                    <PayValue
                      employee={employee}
                      seesPay={data.seesPay}
                      revealed={revealed}
                      onToggle={() => setRevealed(current => !current)}
                    />
                  </dd>
                </div>
                <div>
                  <dt>{employee.contractType === 'clt' ? 'Admissão' : 'Início da prestação'}</dt>
                  <dd>{dateLabel(employee.admissionDate)} · {tenureLabel(employee.admissionDate, employee.terminationDate ?? today)}</dd>
                </div>
                <div>
                  <dt>Jornada semanal</dt>
                  <dd>{employee.weeklyHours} h/semana</dd>
                </div>
                {employee.pjCnpj && (
                  <div>
                    <dt>CNPJ da PJ</dt>
                    <dd>{formatCnpjDisplay(employee.pjCnpj)}</dd>
                  </div>
                )}
                <div>
                  <dt>Conta de acesso</dt>
                  <dd>{linkedUser ? linkedUser.name : 'Sem conta vinculada'}</dd>
                </div>
              </dl>
              {employee.terminationDate && (
                <div className="hr-termination-box">
                  <strong>Desligado em {dateLabel(employee.terminationDate)}</strong>
                  <span>{employee.terminationReason || 'Motivo não informado.'}</span>
                </div>
              )}
            </section>

            {employee.steps.length > 0 && (
              <section className="hr-drawer-section" aria-label="Checklist de admissão">
                <div className="hr-section-head">
                  <h3>Admissão (Onboarding)</h3>
                  <Badge tone={summary.pending === 0 ? 'green' : 'amber'}>
                    {summary.pending === 0 ? 'Concluída' : `${summary.pending} etapa(s) pendente(s)`}
                  </Badge>
                </div>
                <div className="hr-progress-row">
                  <progress className="progress-track" value={summary.done} max={summary.total || 1} aria-label="Progresso de admissão" />
                  <span>{summary.done}/{summary.total} ({summary.percent}%)</span>
                </div>
                <ul className="hr-step-list">
                  {employee.steps.map(step => (
                    <li key={step.position} className={step.done ? 'hr-step-done' : ''}>
                      {step.done ? <CheckCircle2 size={16} className="hr-icon-green" aria-hidden="true" /> : <Circle size={16} aria-hidden="true" />}
                      <span>{step.step}</span>
                      {!step.done && employee.canEdit && (
                        <Button
                          variant="ghost"
                          disabled={completeStep.isPending}
                          onClick={() => completeStep.mutate(step.position, {
                            onSuccess: () => onNotice(`Etapa "${step.step}" concluída para ${employee.name}.`),
                          })}
                        >
                          Concluir
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {employee.contractType === 'clt' && (
              <section className="hr-drawer-section" aria-label="Férias">
                <div className="hr-section-head">
                  <h3>Férias</h3>
                  {employee.canEdit && (
                    <Button variant="outline" onClick={() => onVacation(employee)}>
                      <CalendarPlus size={15} /> Lançar férias
                    </Button>
                  )}
                </div>
                {employee.vacation && (
                  <p className="hr-vacation-balance">
                    Saldo disponível: <strong>{employee.vacation.available} dia(s)</strong>
                  </p>
                )}
                {employee.vacation && employee.vacation.periods.length > 0 && (
                  <ul className="hr-mini-list">
                    {employee.vacation.periods.map(period => (
                      <li key={period.starts}>
                        <span>Período {dateLabel(period.starts)} – {dateLabel(period.ends)}</span>
                        <strong>{period.days} dia(s)</strong>
                      </li>
                    ))}
                  </ul>
                )}
                {employee.vacationRequests.length > 0 ? (
                  <ul className="hr-request-list">
                    {employee.vacationRequests.map(req => {
                      const canDecide = req.canDecide ?? (req.status === 'pending' && employee.canApproveVacation)
                      return (
                        <li key={req.id}>
                          <div>
                            <strong>{req.days} dia(s) · {dateLabel(req.startsOn)} a {dateLabel(addDaysIso(req.startsOn, req.days - 1))}</strong>
                            <Badge tone={req.status === 'approved' ? 'green' : req.status === 'pending' ? 'amber' : 'neutral'}>
                              {vacationStatusLabel[req.status] ?? req.status}
                            </Badge>
                          </div>
                          {req.status === 'pending' && employee.canApproveVacation && (
                            canDecide ? (
                              <div className="row-actions">
                                <Button
                                  variant="outline"
                                  disabled={decideVacation.isPending}
                                  onClick={() => decideVacation.mutate({ id: req.id, decision: 'approved' }, {
                                    onSuccess: () => onNotice(`Férias de ${employee.name} aprovadas.`),
                                  })}
                                >
                                  <Check size={14} /> Aprovar
                                </Button>
                                <Button
                                  variant="ghost"
                                  disabled={decideVacation.isPending}
                                  onClick={() => decideVacation.mutate({ id: req.id, decision: 'rejected' }, {
                                    onSuccess: () => onNotice(`Férias de ${employee.name} recusadas.`),
                                  })}
                                >
                                  Recusar
                                </Button>
                              </div>
                            ) : (
                              <small className="muted">Solicitado por você ou próprio usuário — exige aprovação de outro gestor.</small>
                            )
                          )}
                        </li>
                      )
                    })}
                  </ul>
                ) : (
                  <p className="muted">Nenhuma solicitação de férias registrada.</p>
                )}
              </section>
            )}

            {employee.contractType === 'pj' && data.seesPay && (
              <section className="hr-drawer-section" aria-label="Notas fiscais PJ">
                <div className="hr-section-head">
                  <h3>Notas fiscais (PJ)</h3>
                  {employee.canEdit && (
                    <Button variant="outline" onClick={() => onInvoice(employee)}>
                      <ReceiptText size={15} /> Lançar NF do mês
                    </Button>
                  )}
                </div>
                {invoices.length > 0 ? (
                  <ul className="hr-mini-list">
                    {invoices.map(invoice => (
                      <li key={invoice.id}>
                        <div>
                          <strong>{invoice.competence} · NF {invoice.documentRef}</strong>
                          <small className="muted">
                            {financeApprovalLabel[invoice.approvalStatus] ?? invoice.approvalStatus} · {financeStatusLabel[invoice.titleStatus] ?? invoice.titleStatus}
                          </small>
                        </div>
                        <strong>{currency.format(Number(invoice.amount))}</strong>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="muted">Nenhuma nota fiscal lançada para este prestador.</p>
                )}
              </section>
            )}

            <ErrorText error={completeStep.error ?? decideVacation.error} />
          </div>

          {employee.canEdit && (
            <div className="hr-drawer-footer">
              {data.seesPay && (
                <Button variant="outline" onClick={() => onEdit(employee)}>
                  <Pencil size={15} /> Editar cadastro
                </Button>
              )}
              <Button variant="danger" onClick={() => onTerminate(employee)}>
                <UserMinus size={15} /> Registrar desligamento
              </Button>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
