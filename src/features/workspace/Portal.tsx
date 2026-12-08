import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { MyVacations } from '../people/PeoplePage'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../../app/context'
import { areaPath, projectPath } from '../../app/navigation'
import { activeDate } from '../../domain/access'
import type { ProjectTask } from '../../domain/model'
import { projectTarget, projectTaskResource, taskStatuses } from '../../domain/projects'
import { canReadWorkRecord } from '../../domain/work-records'
import { Badge, Empty, IconButton, LinkButton, PageHeading } from '../../ui/components'
import { dateLabel } from '../records/Records'

function useVisibleTasks() {
  const { state, can, links, mode } = useApp()
  const projects = new Map(state.org.filter(unit => unit.type === 'project' && unit.active).map(project => [project.id, project]))
  const canSeeProjects = mode === 'pilot' ? links.some(link => link.id === 'projetos') : can('projetos', 'read')
  const tasks = state.settings.enabledAreas.includes('projetos') && canSeeProjects
    ? state.projectTasks.filter(task => projects.has(task.projectId) && can(projectTaskResource, 'read', projectTarget(state, task.projectId, task.assigneeId)))
    : []
  return { projects, tasks }
}

function TaskList({ tasks, today }: { tasks: ProjectTask[]; today: string }) {
  const { state } = useApp()
  if (!tasks.length) return <Empty title="Nenhuma tarefa no recorte" description="As atividades visíveis aparecem aqui." />
  return <div className="shortcut-list portal-task-list">{tasks.map(task => <Link key={task.id} to={projectPath(task.projectId)}>
    <span className="tile-icon tile-blue"><CalendarDays size={17} /></span><span><strong>{task.title}</strong>
      <small>{state.org.find(unit => unit.id === task.projectId)?.name ?? 'Projeto'} · {dateLabel(task.dueOn)}</small></span>
    <Badge tone={task.status === 'done' ? 'green' : 'blue'}>
      {task.status !== 'done' && task.dueOn && task.dueOn < today ? 'Prazo vencido' : taskStatuses[task.status]}
    </Badge>
  </Link>)}</div>
}

export function Portal() {
  const { state, user, can, links, mode } = useApp()
  const { tasks } = useVisibleTasks()
  const today = activeDate(state.settings.timeZone)
  const myTasks = tasks.filter(task => task.assigneeId === user.id && task.status !== 'done')
  const announcements = state.workRecords.filter(row => row.book === 'conhecimento' && row.status === 'tracking' && canReadWorkRecord(state, can, row, mode))
  const documents = state.workRecords.filter(row => row.book === 'documentos' && row.status === 'tracking' && canReadWorkRecord(state, can, row, mode))
  const ownRequests = links.some(link => link.id === 'solicitacoes') ? state.approvals.filter(item => item.ownerId === user.id) : []
  const hasLink = (id: string) => links.some(link => link.id === id)
  return <div className="page-stack">
    <PageHeading title="Portal do colaborador" description={`Olá, ${user.name.split(' ')[0]}. Consulte suas atividades e os avisos publicados.`} />
    {mode === 'pilot' && <MyVacations />}
    <div className="dashboard-grid">
      <section className="panel">
        <div className="panel-heading"><div><h2>Minhas tarefas</h2><p>{myTasks.length} em aberto</p></div>{hasLink('tarefas') && <LinkButton to={areaPath('tarefas')}>Ver calendário</LinkButton>}</div>
        <TaskList tasks={myTasks} today={today} />
      </section>
      <section className="panel">
        <div className="panel-heading"><div><h2>Minhas solicitações</h2><p>{ownRequests.filter(item => item.status === 'pending').length} aguardando análise</p></div></div>
        {hasLink('solicitacoes') ? <div className="panel-bottom"><LinkButton to={areaPath('solicitacoes')}>Acompanhar solicitações</LinkButton></div> :
          <Empty title="Solicitações indisponíveis" description="A disponibilidade depende das permissões da conta." />}
      </section>
    </div>
    <div className="dashboard-grid">
      <section className="panel">
        <div className="panel-heading"><div><h2>Comunicados</h2><p>Avisos publicados para sua conta</p></div></div>
        {announcements.length ? <ul className="portal-items">{announcements.slice(0, 4).map(row => <li key={row.id}>
          <strong>{row.title}</strong><p>{row.detail}</p>
        </li>)}</ul> : <Empty title="Sem comunicados" description="Os avisos publicados aparecem aqui." />}
        {hasLink('conhecimento') && <div className="panel-bottom"><LinkButton to={areaPath('conhecimento')}>Ver central de comunicados</LinkButton></div>}
      </section>
      <section className="panel">
        <div className="panel-heading"><div><h2>Documentos publicados</h2><p>Guias, modelos e políticas</p></div></div>
        {documents.length ? <ul className="portal-items">{documents.slice(0, 4).map(row => <li key={row.id}><strong>{row.title}</strong></li>)}</ul> :
          <Empty title="Sem documentos publicados" description="Os documentos disponíveis aparecem aqui." />}
        {hasLink('documentos') && <div className="panel-bottom"><LinkButton to={areaPath('documentos')}>Abrir documentos</LinkButton></div>}
      </section>
    </div>
  </div>
}

