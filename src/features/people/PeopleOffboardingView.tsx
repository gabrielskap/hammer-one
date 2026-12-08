import { ShieldAlert, UserMinus } from 'lucide-react'
import { contractTypes, tenureLabel } from '../../domain/people'
import { Badge, Button, Empty, PageHeading, initials } from '../../ui/components'
import { dateLabel } from '../records/Records'
import { computePeopleMetrics, workspaceToday, type Employee, type Overview } from './peopleModel'

export function PeopleOffboardingView({
  data,
  onSelectEmployee,
  onTerminate,
}: {
  data: Overview
  onSelectEmployee: (employee: Employee) => void
  onTerminate: (employee?: Employee) => void
}) {
  const today = workspaceToday(data)
  const metrics = computePeopleMetrics(data, today)
  const editableActive = metrics.active.filter(employee => employee.canEdit)
  const sortedTerminated = [...metrics.terminated].sort((a, b) =>
    (b.terminationDate ?? '').localeCompare(a.terminationDate ?? ''),
  )
  const terminatedClt = sortedTerminated.filter(item => item.contractType === 'clt').length
  const terminatedPj = sortedTerminated.filter(item => item.contractType === 'pj').length

  return (
    <div className="page-stack">
      <PageHeading
        title="Desligamentos (Offboarding)"
        description="Histórico de encerramentos de vínculo, tempo de casa e revogação automática de acesso no sistema."
        action={editableActive.length > 0 && (
          <Button variant="danger" onClick={() => onTerminate(undefined)}>
            <UserMinus size={16} /> Registrar desligamento
          </Button>
        )}
      />

      <section className="metrics hr-kpi-grid" aria-label="Resumo de desligamentos">
        <div className="panel metric">
          <span className="metric-label">Total de desligados</span>
          <strong>{sortedTerminated.length}</strong>
          <div className="metric-note"><span>Histórico preservado na auditoria</span></div>
        </div>
        <div className="panel metric">
          <span className="metric-label">Desligamentos CLT</span>
          <strong>{terminatedClt}</strong>
          <div className="metric-note"><span>Vínculos empregatícios encerrados</span></div>
        </div>
        <div className="panel metric">
          <span className="metric-label">Encerramentos PJ</span>
          <strong>{terminatedPj}</strong>
          <div className="metric-note"><span>Contratos de prestação encerrados</span></div>
        </div>
      </section>

      <section className="panel form-body hr-offboarding-policy" aria-label="Fluxo de offboarding">
        <div className="hr-policy-row">
          <span className="tile-icon tile-blue"><ShieldAlert size={18} aria-hidden="true" /></span>
          <div>
            <h3>Checklist automático de segurança no desligamento</h3>
            <p className="muted">
              Ao registrar o desligamento, o registro funcional passa para modo somente leitura, a conta de usuário vinculada é desativada na hora,
              todas as sessões ativas são encerradas e o evento é gravado na trilha de auditoria.
            </p>
          </div>
        </div>
      </section>

      <section className="panel hr-directory-panel" aria-label="Histórico de desligamentos">
        <div className="panel-heading">
          <div>
            <h2>Histórico de colaboradores desligados</h2>
            <p>{sortedTerminated.length} registro(s) encerrado(s)</p>
          </div>
        </div>

        {sortedTerminated.length === 0 ? (
          <Empty
            title="Nenhum desligamento registrado"
            description="Colaboradores com vínculo encerrado aparecem neste histórico para consulta e auditoria."
          />
        ) : (
          <>
            <div className="hr-table-desktop">
              <table className="hr-table">
                <thead>
                  <tr>
                    <th scope="col">Colaborador</th>
                    <th scope="col">Regime</th>
                    <th scope="col">Período na empresa</th>
                    <th scope="col">Motivo</th>
                    <th scope="col" className="hr-col-actions">Dossiê</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedTerminated.map(employee => (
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
                      <td>
                        <Badge tone={employee.contractType === 'clt' ? 'green' : 'blue'}>
                          {contractTypes[employee.contractType]}
                        </Badge>
                      </td>
                      <td>
                        <span>{dateLabel(employee.admissionDate)} → {dateLabel(employee.terminationDate ?? '')}</span>
                        <small>{tenureLabel(employee.admissionDate, employee.terminationDate ?? today)}</small>
                      </td>
                      <td>{employee.terminationReason || '—'}</td>
                      <td className="hr-col-actions" onClick={event => event.stopPropagation()}>
                        <Button variant="outline" className="hr-btn-xs" onClick={() => onSelectEmployee(employee)}>
                          Ver dossiê
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="hr-cards-mobile" role="list">
              {sortedTerminated.map(employee => (
                <article key={employee.id} role="listitem" className="hr-compact-card">
                  <div className="hr-compact-card-head">
                    <div className="person-cell">
                      <span className="avatar">{initials(employee.name)}</span>
                      <div className="hr-person-meta">
                        <button type="button" className="hr-name-link" onClick={() => onSelectEmployee(employee)}>
                          {employee.name}
                        </button>
                        <small>{employee.role} · {employee.unitName}</small>
                      </div>
                    </div>
                    <Badge tone="neutral">Desligado</Badge>
                  </div>
                  <div className="hr-compact-card-grid">
                    <div>
                      <span>Desligamento</span>
                      <strong>{dateLabel(employee.terminationDate ?? '')}</strong>
                    </div>
                    <div>
                      <span>Tempo de casa</span>
                      <strong>{tenureLabel(employee.admissionDate, employee.terminationDate ?? today)}</strong>
                    </div>
                  </div>
                  <p className="muted hr-termination-reason">Motivo: {employee.terminationReason || 'Não informado'}</p>
                  <div className="hr-compact-card-foot">
                    <Badge tone={employee.contractType === 'clt' ? 'green' : 'blue'}>{contractTypes[employee.contractType]}</Badge>
                    <Button variant="outline" className="hr-btn-xs" onClick={() => onSelectEmployee(employee)}>Ver dossiê</Button>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  )
}
