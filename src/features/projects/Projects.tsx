import { ArrowUpRight, BriefcaseBusiness, ListChecks, Pencil, Plus, Search } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, useDemoMutation } from '../../api/client'
import { useApp } from '../../app/context'
import { projectPath, projectsPath } from '../../app/navigation'
import { orgAttributes } from '../../domain/access'
import { bookDefinition, type BookId } from '../../domain/books'
import { parentTypes } from '../../domain/model'
import type { OrgUnit, ProjectTask, TaskStatus } from '../../domain/model'
import { draftProjectTarget, projectProgress, projectTarget, projectTaskResource, taskStatuses } from '../../domain/projects'
import { canReadProjectBook } from '../../domain/work-records'
import { Badge, Button, Empty, ErrorText, Field, IconButton, LinkButton, normalize, Notice, PageHeading } from '../../ui/components'
import { ProjectEditor, TaskEditor } from './ProjectForms'
import { ProjectFinance } from './ProjectFinance'
import { ProjectRecords, Records } from '../records/Records'
import './projects.css'

const dateFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'UTC' })
const columns = Object.keys(taskStatuses) as TaskStatus[]
const columnNames = { ...taskStatuses, done: 'Concluídas' }
const projectStatuses = { planned: 'A iniciar', inProgress: 'Em andamento', done: 'Concluído' } as const

function showDate(value?: string) {
  return value ? <time dateTime={value}>{dateFormat.format(new Date(value))}</time> : 'A definir'
}

function useProjectTasks(project: OrgUnit) {
  const { state, can } = useApp()
  const tasks = state.projectTasks.filter(task => task.projectId === project.id &&
    can(projectTaskResource, 'read', projectTarget(state, project.id, task.assigneeId)))
  return {
    tasks,
    canReadTasks: tasks.length > 0 || can(projectTaskResource, 'read', projectTarget(state, project.id, '')),
  }
}

function ProjectCard({ project }: { project: OrgUnit }) {
  const { state } = useApp()
  const { tasks, canReadTasks } = useProjectTasks(project)
  const plan = state.projectPlans.find(item => item.projectId === project.id)
  const unit = state.org.find(item => item.id === project.parentId)
  const progress = projectProgress(tasks)
  return <article className="panel project-card">
    <div className="project-card-top">
      <span className="tile-icon tile-blue"><BriefcaseBusiness size={19} /></span>
      <Badge tone={project.active && progress.status === 'done' ? 'green' : 'blue'}>
        {project.active ? canReadTasks ? projectStatuses[progress.status] : 'Ativo' : 'Arquivado'}
      </Badge>
    </div>
    <div>
      <span className="project-code">{project.code}</span>
      <h2><Link className="project-card-link" to={projectPath(project.id)}>{project.name}<ArrowUpRight size={15} aria-hidden="true" /></Link></h2>
      <p className="muted">{unit?.name ?? 'Sem unidade superior'}</p>
    </div>
    <div className="project-card-footer">
      <span>Entrega {showDate(plan?.dueOn)}</span>
      {canReadTasks && <strong>{progress.done} de {progress.total} concluídas</strong>}
    </div>
  </article>
}

function ProjectDirectory() {
  const { state, can, mode } = useApp()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('active')
  const [creating, setCreating] = useState(false)
  const [saved, setSaved] = useState(false)
  const possibleOwners = ['', ...state.users.filter(user => user.active).map(user => user.id)]
  const canCreate = state.org.some(unit => unit.active && parentTypes.project.includes(unit.type) && possibleOwners.some(owner => {
    const target = mode === 'pilot' ? draftProjectTarget('', unit.id, state.org, owner) : { ...orgAttributes(unit.id, state.org), owner: owner || undefined }
    return can('projetos', 'create', target) && (mode === 'demo' || can('projetos', 'read', target))
  }))
  const projects = state.org.filter(unit => unit.type === 'project')
  const visible = projects.filter(project => {
    const team = state.org.find(unit => unit.id === project.parentId)
    return (status === 'all' || project.active === (status === 'active')) &&
      normalize(`${project.name} ${project.code} ${team?.name ?? ''}`).includes(normalize(search))
  })

  return <div className="page-stack">
    <PageHeading title="Projetos e Operações" description="Organize as entregas do piloto e acompanhe o progresso das tarefas."
      action={canCreate && <Button onClick={() => { setCreating(true); setSaved(false) }}><Plus size={17} /> Novo projeto</Button>} />
    {saved && <Notice>Projeto cadastrado.</Notice>}
    <div className="filter-line">
      <label className="filter-search"><Search size={17} />
        <input type="search" value={search} onChange={event => setSearch(event.target.value)} aria-label="Buscar projetos" placeholder="Buscar por nome, código ou unidade…" />
      </label>
      <select className="compact-select" aria-label="Filtrar projetos por situação" value={status} onChange={event => setStatus(event.target.value)}>
        <option value="active">Projetos ativos</option><option value="archived">Arquivados</option><option value="all">Todos os projetos</option>
      </select>
    </div>
    {visible.length ? <div className="project-directory">{visible.map(project => <ProjectCard key={project.id} project={project} />)}</div> :
      <section className="panel"><Empty title="Nenhum projeto encontrado" description="Revise os filtros ou confira a estrutura organizacional." /></section>}
    {creating && <ProjectEditor onClose={() => setCreating(false)} onSaved={() => {
      setCreating(false)
      setSearch('')
      setStatus('active')
      setSaved(true)
    }} />}
  </div>
}

