import {
  AlertTriangle, ArrowRight, ArrowUpRight, CalendarClock, Check, Plus, ReceiptText, UserCheck, UsersRound,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { useWorkspaceMutation } from '../../api/client'
import { apiClient } from '../../api/http-client'
import { addDaysIso, contractTypes } from '../../domain/people'
import { Badge, Button, Empty, ErrorText, LinkButton, PageHeading } from '../../ui/components'
import { dateLabel } from '../records/Records'
import { admissionSummary, computePeopleMetrics, peopleKey, workspaceToday, type Employee, type Overview } from './peopleModel'

export function PeopleOverviewView({
  data,
  onNewAdmission,
  onSelectEmployee,
  onInvoice,
  onNotice,
}: {
  data: Overview
  onNewAdmission: () => void
  onSelectEmployee: (employee: Employee) => void
  onInvoice: (employee: Employee) => void
  onNotice: (message: string) => void
}) {
  const today = workspaceToday(data)
  const metrics = computePeopleMetrics(data, today)

  const decideVacation = useWorkspaceMutation(
    (input: { id: string; decision: 'approved' | 'rejected' }) =>
      apiClient.write(`vacations/${encodeURIComponent(input.id)}/decision`, 'PATCH', { decision: input.decision }),
    [peopleKey],
  )
  const completeStep = useWorkspaceMutation(
    (input: { employeeId: string; position: number }) =>
      apiClient.write(`people/${encodeURIComponent(input.employeeId)}/admission/${input.position}`, 'PATCH', {}),
    [peopleKey],
  )

  const totalActive = metrics.active.length
  const cltPercent = totalActive ? Math.round((metrics.cltActive.length / totalActive) * 100) : 0
  const pjPercent = totalActive ? 100 - cltPercent : 0

  return (
    <div className="page-stack">
      <PageHeading
        title="RH e DP · Visão geral"
        description="Indicadores de headcount, vínculos CLT/PJ, onboarding, férias programadas e alertas de notas fiscais PJ."
        action={data.canCreate && data.seesPay && (
          <Button onClick={onNewAdmission}><Plus size={16} /> Nova admissão</Button>
        )}
      />

      <section className="metrics hr-kpi-grid" aria-label="Indicadores de RH e DP">
        <Link to="/setores/rh-dp?operacao=colaboradores" className="panel metric">
          <div className="metric-top">
            <span className="tile-icon tile-mint"><UsersRound size={19} aria-hidden="true" /></span>
            <ArrowUpRight size={16} className="metric-arrow" aria-hidden="true" />
          </div>
          <span className="metric-label">Headcount ativo</span>
          <strong>{totalActive}</strong>
          <div className="metric-note">
            <span>{metrics.terminated.length} desligado(s) no histórico</span>
          </div>
        </Link>

        <Link to="/setores/rh-dp?operacao=colaboradores" className="panel metric">
          <div className="metric-top">
            <span className="tile-icon tile-blue"><UserCheck size={19} aria-hidden="true" /></span>
            <ArrowUpRight size={16} className="metric-arrow" aria-hidden="true" />
          </div>
          <span className="metric-label">CLT vs. PJ</span>
          <strong>{metrics.cltActive.length} / {metrics.pjActive.length}</strong>
          <div className="hr-split-bar" aria-hidden="true">
            <span style={{ width: `${cltPercent}%` }} />
          </div>
          <div className="metric-note">
            <span>{cltPercent}% CLT · {pjPercent}% PJ</span>
          </div>
        </Link>

        <Link to="/setores/rh-dp?operacao=admissoes" className="panel metric">
          <div className="metric-top">
            <span className="tile-icon tile-mint"><UserCheck size={19} aria-hidden="true" /></span>
            <ArrowUpRight size={16} className="metric-arrow" aria-hidden="true" />
          </div>
          <span className="metric-label">Admissões pendentes</span>
          <strong>{metrics.pendingAdmissions.length}</strong>
          <div className="metric-note">
            {metrics.pendingStepsTotal > 0 ? (
              <span>{metrics.pendingStepsTotal} etapa(s) em aberto</span>
            ) : (
              <span>Todos os onboardings concluídos</span>
            )}
          </div>
        </Link>

        <Link to="/setores/rh-dp?operacao=ferias" className="panel metric">
          <div className="metric-top">
            <span className="tile-icon tile-blue"><CalendarClock size={19} aria-hidden="true" /></span>
            <ArrowUpRight size={16} className="metric-arrow" aria-hidden="true" />
          </div>
          <span className="metric-label">Férias programadas / vencidas</span>
          <strong>{metrics.scheduledVacations.length + metrics.pendingVacations.length}</strong>
          <div className="metric-note">
            <span>
              {metrics.pendingVacations.length} pedido(s) · {metrics.expiringVacations.length} saldo ≥ 30d
            </span>
          </div>
        </Link>

        <Link to="/setores/rh-dp?operacao=folha-nf" className="panel metric">
          <div className="metric-top">
            <span className="tile-icon tile-mint"><ReceiptText size={19} aria-hidden="true" /></span>
            <ArrowUpRight size={16} className="metric-arrow" aria-hidden="true" />
          </div>
          <span className="metric-label">Alertas de NF PJ ({metrics.currentComp})</span>
          <strong>{data.seesPay ? metrics.pjMissingInvoice.length : '—'}</strong>
          <div className="metric-note">
            <span>
              {data.seesPay
                ? metrics.pjMissingInvoice.length
                  ? `${metrics.pjMissingInvoice.length} PJ(s) sem NF no mês`
                  : 'Todas as NFs do mês lançadas'
                : 'Requer permissão de remuneração'}
            </span>
          </div>
        </Link>
      </section>

      <ErrorText error={decideVacation.error ?? completeStep.error} />

      <div className="dashboard-grid">
        <section className="panel" aria-label="Solicitações de férias pendentes">
          <div className="panel-heading">
            <div>
              <h2>Férias aguardando decisão</h2>
              <p>{metrics.pendingVacations.length} solicitação(ões) pendente(s)</p>
            </div>
            <LinkButton to="/setores/rh-dp?operacao=ferias">Gerenciar férias</LinkButton>
          </div>
          {metrics.pendingVacations.length > 0 ? (
            <ul className="hr-queue-list">
              {metrics.pendingVacations.map(({ employee, request }) => {
                const canDecide = request.canDecide ?? (request.status === 'pending' && employee.canApproveVacation)
                return (
                  <li key={request.id}>
                    <div className="hr-queue-info">
                      <button type="button" className="hr-name-link" onClick={() => onSelectEmployee(employee)}>
                        {employee.name}
                      </button>
                      <small>
                        {employee.unitName} · {request.days} dias ({dateLabel(request.startsOn)} a {dateLabel(addDaysIso(request.startsOn, request.days - 1))})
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
                            Recusar
                          </Button>
                        </>
                      ) : (
                        <Badge tone="amber">Aguardando aprovador</Badge>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          ) : (
            <Empty title="Sem férias pendentes" description="Todas as solicitações de férias foram analisadas." />
          )}
        </section>

        <section className="panel" aria-label="Admissões com etapas pendentes">
          <div className="panel-heading">
            <div>
              <h2>Onboarding em andamento</h2>
              <p>{metrics.pendingAdmissions.length} colaborador(es) com etapas em aberto</p>
            </div>
            <LinkButton to="/setores/rh-dp?operacao=admissoes">Ver esteira</LinkButton>
          </div>
          {metrics.pendingAdmissions.length > 0 ? (
            <ul className="hr-queue-list">
              {metrics.pendingAdmissions.slice(0, 6).map(employee => {
                const summary = admissionSummary(employee)
                return (
                  <li key={employee.id}>
                    <div className="hr-queue-info">
                      <div className="hr-queue-title-row">
                        <button type="button" className="hr-name-link" onClick={() => onSelectEmployee(employee)}>
                          {employee.name}
                        </button>
                        <Badge tone={employee.contractType === 'clt' ? 'green' : 'blue'}>
                          {contractTypes[employee.contractType]}
                        </Badge>
                      </div>
                      <small>
                        {summary.done}/{summary.total} etapas · próxima: {summary.nextStep?.step ?? '—'}
                      </small>
                    </div>
                    {employee.canEdit && summary.nextStep ? (
                      <Button
                        variant="outline"
                        className="hr-btn-xs"
                        disabled={completeStep.isPending}
                        onClick={() => completeStep.mutate(
                          { employeeId: employee.id, position: summary.nextStep!.position },
                          { onSuccess: () => onNotice(`Etapa "${summary.nextStep!.step}" concluída.`) },
                        )}
                      >
                        Concluir próxima
                      </Button>
                    ) : (
                      <Button variant="ghost" className="hr-btn-xs" onClick={() => onSelectEmployee(employee)}>
                        Abrir <ArrowRight size={14} />
                      </Button>
                    )}
                  </li>
                )
              })}
            </ul>
          ) : (
            <Empty title="Onboarding em dia" description="Nenhum colaborador possui pendências de admissão." />
          )}
        </section>
      </div>

      {data.seesPay && (
        <section className="panel" aria-label="Alertas de notas fiscais PJ">
          <div className="panel-heading">
            <div>
              <h2>Alertas de notas fiscais PJ · {metrics.currentComp}</h2>
              <p>Prestadores PJ ativos que ainda não tiveram NF lançada na competência atual</p>
            </div>
            <LinkButton to="/setores/rh-dp?operacao=folha-nf">Ir para Folha e NFs</LinkButton>
          </div>
          {metrics.pjMissingInvoice.length > 0 ? (
            <ul className="hr-queue-list">
              {metrics.pjMissingInvoice.map(employee => (
                <li key={employee.id}>
                  <div className="hr-queue-info">
                    <div className="hr-queue-title-row">
                      <AlertTriangle size={15} className="hr-icon-amber" aria-hidden="true" />
                      <button type="button" className="hr-name-link" onClick={() => onSelectEmployee(employee)}>
                        {employee.name}
                      </button>
                    </div>
                    <small>{employee.role} · {employee.unitName}</small>
                  </div>
                  {employee.canEdit && (
                    <Button variant="outline" className="hr-btn-xs" onClick={() => onInvoice(employee)}>
                      <ReceiptText size={14} /> Lançar NF
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <div className="panel-bottom">
              <p className="muted">
                {metrics.pjActive.length > 0
                  ? 'Todos os prestadores PJ ativos já possuem nota fiscal registrada na competência atual.'
                  : 'Nenhum prestador PJ ativo cadastrado no momento.'}
              </p>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
