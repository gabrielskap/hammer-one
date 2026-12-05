import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowDownRight, ArrowRight, ArrowUpRight, BriefcaseBusiness, Building2, ClipboardCheck, Layers3, ListChecks, Plus, ShieldCheck, UsersRound, Wallet } from 'lucide-react'
import { Link } from 'react-router-dom'
import { api } from '../../api/client'
import type { HammerApi } from '../../api/contract'
import { useApp } from '../../app/context'
import { projectPath, projectsPath } from '../../app/navigation'
import { financeSeries } from '../../domain/finance'
import { projectProgress, projectTarget, projectTaskResource } from '../../domain/projects'
import { requestTarget } from '../../domain/requests'
import { Badge, Button, ErrorText, LinkButton, Loading } from '../../ui/components'
import { icons } from '../../ui/icons'
import { ActivityList } from '../workspace/Activity'

type DashboardData = Awaited<ReturnType<HammerApi['getDashboard']>>
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
const exactMoney = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

function FinanceChart({ series, pilot }: { series: DashboardData['finance']; pilot: boolean }) {
  const [period, setPeriod] = useState(6)
  const [selected, setSelected] = useState<string>()
  const rows = series.slice(-period)
  const detail = rows.find(row => row.month === selected) ?? rows.at(-1)
  const peak = pilot ? Math.ceil(Math.max(0.3, ...rows.flatMap(row => [row.income, row.costs])) * 10 / 3) * 3 / 10 : 150
  const axis = [peak, peak * 2 / 3, peak / 3, 0]
  const income = pilot ? 'A receber' : 'Receitas'
  const costs = pilot ? 'A pagar' : 'Despesas'
  const currency = pilot ? exactMoney : money

  return <section className="panel chart-panel">
    <div className="panel-heading">
      <div><h2>Panorama financeiro</h2><p>{pilot ? 'Contas em aberto por mês de vencimento' : 'Receitas e despesas fictícias · 2026'}</p></div>
      <select className="compact-select" aria-label="Período do gráfico" value={period} onChange={event => { setPeriod(Number(event.target.value)); setSelected(undefined) }}>
        <option value={6}>6 meses</option><option value={12}>12 meses</option>
      </select>
    </div>
    <div className="chart-legend"><span><i />{income}</span><span><i />{costs}</span></div>
    <div className="plot" aria-label={pilot ? 'Contas abertas por vencimento' : 'Receitas e despesas por mês'}>
      <div className="axis" aria-hidden="true">{axis.map(value => <span key={value}>{value === 0 ? '0' :
        pilot ? money.format(value * 1000) : `${value} mil`}</span>)}</div>
      <div className="chart-body">
        <div className="gridlines" aria-hidden="true">{axis.map(value => <i key={value} />)}</div>
        {rows.map(row => <button className="bar-group" type="button" key={row.month} aria-pressed={row.month === detail?.month}
          aria-label={`${row.month}: ${income.toLowerCase()} ${currency.format(row.income * 1000)}, ${costs.toLowerCase()} ${currency.format(row.costs * 1000)}`}
          onClick={() => setSelected(row.month)}>
          <span className="bars" aria-hidden="true"><i style={{ height: `${row.income / peak * 100}%` }} /><i style={{ height: `${row.costs / peak * 100}%` }} /></span>
          <span className="month">{row.month}</span>
        </button>)}
      </div>
    </div>
    {detail && <div className="chart-detail" aria-live="polite"><strong>{detail.month}</strong><span>{income} {currency.format(detail.income * 1000)}</span><span>{costs} {currency.format(detail.costs * 1000)}</span></div>}
  </section>
}