function TaskCard({ task, assignee, editable, changing, onEdit, onMove }: {
  task: ProjectTask; assignee?: string; editable: boolean; changing: boolean
  onEdit: () => void; onMove: (status: TaskStatus) => void
}) {
  return <article className="project-task">
    <div className="project-task-heading"><h4>{task.title}</h4>
      {editable && <IconButton label={`Editar tarefa ${task.title}`} onClick={onEdit} disabled={changing}><Pencil size={15} /></IconButton>}
    </div>
    {task.description && <p className="muted">{task.description}</p>}
    <dl className="project-task-meta"><div><dt>Responsável</dt><dd>{assignee ?? 'Sem responsável'}</dd></div>
      <div><dt>Prazo</dt><dd>{showDate(task.dueOn)}</dd></div></dl>
    {editable && <label className="project-task-status">
      <span>Situação</span>
      <select className="compact-select" aria-label={`Situação de ${task.title}`} value={task.status} disabled={changing}
        onChange={event => onMove(event.target.value as TaskStatus)}>
        {columns.map(column => <option value={column} key={column}>{taskStatuses[column]}</option>)}
      </select>
    </label>}
  </article>
}

function ProjectDetail({ project }: { project: OrgUnit }) {
  const { state, user, can, mode } = useApp()
  const { tasks, canReadTasks } = useProjectTasks(project)
  const [editingProject, setEditingProject] = useState(false)
  const [editingTask, setEditingTask] = useState<'new' | ProjectTask>()
  const [notice, setNotice] = useState('')
  const plan = state.projectPlans.find(item => item.projectId === project.id)
  const team = state.org.find(unit => unit.id === project.parentId)
  const owner = state.users.find(person => person.id === plan?.ownerId)
  const progress = projectProgress(tasks)
  const canEditProject = project.active && can('projetos', 'update', projectTarget(state, project.id))
  const canCreateTask = project.active && ['', ...state.users.filter(person => person.active).map(person => person.id)].some(id => {
    const target = projectTarget(state, project.id, id)
    return can(projectTaskResource, 'read', target) && can(projectTaskResource, 'create', target)
  })
  const movement = useDemoMutation((change: { taskId: string; status: TaskStatus }) =>
    api.moveProjectTask(user.id, project.id, change.taskId, change.status))

  async function move(taskId: string, status: TaskStatus) {
    setNotice('')
    try {
      await movement.mutateAsync({ taskId, status })
      setNotice('Situação da tarefa atualizada.')
    } catch { /* mutation state holds the error */ }
  }

  return <div className="page-stack">
    <LinkButton to={projectsPath} back>Todos os projetos</LinkButton>
    <PageHeading title={project.name} description={plan?.description || 'Acompanhe os dados e as tarefas do projeto.'}
      action={canEditProject && <Button variant="outline" onClick={() => { setEditingProject(true); setNotice('') }}><Pencil size={16} /> Editar projeto</Button>} />
    {notice && <Notice>{notice}</Notice>}
    <section className="panel project-overview" aria-labelledby="project-summary">
      <div className="panel-heading">
        <div><h2 id="project-summary">Dados do projeto</h2><p>{project.code}</p></div>
        <Badge tone={project.active && progress.status === 'done' ? 'green' : 'blue'}>
          {project.active ? canReadTasks ? projectStatuses[progress.status] : 'Ativo' : 'Arquivado'}
        </Badge>
      </div>
      <dl className="project-details">
        <div><dt>Equipe ou unidade</dt><dd>{team?.name ?? 'Sem unidade superior'}</dd></div>
        <div><dt>Responsável pelo projeto</dt><dd>{owner?.name ?? 'Sem responsável'}</dd></div>
        <div><dt>Data de início</dt><dd>{showDate(plan?.startsOn)}</dd></div>
        <div><dt>Data de entrega</dt><dd>{showDate(plan?.dueOn)}</dd></div>
      </dl>
      {canReadTasks && <div className="project-progress">
        <div><span>Progresso do projeto</span><strong>{progress.percent}%</strong></div>
        <progress className="progress-track" aria-label="Progresso do projeto" value={progress.done} max={progress.total || 1} />
        <small>{progress.done} de {progress.total} tarefas concluídas no seu escopo</small>
      </div>}
    </section>
    <section className="project-board" aria-labelledby="project-board-title">
      <header className="project-board-heading">
        <div><h2 id="project-board-title"><ListChecks size={21} /> Quadro de tarefas</h2><p className="muted">Acompanhe as etapas e os responsáveis pela execução.</p></div>
        {canCreateTask && <Button onClick={() => { setEditingTask('new'); setNotice(''); movement.reset() }}><Plus size={17} /> Nova tarefa</Button>}
      </header>
      <ErrorText error={movement.error} />
      {canReadTasks || canCreateTask ? <div className="project-columns">
        {columns.map(column => {
          const visibleTasks = tasks.filter(task => task.status === column)
          const titleId = `task-column-${column}`
          return <section className={`project-column project-column-${column}`} key={column} aria-labelledby={titleId}>
            <header><h3 id={titleId}>{columnNames[column]}</h3><span>{visibleTasks.length}</span></header>
            {visibleTasks.length ? <div className="project-column-tasks">
              {visibleTasks.map(task => <TaskCard key={task.id} task={task}
                assignee={state.users.find(person => person.id === task.assigneeId)?.name}
                editable={project.active && can(projectTaskResource, 'update', projectTarget(state, project.id, task.assigneeId))}
                changing={movement.isPending}
                onEdit={() => { setEditingTask(task); setNotice(''); movement.reset() }}
                onMove={status => void move(task.id, status)} />)}
            </div> : <p className="project-column-empty">Nenhuma tarefa nesta etapa.</p>}
          </section>
        })}
      </div> : <div className="panel"><Empty title="Nenhuma tarefa disponível" description="As tarefas aparecem conforme o escopo de consulta da conta." /></div>}
    </section>
    <ProjectRecords project={project} />
    {mode === 'pilot' && <ProjectFinance project={project} />}
    {editingProject && <ProjectEditor project={project} onClose={() => setEditingProject(false)} onSaved={() => {
      setEditingProject(false)
      setNotice('Projeto atualizado.')
    }} />}
    {editingTask && <TaskEditor project={project} task={editingTask === 'new' ? undefined : editingTask}
      onClose={() => setEditingTask(undefined)} onSaved={() => {
        setNotice(editingTask === 'new' ? 'Tarefa cadastrada.' : 'Tarefa atualizada.')
        setEditingTask(undefined)
      }} />}
  </div>
}

