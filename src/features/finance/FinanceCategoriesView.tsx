import { Building2, Plus, Tags } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../../app/context'
import type { FinanceOverview } from '../../domain/finance-titles'
import { Badge, Button, Empty, LinkButton, PageHeading } from '../../ui/components'
import { brl, computeFinanceMetrics } from './financeModel'

export function FinanceCategoriesView({
  data,
  today,
  onOpenCategoryModal,
}: {
  data: FinanceOverview
  today: string
  onOpenCategoryModal: () => void
}) {
  const { can } = useApp()
  const [kindFilter, setKindFilter] = useState<'all' | 'expense' | 'income'>('all')
  const metrics = computeFinanceMetrics(data, today)

  const activeCategories = data.categories.filter(item => item.active)
  const filteredCategories = metrics.categorySummaries.filter(
    item => kindFilter === 'all' || item.kind === kindFilter,
  )
  const totalExpensesAllocated = metrics.categorySummaries
    .filter(item => item.kind === 'expense')
    .reduce((sum, item) => sum + item.totalAmount, 0)
  const totalIncomeAllocated = metrics.categorySummaries
    .filter(item => item.kind === 'income')
    .reduce((sum, item) => sum + item.totalAmount, 0)

  return (
    <div className="page-stack">
      <PageHeading
        title="Centros de custo e categorias"
        description="Gestão estrutural das classificações financeiras por unidade organizacional e plano de contas."
        action={
          data.canManageAccounts && (
            <Button onClick={onOpenCategoryModal}>
              <Plus size={16} /> Nova categoria
            </Button>
          )
        }
      />

      <section className="metrics fin-kpi-grid" aria-label="Resumo estrutural">
        <div className="panel metric fin-kpi-card fin-kpi-net-positive">
          <span className="metric-label">Categorias ativas</span>
          <strong>{activeCategories.length}</strong>
          <div className="metric-note">
            <span>
              {activeCategories.filter(item => item.kind === 'income').length} receita(s) ·{' '}
              {activeCategories.filter(item => item.kind === 'expense').length} despesa(s)
            </span>
          </div>
        </div>
        <div className="panel metric fin-kpi-card">
          <span className="metric-label">Centros de custo mapeados</span>
          <strong>{metrics.unitSummaries.length}</strong>
          <div className="metric-note"><span>Unidades com alçada financeira</span></div>
        </div>
        <div className="panel metric fin-kpi-card fin-kpi-payable">
          <span className="metric-label">Volume alocado em despesas</span>
          <strong className="fin-val-out">{brl(totalExpensesAllocated)}</strong>
          <div className="metric-note"><span>Títulos não cancelados</span></div>
        </div>
        <div className="panel metric fin-kpi-card fin-kpi-receivable">
          <span className="metric-label">Volume alocado em receitas</span>
          <strong className="fin-val-in">{brl(totalIncomeAllocated)}</strong>
          <div className="metric-note"><span>Títulos não cancelados</span></div>
        </div>
      </section>

      <section className="panel" aria-label="Centros de custo">
        <div className="panel-heading">
          <div>
            <h2>Centros de custo e unidades</h2>
            <p>Unidades organizacionais utilizadas para rateio, aprovação e controle por setor</p>
          </div>
          {can('organization', 'read') && <LinkButton to="/organizacao">Gerenciar estrutura</LinkButton>}
        </div>

        {metrics.unitSummaries.length > 0 ? (
          <div className="fin-bank-grid">
            {metrics.unitSummaries.map(unit => (
              <div key={unit.unitId} className="fin-bank-card">
                <div className="fin-queue-title-row">
                  <Building2 size={16} aria-hidden="true" />
                  <strong>{unit.unitName}</strong>
                </div>
                <small>{unit.titleCount} título(s) vinculado(s)</small>
                <div className="fin-unit-amounts">
                  <span className="fin-val-in">Receber: {brl(unit.openReceivable)}</span>
                  <span className="fin-val-out">Pagar: {brl(unit.openPayable)}</span>
                </div>
                {unit.overdueCount > 0 && <Badge tone="danger">{unit.overdueCount} vencida(s)</Badge>}
                <Link
                  className="text-link"
                  to={`/setores/financeiro?operacao=todos-os-lancamentos&unidade=${encodeURIComponent(unit.unitId)}`}
                >
                  Ver lançamentos do centro
                </Link>
              </div>
            ))}
          </div>
        ) : (
          <Empty title="Nenhum centro de custo" description="As unidades ativas aparecem aqui." />
        )}
      </section>

      <section className="panel" aria-label="Plano de categorias financeiras">
        <div className="panel-heading">
          <div>
            <h2>Plano de categorias</h2>
            <p>Classificação contábil de entradas e saídas aplicada nos lançamentos</p>
          </div>
          <div className="tabs" role="group" aria-label="Filtrar natureza da categoria">
            <button type="button" aria-pressed={kindFilter === 'all'} onClick={() => setKindFilter('all')}>
              Todas
            </button>
            <button type="button" aria-pressed={kindFilter === 'expense'} onClick={() => setKindFilter('expense')}>
              Despesas (Saídas)
            </button>
            <button type="button" aria-pressed={kindFilter === 'income'} onClick={() => setKindFilter('income')}>
              Receitas (Entradas)
            </button>
          </div>
        </div>

        {filteredCategories.length > 0 ? (
          <>
            <div className="fin-table-desktop">
              <table className="fin-table">
                <thead>
                  <tr>
                    <th scope="col">Código</th>
                    <th scope="col">Categoria</th>
                    <th scope="col">Natureza</th>
                    <th scope="col">Situação</th>
                    <th scope="col">Lançamentos</th>
                    <th scope="col" className="fin-col-actions">Volume total</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCategories.map(category => (
                    <tr key={category.categoryId} className="fin-table-row">
                      <td><strong>{category.code}</strong></td>
                      <td>
                        <div className="fin-queue-title-row">
                          <Tags size={14} aria-hidden="true" />
                          <span>{category.name}</span>
                        </div>
                      </td>
                      <td>
                        <Badge tone={category.kind === 'income' ? 'green' : 'amber'}>
                          {category.kind === 'income' ? 'Receita (Entrada)' : 'Despesa (Saída)'}
                        </Badge>
                      </td>
                      <td>
                        <Badge tone={category.active ? 'green' : 'neutral'}>
                          {category.active ? 'Ativa' : 'Inativa'}
                        </Badge>
                      </td>
                      <td>{category.titleCount} título(s)</td>
                      <td className="fin-col-actions fin-amount-cell">
                        <strong>{brl(category.totalAmount)}</strong>
                        {category.openAmount > 0 && <small>Em aberto: {brl(category.openAmount)}</small>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="fin-cards-mobile" role="list">
              {filteredCategories.map(category => (
                <article key={category.categoryId} role="listitem" className="fin-compact-card">
                  <div className="fin-compact-card-head">
                    <div className="fin-title-meta">
                      <strong>{category.code} · {category.name}</strong>
                      <small>{category.titleCount} título(s)</small>
                    </div>
                    <Badge tone={category.kind === 'income' ? 'green' : 'amber'}>
                      {category.kind === 'income' ? 'Receita' : 'Despesa'}
                    </Badge>
                  </div>
                  <div className="fin-compact-card-foot">
                    <span className="muted">Em aberto: {brl(category.openAmount)}</span>
                    <strong>{brl(category.totalAmount)}</strong>
                  </div>
                </article>
              ))}
            </div>
          </>
        ) : (
          <Empty title="Nenhuma categoria encontrada" description="Cadastre categorias para classificar seus títulos." />
        )}
      </section>
    </div>
  )
}
