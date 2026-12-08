import { CalendarPlus, Check, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { useState } from 'react'
import { useWorkspaceMutation } from '../../api/client'
import { apiClient } from '../../api/http-client'
import { addDaysIso, hasExpiringVacation } from '../../domain/people'
import { Badge, Button, Empty, ErrorText, IconButton, PageHeading, initials } from '../../ui/components'
import { dateLabel } from '../records/Records'
import { computePeopleMetrics, peopleKey, vacationStatusLabel, workspaceToday, type Employee, type Overview } from './peopleModel'

const monthFormatter = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const dayFormatter = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeZone: 'UTC' })

export function PeopleVacationsView({
  data,
  onSelectEmployee,
  onRequestVacation,
  onNotice,
}: {
  data: Overview
  onSelectEmployee: (employee: Employee) => void
  onRequestVacation: (employee?: Employee) => void
  onNotice: (message: string) => void
}) {
  const today = workspaceToday(data)
  const metrics = computePeopleMetrics(data, today)
  const [month, setMonth] = useState(() => new Date(`${today.slice(0, 7)}-01T00:00:00Z`))
  const [selectedDay, setSelectedDay] = useState(today)

  const decideVacation = useWorkspaceMutation(
    (input: { id: string; decision: 'approved' | 'rejected' }) =>
      apiClient.write(`vacations/${encodeURIComponent(input.id)}/decision`, 'PATCH', { decision: input.decision }),
    [peopleKey],
  )

  const editableClt = metrics.cltActive.filter(employee => employee.canEdit)
  const year = month.getUTCFullYear()
  const monthNumber = month.getUTCMonth()
  const daysInMonth = new Date(Date.UTC(year, monthNumber + 1, 0)).getUTCDate()

  const activeEvents = metrics.cltActive.flatMap(employee =>
    employee.vacationRequests
      .filter(req => req.status === 'approved' || req.status === 'pending')
      .map(req => ({
        employee,
        request: req,
        endsOn: addDaysIso(req.startsOn, req.days - 1),
      })),
  )

  function eventsForDay(dayIso: string) {
    return activeEvents.filter(item => item.request.startsOn <= dayIso && item.endsOn >= dayIso)
  }

  function changeMonth(delta: number) {
    const next = new Date(Date.UTC(year, monthNumber + delta, 1))
    setMonth(next)
    setSelectedDay(next.toISOString().slice(0, 10))
  }

  const dayEvents = eventsForDay(selectedDay)

  return (
    <div className="page-stack">
      <PageHeading
        title="Férias e ausências"
        description="Gestão de períodos aquisitivos CLT, aprovações com segregação de funções e calendário de programações."
        action={editableClt.length > 0 && (
          <Button onClick={() => onRequestVacation(undefined)}>
            <CalendarPlus size={16} /> Lançar férias
          </Button>
        )}
      />

      <section className="metrics hr-kpi-grid" aria-label="Resumo de férias">
        <div className="panel metric">
          <span className="metric-label">Solicitações pendentes</span>
          <strong>{metrics.pendingVacations.length}</strong>
          <div className="metric-note"><span>Aguardando aprovação</span></div>
        </div>
        <div className="panel metric">
          <span className="metric-label">Férias aprovadas / futuras</span>
          <strong>{metrics.scheduledVacations.length}</strong>
          <div className="metric-note"><span>Períodos programados ou em gozo</span></div>
        </div>
        <div className="panel metric">
          <span className="metric-label">Saldos ≥ 30 dias</span>
          <strong>{metrics.expiringVacations.length}</strong>
          <div className="metric-note"><span>Prioridade para programação CLT</span></div>
        </div>
      </section>

      <ErrorText error={decideVacation.error} />

      <section className="panel" aria-label="Solicitações pendentes de aprovação">
        <div className="panel-heading">
          <div>
            <h2>Solicitações pendentes</h2>
            <p>Analise e decida períodos solicitados por colaboradores ou pelo DP</p>
          </div>
        </div>
        {metrics.pendingVacations.length > 0 ? (
          <ul className="hr-queue-list">
            {metrics.pendingVacations.map(({ employee, request }) => {
              const canDecide = request.canDecide ?? (request.status === 'pending' && employee.canApproveVacation)
              return (
                <li key={request.id}>
                  <div className="hr-queue-info">
                    <div className="hr-queue-title-row">
                      <button type="button" className="hr-name-link" onClick={() => onSelectEmployee(employee)}>
                        {employee.name}
                      </button>
                      <Badge tone="amber">{request.days} dias</Badge>
                    </div>
                    <small>
                      {employee.role} · {employee.unitName} · {dateLabel(request.startsOn)} a {dateLabel(addDaysIso(request.startsOn, request.days - 1))}
                    </small>
                  </div>
                  <div className="row-actions">
                    {employee.canApproveVacation && canDecide ? (
                      <>
                        <Button
                          variant="outline"
                          className="hr-btn-xs"
                          disabled={decideVacation.isPending}
                          onClick={() => decideVacation.mutate({ id: request.id, decision: 'approved' }, {
                            onSuccess: () => onNotice(`Férias de ${employee.name} aprovadas.`),
                          })}
                        >
                          <Check size={14} /> Aprovar
                        </Button>
                        <Button
                          variant="ghost"
                          className="hr-btn-xs"
                          disabled={decideVacation.isPending}
                          onClick={() => decideVacation.mutate({ id: request.id, decision: 'rejected' }, {
                            onSuccess: () => onNotice(`Férias de ${employee.name} recusadas.`),
                          })}
                        >
                          <X size={14} /> Recusar
                        </Button>
                      </>
                    ) : (
                      <Badge tone="neutral">Aguardando outro aprovador</Badge>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        ) : (
          <Empty title="Nenhuma solicitação pendente" description="Todos os pedidos de férias foram decididos." />
        )}
      </section>

      <div className="dashboard-grid">
        <section className="panel hr-directory-panel" aria-label="Saldos de férias CLT">
          <div className="panel-heading">
            <div>
              <h2>Saldo por colaborador (CLT)</h2>
              <p>{metrics.cltActive.length} colaborador(es) elegível(is)</p>
            </div>
          </div>

          {metrics.cltActive.length === 0 ? (
            <Empty title="Nenhum colaborador CLT ativo" description="O controle de férias se aplica a vínculos CLT." />
          ) : (
            <>
              <div className="hr-table-desktop">
                <table className="hr-table">
                  <thead>
                    <tr>
                      <th scope="col">Colaborador</th>
                      <th scope="col">Saldo</th>
                      <th scope="col">Situação</th>
                      <th scope="col" className="hr-col-actions">Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {metrics.cltActive.map(employee => {
                      const available = employee.vacation?.available ?? 0
                      const expiring = employee.vacation ? hasExpiringVacation(employee.vacation.periods, available) : false
                      const pendingCount = employee.vacationRequests.filter(req => req.status === 'pending').length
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
                                <small>{employee.unitName} · adm. {dateLabel(employee.admissionDate)}</small>
                              </div>
                            </div>
                          </td>
                          <td><strong>{available}d</strong></td>
                          <td>
                            <div className="hr-badge-stack">
                              {expiring && <Badge tone="amber">Saldo ≥ 30d</Badge>}
                              {pendingCount > 0 && <Badge tone="blue">{pendingCount} pendente(s)</Badge>}
                              {!expiring && pendingCount === 0 && (
                                <Badge tone={available > 0 ? 'green' : 'neutral'}>
                                  {available > 0 ? 'Disponível' : 'Em aquisição'}
                                </Badge>
                              )}
                            </div>
                          </td>
                          <td className="hr-col-actions" onClick={event => event.stopPropagation()}>
                            {employee.canEdit && (
                              <Button variant="outline" className="hr-btn-xs" onClick={() => onRequestVacation(employee)}>
                                Lançar
                              </Button>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              <div className="hr-cards-mobile" role="list">
                {metrics.cltActive.map(employee => {
                  const available = employee.vacation?.available ?? 0
                  const expiring = employee.vacation ? hasExpiringVacation(employee.vacation.periods, available) : false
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
                        <Badge tone={expiring ? 'amber' : 'green'}>{available} dias</Badge>
                      </div>
                      <div className="hr-compact-card-foot">
                        <small className="muted">Admissão: {dateLabel(employee.admissionDate)}</small>
                        {employee.canEdit && (
                          <Button variant="outline" className="hr-btn-xs" onClick={() => onRequestVacation(employee)}>
                            Lançar férias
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

        <section className="panel calendar-panel" aria-label="Calendário de férias">
          <div className="panel-heading">
            <div>
              <h2>{monthFormatter.format(month)}</h2>
              <p>Selecione um dia para consultar ausências programadas</p>
            </div>
            <div className="calendar-nav">
              <IconButton label="Mês anterior" onClick={() => changeMonth(-1)}><ChevronLeft size={18} /></IconButton>
              <IconButton label="Próximo mês" onClick={() => changeMonth(1)}><ChevronRight size={18} /></IconButton>
            </div>
          </div>

          <div className="calendar-grid">
            {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map(label => <span key={label}>{label}</span>)}
            {Array.from({ length: month.getUTCDay() }, (_, index) => <span key={`empty-${index}`} />)}
            {Array.from({ length: daysInMonth }, (_, index) => {
              const date = new Date(Date.UTC(year, monthNumber, index + 1))
              const iso = date.toISOString().slice(0, 10)
              const count = eventsForDay(iso).length
              return (
                <button
                  type="button"
                  key={iso}
                  aria-pressed={iso === selectedDay}
                  aria-current={iso === today ? 'date' : undefined}
                  aria-label={`${dayFormatter.format(date)}, ${count} ${count === 1 ? 'pessoa em férias' : 'pessoas em férias'}`}
                  onClick={() => setSelectedDay(iso)}
                >
                  {index + 1}
                  {count > 0 && <small>{count}</small>}
                </button>
              )
            })}
          </div>

          <div className="hr-calendar-detail">
            <h3>Em {dateLabel(selectedDay)}</h3>
            {dayEvents.length > 0 ? (
              <ul className="hr-mini-list">
                {dayEvents.map(({ employee, request, endsOn }) => (
                  <li key={`${request.id}-${employee.id}`}>
                    <div>
                      <button type="button" className="hr-name-link" onClick={() => onSelectEmployee(employee)}>
                        {employee.name}
                      </button>
                      <small className="muted">
                        {dateLabel(request.startsOn)} a {dateLabel(endsOn)} ({request.days}d)
                      </small>
                    </div>
                    <Badge tone={request.status === 'approved' ? 'green' : 'amber'}>
                      {vacationStatusLabel[request.status] ?? request.status}
                    </Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">Nenhuma ausência programada nesta data.</p>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}