export function Projects() {
  const { state } = useApp()
  const [params] = useSearchParams()
  const id = params.get('projeto')
  if (!id) return <ProjectDirectory />
  const project = state.org.find(unit => unit.type === 'project' && unit.id === id)
  return project ? <ProjectDetail key={project.id} project={project} /> :
    <section className="panel"><Empty title="Projeto indisponível" description="Confira o endereço ou volte ao diretório." action={<LinkButton to={projectsPath} back>Todos os projetos</LinkButton>} /></section>
}

export function ProjectOperation({ book, title = bookDefinition(book).title }: { book: BookId; title?: string }) {
  const { state, can } = useApp()
  const [params, setParams] = useSearchParams()
  const projects = state.org.filter(unit => unit.type === 'project' && can('projetos', 'read', projectTarget(state, unit.id)) &&
    canReadProjectBook(state, can, unit.id, book))
  const project = projects.find(unit => unit.id === params.get('projeto'))

  return <div className="page-stack">
    <PageHeading title={title} description="Selecione o projeto que deseja consultar." />
    {projects.length > 0 ? <section className="panel project-operation-picker">
      <Field label="Projeto"><select value={project?.id ?? ''} onChange={event => {
        const next = new URLSearchParams(params)
        if (event.target.value) next.set('projeto', event.target.value)
        else next.delete('projeto')
        setParams(next)
      }}>
        <option value="">Selecione um projeto</option>
        {projects.map(unit => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
      </select></Field>
    </section> : <section className="panel"><Empty title="Nenhum projeto disponível" description="A operação exige acesso a um projeto e aos registros desse tipo." /></section>}
    {project && <Records key={`${book}:${project.id}`} book={book} project={project} title={project.name} embedded />}
  </div>
}