const monthLabel = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const dayLabel = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeZone: 'UTC' })

export function TaskCalendar() {
  const { state, user } = useApp()
  const { projects, tasks } = useVisibleTasks()
  const today = activeDate(state.settings.timeZone)
  const [month, setMonth] = useState(() => new Date(`${today.slice(0, 7)}-01T00:00:00Z`))
  const [day, setDay] = useState(today)
  const [scope, setScope] = useState('mine')
  const [project, setProject] = useState('')
  const [status, setStatus] = useState('')
  const availableOwners = new Set(tasks.map(task => task.assigneeId))
  const shown = tasks.filter(task => (scope === 'all' || task.assigneeId === (scope === 'mine' ? user.id : scope)) &&
    (!project || task.projectId === project) && (!status || task.status === status ||
      (status === 'late' && task.status !== 'done' && task.dueOn && task.dueOn < today)))
  const year = month.getUTCFullYear()
  const monthNumber = month.getUTCMonth()
  const count = new Date(Date.UTC(year, monthNumber + 1, 0)).getUTCDate()
  const dayTasks = new Map<string, ProjectTask[]>()
  for (const task of shown) {
    const matching = dayTasks.get(task.dueOn)
    if (matching) matching.push(task)
    else dayTasks.set(task.dueOn, [task])
  }

  function changeMonth(delta: number) {
    const next = new Date(Date.UTC(year, monthNumber + delta, 1))
    setMonth(next)
    setDay(next.toISOString().slice(0, 10))
  }

  return <div className="page-stack">
    <PageHeading title="Tarefas e calendário" description="Consulte os prazos das tarefas disponíveis para sua conta." />
    <div className="filter-line">
      <select className="compact-select" aria-label="Escopo das tarefas" value={scope} onChange={event => setScope(event.target.value)}>
        <option value="mine">Minhas tarefas</option><option value="all">Todas as tarefas visíveis</option>
        {state.users.filter(person => person.id !== user.id && availableOwners.has(person.id)).map(person =>
          <option key={person.id} value={person.id}>{person.name}</option>)}
      </select>
      <select className="compact-select" aria-label="Filtrar por projeto" value={project} onChange={event => setProject(event.target.value)}>
        <option value="">Todos os projetos</option>{Array.from(projects.values()).map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
      </select>
      <select className="compact-select" aria-label="Filtrar tarefas por situação" value={status} onChange={event => setStatus(event.target.value)}>
        <option value="">Todas as situações</option><option value="late">Prazo vencido</option>
        {Object.entries(taskStatuses).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
      </select>
    </div>
    <div className="dashboard-grid">
      <section className="panel calendar-panel">
        <div className="panel-heading"><div><h2>{monthLabel.format(month)}</h2><p>Selecione uma data</p></div><div className="calendar-nav">
          <IconButton label="Mês anterior" onClick={() => changeMonth(-1)}><ChevronLeft size={18} /></IconButton>
          <IconButton label="Próximo mês" onClick={() => changeMonth(1)}><ChevronRight size={18} /></IconButton>
        </div></div>
        <div className="calendar-grid">
          {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map(label => <span key={label}>{label}</span>)}
          {Array.from({ length: month.getUTCDay() }, (_, index) => <span key={`empty-${index}`} />)}
          {Array.from({ length: count }, (_, index) => {
            const date = new Date(Date.UTC(year, monthNumber, index + 1))
            const key = date.toISOString().slice(0, 10)
            const items = dayTasks.get(key)?.length ?? 0
            return <button type="button" key={key} aria-pressed={key === day} aria-current={key === today ? 'date' : undefined} onClick={() => setDay(key)}
              aria-label={`${dayLabel.format(date)}, ${items} ${items === 1 ? 'tarefa' : 'tarefas'}`}>
              {index + 1}{items > 0 && <small>{items}</small>}
            </button>
          })}
        </div>
      </section>
      <section className="panel">
        <div className="panel-heading"><div><h2>Tarefas de {dateLabel(day)}</h2><p>{dayTasks.get(day)?.length ?? 0} no recorte</p></div></div>
        <TaskList tasks={dayTasks.get(day) ?? []} today={today} />
      </section>
    </div>
    <section className="panel">
      <div className="panel-heading"><div><h2>Tarefas sem prazo</h2><p>Atividades sem uma data de entrega cadastrada</p></div></div>
      <TaskList tasks={dayTasks.get('') ?? []} today={today} />
    </section>
  </div>
}
