import { Eye, EyeOff, Plus, Search, SlidersHorizontal, UserRound } from 'lucide-react'
import { useState } from 'react'
import { contractTypes, hasExpiringVacation } from '../../domain/people'
import { Badge, Button, Empty, Notice, PageHeading, initials } from '../../ui/components'
import { dateLabel } from '../records/Records'
import { CpfValue, EmployeeActionMenu, PayValue } from './PeopleDialogs'
import {
  admissionSummary, availableFilterUnits, computePeopleMetrics, filterEmployees, workspaceToday,
  type Employee, type Overview, type QuickFilter,
} from './peopleModel'

export function PeopleDirectoryView({
  data,
  onNewAdmission,
  onSelectEmployee,
  onEdit,
  onVacation,
  onInvoice,
  onTerminate,
}: {
  data: Overview
  onNewAdmission: () => void
  onSelectEmployee: (employee: Employee) => void
  onEdit: (employee: Employee) => void
  onVacation: (employee: Employee) => void
  onInvoice: (employee: Employee) => void
  onTerminate: (employee: Employee) => void
}) {
  const [search, setSearch] = useState('')
  const [quick, setQuick] = useState<QuickFilter>('all')
  const [unitId, setUnitId] = useState('')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [globalReveal, setGlobalReveal] = useState(false)
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({})

  const today = workspaceToday(data)
  const metrics = computePeopleMetrics(data, today)
  const units = availableFilterUnits(data)
  const invoicesSet = new Set(
    data.pjInvoices.filter(invoice => invoice.competence === metrics.currentComp).map(invoice => invoice.employeeId),
  )

  const filtered = filterEmployees(data.employees, { search, quick, unitId })
  const isRowRevealed = (id: string) => revealedIds[id] ?? globalReveal

  function toggleRowReveal(id: string) {
    setRevealedIds(current => ({ ...current, [id]: !(current[id] ?? globalReveal) }))
  }

  function toggleGlobalReveal() {
    const next = !globalReveal
    setGlobalReveal(next)
    setRevealedIds({})
  }

  const quickTabs: { id: QuickFilter; label: string; count: number }[] = [
    { id: 'all', label: 'Todos', count: metrics.active.length },
    { id: 'clt', label: 'CLT', count: metrics.cltActive.length },
    { id: 'pj', label: 'PJ', count: metrics.pjActive.length },
    { id: 'pending_admission', label: 'Admissão pendente', count: metrics.pendingAdmissions.length },
    { id: 'terminated', label: 'Desligados', count: metrics.terminated.length },
  ]

  const activeFiltersCount = (unitId ? 1 : 0) + (quick !== 'all' ? 1 : 0)

  function renderSituation(employee: Employee) {
    if (employee.terminationDate) {
      return <span className="muted">Desligado em {dateLabel(employee.terminationDate)}</span>
    }
    if (employee.contractType === 'clt') {
      const available = employee.vacation?.available ?? 0
      const pendingCount = employee.vacationRequests.filter(req => req.status === 'pending').length
      const expiring = employee.vacation ? hasExpiringVacation(employee.vacation.periods, available) : false
      return (
        <div className="hr-situation-cell">
          <span><strong>{available}d</strong> disponíveis</span>
          {pendingCount > 0 && <Badge tone="amber">{pendingCount} pendente(s)</Badge>}
          {pendingCount === 0 && expiring && <Badge tone="amber">Saldo ≥ 30d</Badge>}
        </div>
      )
    }
    if (!data.seesPay) return <span className="muted">Prestador PJ ativo</span>
    const hasInvoice = invoicesSet.has(employee.id)
    return (
      <Badge tone={hasInvoice ? 'green' : 'amber'}>
        {hasInvoice ? `NF ${metrics.currentComp} OK` : `NF ${metrics.currentComp} pendente`}
      </Badge>
    )
  }

  return (
    <div className="page-stack">
      <PageHeading
        title="Colaboradores"
        description="Diretório funcional com busca rápida, filtros por vínculo, mascaramento de dados sensíveis e dossiê completo."
        action={data.canCreate && data.seesPay && (
          <Button onClick={onNewAdmission}><Plus size={16} /> Nova admissão</Button>
        )}
      />

      {!data.seesPay && (
        <Notice>Sua conta não possui acesso à remuneração: salários e valores de NF ficam ocultos e o CPF permanece mascarado.</Notice>
      )}

      <section className="panel hr-directory-panel" aria-label="Listagem de colaboradores">
        <div className="hr-toolbar">
          <div className="hr-toolbar-main">
            <label className="filter-search hr-search-input">
              <Search size={17} aria-hidden="true" />
              <input
                type="search"
                aria-label="Buscar colaborador por nome, cargo, setor ou CPF"
                placeholder="Buscar por nome, cargo, setor ou CPF…"
                value={search}
                onChange={event => setSearch(event.target.value)}
              />
            </label>

            <div className="hr-toolbar-controls">
              <Button
                variant="outline"
                className="hr-mobile-filters-toggle"
                aria-expanded={filtersOpen}
                onClick={() => setFiltersOpen(current => !current)}
              >
                <SlidersHorizontal size={15} aria-hidden="true" />
                Filtros{activeFiltersCount > 0 ? ` (${activeFiltersCount})` : ''}
              </Button>

              {data.seesPay && (
                <Button
                  variant="outline"
                  aria-pressed={globalReveal}
                  onClick={toggleGlobalReveal}
                >
                  {globalReveal ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
                  <span className="hr-hide-xs">{globalReveal ? 'Ocultar sensíveis' : 'Revelar sensíveis'}</span>
                </Button>
              )}
            </div>
          </div>

          <div className={`hr-toolbar-filters${filtersOpen ? ' hr-toolbar-filters-open' : ''}`}>
            <div className="tabs hr-quick-tabs" role="group" aria-label="Filtros rápidos de vínculo e situação">
              {quickTabs.map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={quick === tab.id}
                  onClick={() => setQuick(tab.id)}
                >
                  {tab.label} <span className="hr-tab-count">{tab.count}</span>
                </button>
              ))}
            </div>

            <select
              className="compact-select hr-unit-select"
              aria-label="Filtrar por setor ou unidade"
              value={unitId}
              onChange={event => setUnitId(event.target.value)}
            >
              <option value="">Todos os setores</option>
              {units.map(unit => (
                <option key={unit.id} value={unit.id}>{unit.name}</option>
              ))}
            </select>
          </div>
        </div>

        {filtered.length === 0 ? (
          <Empty
            title="Nenhum colaborador encontrado"
            description="Ajuste a busca ou os filtros aplicados para visualizar os registros."
            action={(search || quick !== 'all' || unitId) && (
              <Button variant="outline" onClick={() => { setSearch(''); setQuick('all'); setUnitId('') }}>
                Limpar filtros
              </Button>
            )}
          />
        ) : (
          <>
            {/* Tabela responsiva para Desktop (>= 1024px) */}
            <div className="hr-table-desktop">
              <table className="hr-table">
                <thead>
                  <tr>
                    <th scope="col">Colaborador</th>
                    <th scope="col">Regime</th>
                    <th scope="col">Admissão</th>
                    <th scope="col">Remuneração</th>
                    <th scope="col">Admissão / Etapas</th>
                    <th scope="col">Férias / Situação</th>
                    <th scope="col" className="hr-col-actions">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(employee => {
                    const summary = admissionSummary(employee)
                    const revealed = isRowRevealed(employee.id)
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
                              <small className="hr-cpf-inline">
                                CPF{' '}
                                <CpfValue
                                  employee={employee}
                                  seesPay={data.seesPay}
                                  revealed={revealed}
                                  onToggle={() => toggleRowReveal(employee.id)}
                                />
                              </small>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div className="hr-badge-stack">
                            <Badge tone={employee.contractType === 'clt' ? 'green' : 'blue'}>
                              {contractTypes[employee.contractType]}
                            </Badge>
                            {employee.terminationDate && <Badge tone="neutral">Desligado</Badge>}
                          </div>
                        </td>
                        <td>
                          <span>{dateLabel(employee.admissionDate)}</span>
                          <small>{employee.weeklyHours} h/sem</small>
                        </td>
                        <td>
                          <PayValue
                            employee={employee}
                            seesPay={data.seesPay}
                            revealed={revealed}
                            onToggle={() => toggleRowReveal(employee.id)}
                          />
                        </td>
                        <td>
                          <Badge tone={summary.pending === 0 ? 'green' : 'amber'}>
                            {summary.pending === 0 ? 'Concluída' : `${summary.pending} etapa(s) pendente(s)`}
                          </Badge>
                        </td>
                        <td>{renderSituation(employee)}</td>
                        <td className="hr-col-actions" onClick={event => event.stopPropagation()}>
                          <div className="hr-row-controls">
                            <Button variant="ghost" className="hr-btn-xs" onClick={() => onSelectEmployee(employee)}>
                              <UserRound size={14} aria-hidden="true" /> Perfil
                            </Button>
                            <EmployeeActionMenu
                              employee={employee}
                              seesPay={data.seesPay}
                              onOpenProfile={() => onSelectEmployee(employee)}
                              onEdit={() => onEdit(employee)}
                              onVacation={() => onVacation(employee)}
                              onInvoice={() => onInvoice(employee)}
                              onTerminate={() => onTerminate(employee)}
                            />
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {/* Cards compactos empilhados para Tablet/Mobile (< 1024px) */}
            <div className="hr-cards-mobile" role="list" aria-label="Lista de colaboradores">
              {filtered.map(employee => {
                const summary = admissionSummary(employee)
                const revealed = isRowRevealed(employee.id)
                return (
                  <article
                    key={employee.id}
                    role="listitem"
                    className="hr-compact-card"
                  >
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
                      <div className="hr-compact-card-right">
                        <Badge tone={employee.contractType === 'clt' ? 'green' : 'blue'}>
                          {contractTypes[employee.contractType]}
                        </Badge>
                        <EmployeeActionMenu
                          employee={employee}
                          seesPay={data.seesPay}
                          onOpenProfile={() => onSelectEmployee(employee)}
                          onEdit={() => onEdit(employee)}
                          onVacation={() => onVacation(employee)}
                          onInvoice={() => onInvoice(employee)}
                          onTerminate={() => onTerminate(employee)}
                        />
                      </div>
                    </div>

                    <div className="hr-compact-card-grid">
                      <div>
                        <span>CPF</span>
                        <strong>
                          <CpfValue
                            employee={employee}
                            seesPay={data.seesPay}
                            revealed={revealed}
                            onToggle={() => toggleRowReveal(employee.id)}
                          />
                        </strong>
                      </div>
                      <div>
                        <span>Remuneração</span>
                        <strong>
                          <PayValue
                            employee={employee}
                            seesPay={data.seesPay}
                            revealed={revealed}
                            onToggle={() => toggleRowReveal(employee.id)}
                          />
                        </strong>
                      </div>
                      <div>
                        <span>Admissão</span>
                        <strong>{dateLabel(employee.admissionDate)} · {employee.weeklyHours} h/sem</strong>
                      </div>
                      <div>
                        <span>Onboarding</span>
                        <Badge tone={summary.pending === 0 ? 'green' : 'amber'}>
                          {summary.pending === 0 ? 'Concluída' : `${summary.pending} pendente(s)`}
                        </Badge>
                      </div>
                    </div>

                    <div className="hr-compact-card-foot">
                      {renderSituation(employee)}
                      <Button variant="outline" className="hr-btn-xs" onClick={() => onSelectEmployee(employee)}>
                        Ver perfil
                      </Button>
                    </div>
                  </article>
                )
              })}
            </div>
          </>
        )}

        <div className="table-pagination">
          <span>Exibindo {filtered.length} de {data.employees.length} colaborador(es)</span>
        </div>
      </section>
    </div>
  )
}