export function Dashboard() {
  const { user, state, links, can, mode } = useApp()
  const pilot = mode === 'pilot'
  const financeVisible = links.some(link => link.id === 'financeiro')
  const approvalsVisible = links.some(link => link.id === 'approvals')
  const projectsVisible = links.some(link => link.id === 'projetos')
  const { data, isPending, error, refetch } = useQuery({ queryKey: ['dashboard'], queryFn: api.getDashboard, enabled: !pilot && financeVisible, networkMode: 'always' })
  const finance = pilot && financeVisible ? financeSeries(state) : data?.finance
  const approvalCount = state.approvals.filter(item => item.status === 'pending' && (!pilot || can('approvals', 'read', requestTarget(state, item)))).length
  const activeUsers = state.users.filter(item => item.active).length
  const activeProjects = projectsVisible ? state.org.filter(unit => unit.type === 'project' && unit.active) : []
  const activeProjectIds = new Set(activeProjects.map(project => project.id))
  const readableTasks = state.projectTasks.filter(task => activeProjectIds.has(task.projectId) &&
    can(projectTaskResource, 'read', projectTarget(state, task.projectId, task.assigneeId)))
  const canReadAllTasks = can(projectTaskResource, 'read')
  const tasksVisible = projectsVisible && (canReadAllTasks || readableTasks.length > 0)
  const progress = projectProgress(readableTasks)
  const readableProjectIds = new Set(readableTasks.map(task => task.projectId))
  const projectProgressRows = activeProjects
    .filter(project => canReadAllTasks || readableProjectIds.has(project.id))
    .slice(-4).reverse().map(project => ({
      project,
      progress: projectProgress(readableTasks.filter(task => task.projectId === project.id)),
    }))
  const shortcuts = [
    { label: 'Gerenciar usuários', detail: 'Cadastros e acessos', path: '/usuarios', id: 'users', Icon: UsersRound, color: 'mint' },
    { label: 'Perfis e permissões', detail: 'Regras e escopos', path: '/perfis', id: 'profiles', Icon: ShieldCheck, color: 'blue' },
    { label: 'Estrutura organizacional', detail: 'Unidades, equipes e cargos', path: '/organizacao', id: 'organization', Icon: Building2, color: 'mint' },
    { label: 'Central de aprovações', detail: 'Análise de solicitações', path: '/aprovacoes', id: 'approvals', Icon: ClipboardCheck, color: 'blue' },
  ].filter(item => links.some(link => link.id === item.id))
  const last = finance?.at(-1)
  const prior = finance?.at(-2)
  const trend = last && prior?.income ? (last.income / prior.income - 1) : undefined
  const percent = trend === undefined ? '' : new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' }).format(trend)
  const cards = [
    { show: financeVisible && last, label: pilot ? 'Contas a receber' : 'Receitas demo', value: last ? (pilot ? exactMoney : money).format(last.income * 1000) : '',
      note: pilot ? `Em aberto · ${last?.month ?? ''}` : 'vs. mês anterior', trend: percent, up: (trend ?? 0) >= 0, icon: Wallet, color: 'mint', path: '/modulos/financeiro' },
    { show: projectsVisible, label: 'Projetos ativos', value: activeProjects.length, note: 'Da estrutura organizacional', icon: BriefcaseBusiness, color: 'blue', path: projectsPath },
    { show: tasksVisible, label: 'Tarefas de projetos concluídas', value: `${progress.done} de ${progress.total}`, note: 'Nos projetos ativos', icon: ListChecks, color: 'mint', path: projectsPath },
    { show: can('users', 'read'), label: 'Usuários ativos', value: activeUsers, note: `${state.users.length} cadastrados`, icon: UsersRound, color: 'mint', path: '/usuarios' },
    { show: approvalsVisible, label: 'Aprovações pendentes', value: approvalCount, note: 'Solicitações para análise', icon: ClipboardCheck, color: 'blue', path: '/aprovacoes' },
  ].filter(item => item.show)
  const operational = links.filter(link => link.path.startsWith('/modulos/'))
  const highlights = ['solicitacoes', 'importacoes', 'relatorios', 'projetos'].map(id => operational.find(item => item.id === id)).filter(item => item !== undefined)

  return <div className="dashboard page-stack">
    <header className="dashboard-heading">
      <div><h1>Visão geral</h1><p>Acompanhe os indicadores e acesse as áreas do workspace.</p></div>
      <Badge tone="green">{mode === 'pilot' ? 'Piloto com API' : 'Ambiente demo'}</Badge>
    </header>
    <section className="welcome">
      <div className="welcome-art" aria-hidden="true"><i /><i /><i /><i /><i /></div>
      <div className="welcome-content">
        <h2>Olá, {user.name.split(' ')[0]}.</h2>
        <p>Bem-vindo ao {state.settings.workspaceName}. Explore os módulos e gerencie a estrutura corporativa em um único lugar.</p>
        <Link to="/modulos" className="welcome-link">Explorar módulos <ArrowRight size={16} /></Link>
      </div>
    </section>
    {error && <div className="panel p-4"><ErrorText error={error} /><Button variant="outline" onClick={() => void refetch()}>Tentar novamente</Button></div>}
    {cards.length > 0 && <section className="metrics" aria-label="Indicadores">
      {cards.map(card => <Link to={card.path} className="panel metric" key={card.label}>
        <div className="metric-top"><span className={`tile-icon tile-${card.color}`}><card.icon size={19} /></span><ArrowUpRight size={16} className="metric-arrow" /></div>
        <span className="metric-label">{card.label}</span>
        <strong>{card.value}</strong>
        <div className="metric-note">{card.trend && <span className="trend">{card.up ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}{card.trend}</span>}{card.note}</div>
      </Link>)}
    </section>}
    {(financeVisible || shortcuts.length > 0) && <div className={`dashboard-grid ${!financeVisible || !shortcuts.length ? 'dashboard-grid-single' : ''}`}>
      {financeVisible && finance && <FinanceChart series={finance} pilot={pilot} />}
      {financeVisible && !pilot && isPending && <section className="panel"><Loading /></section>}
      {shortcuts.length > 0 && <section className="panel shortcuts-panel">
        <div className="panel-heading"><div><h2>Acessos rápidos</h2><p>Páginas disponíveis para sua conta</p></div></div>
        <div className="shortcut-list">{shortcuts.map(({ label, detail, path, Icon, color }) => <Link to={path} key={path}>
          <span className={`tile-icon tile-${color}`}><Icon size={17} /></span><span><strong>{label}</strong><small>{detail}</small></span><ArrowRight size={16} />
        </Link>)}</div>
      </section>}
    </div>}
    {projectProgressRows.length > 0 && <section className="panel">
      <div className="panel-heading">
        <div><h2>Progresso dos projetos</h2><p>Com base nas tarefas disponíveis para sua conta</p></div>
        <LinkButton to={projectsPath}>Ver projetos</LinkButton>
      </div>
      <ul className="project-dashboard-list">{projectProgressRows.map(({ project, progress: row }) => <li key={project.id}>
        <Link to={projectPath(project.id)}>
          <span><strong>{project.name}</strong><small>{row.total ? `${row.done} de ${row.total} tarefas concluídas` : 'Sem tarefas cadastradas'}</small></span>
          <progress className="progress-track" value={row.done} max={row.total || 1} aria-label={`Progresso de ${project.name}`} />
          <strong>{row.percent}%</strong>
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </li>)}</ul>
    </section>}
    {(can('audit', 'read') || highlights.length > 0) && <div className={`dashboard-grid ${!can('audit', 'read') || !highlights.length ? 'dashboard-grid-single' : ''}`}>
      {can('audit', 'read') && <section className="panel">
        <div className="panel-heading"><div><h2>Atividade recente</h2><p>{mode === 'pilot' ? 'Alterações registradas no servidor' : 'Alterações registradas no ambiente demo'}</p></div><LinkButton to="/auditoria">Ver histórico</LinkButton></div>
        <ActivityList events={state.activity.slice(0, 4)} timeZone={state.settings.timeZone} />
      </section>}
      {highlights.length > 0 && <section className="panel shortcuts-panel">
        <div className="panel-heading"><div><h2>Módulos em destaque</h2></div><Layers3 className="muted" size={19} /></div>
        <div className="shortcut-list">{highlights.map(item => { const Icon = icons[item.icon]; return <Link to={item.path} key={item.id}>
          <span className="tile-icon tile-mint"><Icon size={17} /></span><span><strong>{item.name}</strong></span><ArrowRight size={16} />
        </Link> })}</div>
        <div className="panel-bottom"><Link className="text-link" to="/modulos"><Plus size={15} /> Ver catálogo de módulos</Link></div>
      </section>}
    </div>}
  </div>
}
