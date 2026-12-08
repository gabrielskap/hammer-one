import { CheckCircle2, LayoutGrid, Plus, Search, Table2 } from 'lucide-react'
import { useState } from 'react'
import { useWorkspaceMutation } from '../../api/client'
import { apiClient } from '../../api/http-client'
import { contractTypes } from '../../domain/people'
import { Badge, Button, Empty, ErrorText, PageHeading, initials } from '../../ui/components'
import { dateLabel } from '../records/Records'
import { admissionSummary, peopleKey, type Employee, type Overview } from './peopleModel'

type ViewMode = 'kanban' | 'table'

export function PeopleOnboardingView({
  data,
  onNewAdmission,
  onSelectEmployee,
  onNotice,
}: {
  data: Overview
  onNewAdmission: () => void
  onSelectEmployee: (employee: Employee) => void
  onNotice: (message: string) => void
}) {
  const [view, setView] = useState<ViewMode>('kanban')
  const [search, setSearch] = useState('')
  const [showCompleted, setShowCompleted] = useState(true)

  const completeStep = useWorkspaceMutation(
    (input: { employeeId: string; position: number }) =>
      apiClient.write(`people/${encodeURIComponent(input.employeeId)}/admission/${input.position}`, 'PATCH', {}),
    [peopleKey],
  )

  const query = search.trim().toLocaleLowerCase('pt-BR')
  const activeEmployees = data.employees
    .filter(employee => !employee.terminationDate)
    .filter(employee => !query || `${employee.name} ${employee.role} ${employee.unitName}`.toLocaleLowerCase('pt-BR').includes(query))
    .filter(employee => showCompleted || admissionSummary(employee).pending > 0)

  const columns = [
    {
      id: 'todo',
      title: 'A iniciar',
      items: activeEmployees.filter(employee => admissionSummary(employee).done === 0 && admissionSummary(employee).total > 0),
    },
    {
      id: 'in-progress',
      title: 'Em andamento',
      items: activeEmployees.filter(employee => {
        const s = admissionSummary(employee)
        return s.done > 0 && s.pending > 0
      }),
    },
    {
      id: 'done',
      title: 'Concluídas',
      items: activeEmployees.filter(employee => admissionSummary(employee).pending === 0),
    },
  ].filter(column => showCompleted || column.id !== 'done')

  return (
    <div className="page-stack">
      <PageHeading
        title="Admissões (Onboarding)"
        description="Acompanhe o checklist documental e operacional por vínculo até a conclusão integral do onboarding."
        action={data.canCreate && data.seesPay && (
          <Button onClick={onNewAdmission}><Plus size={16} /> Nova admissão</Button>
        )}
      />

      <ErrorText error={completeStep.error} />

      <section className="panel hr-directory-panel" aria-label="Acompanhamento de admissões">
        <div className="hr-toolbar">
          <div className="hr-toolbar-main">
            <label className="filter-search hr-search-input">
              <Search size={17} aria-hidden="true" />
              <input
                type="search"
                aria-label="Buscar admissão por nome, cargo ou setor"
                placeholder="Buscar colaborador em admissão…"
                value={search}
                onChange={event => setSearch(event.target.value)}
              />
            </label>

            <div className="hr-toolbar-controls">
              <label className="inline-check hr-inline-check">
                <input
                  type="checkbox"
                  checked={showCompleted}
                  onChange={event => setShowCompleted(event.target.checked)}
                />
                <span>Mostrar concluídas</span>
              </label>

              <div className="tabs" role="group" aria-label="Modo de visualização">
                <button type="button" aria-pressed={view === 'kanban'} onClick={() => setView('kanban')}>
                  <LayoutGrid size={14} aria-hidden="true" /> Esteira
                </button>
                <button type="button" aria-pressed={view === 'table'} onClick={() => setView('table')}>
                  <Table2 size={14} aria-hidden="true" /> Tabela
                </button>
              </div>
            </div>
          </div>
        </div>

        {activeEmployees.length === 0 ? (
          <Empty title="Nenhuma admissão neste recorte" description="Inicie uma nova admissão ou ajuste os filtros exibidos." />
        ) : view === 'kanban' ? (
          <div className="hr-kanban">
            {columns.map(column => (
              <section key={column.id} className="hr-kanban-col" aria-label={column.title}>
                <header>
                  <h3>{column.title}</h3>
                  <Badge tone={column.id === 'done' ? 'green' : column.id === 'in-progress' ? 'amber' : 'neutral'}>
                    {column.items.length}
                  </Badge>
                </header>
                {column.items.length === 0 ? (
                  <p className="muted hr-kanban-empty">Nenhum colaborador nesta etapa.</p>
                ) : (
                  <div className="hr-kanban-cards">
                    {column.items.map(employee => {
                      const summary = admissionSummary(employee)
                      return (
                        <article key={employee.id} className="hr-kanban-card">
                          <div className="hr-kanban-card-top">
                            <div className="person-cell">
                              <span className="avatar">{initials(employee.name)}</span>
                              <div className="hr-person-meta">
                                <button type="button" className="hr-name-link" onClick={() => onSelectEmployee(employee)}>
                                  {employee.name}
                                </button>
                                <small>{employee.role} · {employee.unitName}</small>
                              </div>
                            </div>
                            <Badge tone={employee.contractType === 'clt' ? 'green' : 'blue'}>
                              {contractTypes[employee.contractType]}
                            </Badge>
                          </div>

                          <div className="hr-progress-row">
                            <progress className="progress-track" value={summary.done} max={summary.total || 1} aria-label={`Progresso de ${employee.name}`} />
                            <span>{summary.done}/{summary.total}</span>
                          </div>

                          {summary.nextStep ? (
                            <p className="hr-next-step">
                              <span>Próxima:</span> <strong>{summary.nextStep.step}</strong>
                            </p>
                          ) : (
                            <p className="hr-next-step hr-step-done">
                              <CheckCircle2 size={14} className="hr-icon-green" aria-hidden="true" /> Todas as etapas concluídas
                            </p>
                          )}

                          <div className="hr-kanban-card-foot">
                            <small className="muted">Início: {dateLabel(employee.admissionDate)}</small>
                            <div className="row-actions">
                              {summary.nextStep && employee.canEdit && (
                                <Button
                                  variant="outline"
                                  className="hr-btn-xs"
                                  disabled={completeStep.isPending}
                                  onClick={() => completeStep.mutate(
                                    { employeeId: employee.id, position: summary.nextStep!.position },
                                    { onSuccess: () => onNotice(`Etapa "${summary.nextStep!.step}" concluída para ${employee.name}.`) },
                                  )}
                                >
                                  Concluir etapa
                                </Button>
                              )}
                              <Button variant="ghost" className="hr-btn-xs" onClick={() => onSelectEmployee(employee)}>
                                Checklist
                              </Button>
                            </div>
                          </div>
                        </article>
                      )
                    })}
                  </div>
                )}
              </section>
            ))}
          </div>
        ) : (
          <>
            <div className="hr-table-desktop">
              <table className="hr-table">
                <thead>
                  <tr>
                    <th scope="col">Colaborador</th>
                    <th scope="col">Regime</th>
                    <th scope="col">Admissão</th>
                    <th scope="col">Progresso</th>
                    <th scope="col">Próxima etapa</th>
                    <th scope="col" className="hr-col-actions">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {activeEmployees.map(employee => {
                    const summary = admissionSummary(employee)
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
                        <td><Badge tone={employee.contractType === 'clt' ? 'green' : 'blue'}>{contractTypes[employee.contractType]}</Badge></td>
                        <td>{dateLabel(employee.admissionDate)}</td>
                        <td>
                          <div className="hr-progress-cell">
                            <progress className="progress-track" value={summary.done} max={summary.total || 1} aria-label={`Progresso de ${employee.name}`} />
                            <span>{summary.done}/{summary.total} ({summary.percent}%)</span>
                          </div>
                        </td>
                        <td>
                          {summary.nextStep ? (
                            <Badge tone="amber">{summary.nextStep.step}</Badge>
                          ) : (
                            <Badge tone="green">Concluída</Badge>
                          )}
                        </td>
                        <td className="hr-col-actions" onClick={event => event.stopPropagation()}>
                          <div className="row-actions">
                            {summary.nextStep && employee.canEdit && (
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
                            )}
                            <Button variant="ghost" className="hr-btn-xs" onClick={() => onSelectEmployee(employee)}>Checklist</Button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            <div className="hr-cards-mobile" role="list">
              {activeEmployees.map(employee => {
                const summary = admissionSummary(employee)
                return (
                  <article key={employee.id} role="listitem" className="hr-compact-card">
                    <div className="hr-compact-card-head">
                      <div className="person-cell">
                        <span className="avatar">{initials(employee.name)}</span>
                        <div className="hr-person-meta">
                          <button type="button" className="hr-name-link" onClick={() => onSelectEmployee(employee)}>{employee.name}</button>
                          <small>{employee.role} · {employee.unitName}</small>
                        </div>
                      </div>
                      <Badge tone={summary.pending === 0 ? 'green' : 'amber'}>{summary.done}/{summary.total}</Badge>
                    </div>
                    <div className="hr-progress-row">
                      <progress className="progress-track" value={summary.done} max={summary.total || 1} aria-label={`Progresso de ${employee.name}`} />
                      <span>{summary.percent}%</span>
                    </div>
                    <div className="hr-compact-card-foot">
                      <span className="muted">{summary.nextStep ? `Próxima: ${summary.nextStep.step}` : 'Concluída'}</span>
                      <div className="row-actions">
                        {summary.nextStep && employee.canEdit && (
                          <Button
                            variant="outline"
                            className="hr-btn-xs"
                            disabled={completeStep.isPending}
                            onClick={() => completeStep.mutate(
                              { employeeId: employee.id, position: summary.nextStep!.position },
                              { onSuccess: () => onNotice(`Etapa "${summary.nextStep!.step}" concluída.`) },
                            )}
                          >
                            Concluir
                          </Button>
                        )}
                        <Button variant="ghost" className="hr-btn-xs" onClick={() => onSelectEmployee(employee)}>Abrir</Button>
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          </>
        )}
      </section>
    </div>
  )
}
