import { ArrowUpRight, Pencil, Search, UsersRound } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api, useWorkspaceMutation } from '../../api/client'
import { useApp } from '../../app/context'
import { projectPath, projectsPath } from '../../app/navigation'
import { projectHoursBook } from '../../domain/books'
import type { OrgUnit, ProjectTask, TaskStatus } from '../../domain/model'
import { projectTarget, projectTaskResource, taskStatuses } from '../../domain/projects'
import { canReadProjectBook } from '../../domain/work-records'
import { Badge, Empty, ErrorText, IconButton, normalize, Notice, PageHeading } from '../../ui/components'
import { Select } from '../../ui/Select'
import { ProjectEditor, TaskEditor } from './ProjectForms'
import { portfolioRoute, portfolioStatuses, shortProjectDate, type PortfolioProject } from './portfolioModel'

function usePeopleNames() {
  const { state } = useApp()
  return new Map(state.users.map(user => [user.id, user.name]))
}

export function CrossProjectTasks({ rows }: { rows: PortfolioProject[] }) {
  const { state, can } = useApp()
  const names = usePeopleNames()
  const [projectId, setProjectId] = useState('')
  const [status, setStatus] = useState('')
  const [owner, setOwner] = useState('')
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<{ project: OrgUnit; task: ProjectTask }>()
  const [notice, setNotice] = useState('')
  const move = useWorkspaceMutation(({ task, next }: { task: ProjectTask; next: TaskStatus }) => api.moveProjectTask(task.projectId, task.id, next))
  const tasks = rows.flatMap(({ project, tasks }) => tasks.map(task => ({ project, task })))
  const owners = [...new Set(tasks.map(({ task }) => task.assigneeId))]
  const visible = tasks.filter(({ project, task }) => (!projectId || project.id === projectId) &&
    (!status || task.status === status) && (!owner || (task.assigneeId || 'unassigned') === owner) &&
    normalize(`${task.title} ${project.name} ${project.code} ${names.get(task.assigneeId) ?? ''}`).includes(normalize(query)))
  const hoursProjects = new Set(state.projectHoursTaskLinks ? rows.filter(row =>
    canReadProjectBook(state, can, row.project.id, projectHoursBook)).map(row => row.project.id) : [])

  return <section className="page-stack portfolio-page">
    <PageHeading title="Tarefas e entregas" description="Acompanhe as tarefas dos projetos e gerencie seus responsáveis e prazos." />
    {notice && <Notice>{notice}</Notice>}
    <ErrorText error={move.error} />
    <div className="portfolio-toolbar portfolio-tasks-toolbar">
      <label className="filter-search portfolio-search"><Search size={17} aria-hidden="true" />
        <input type="search" aria-label="Buscar tarefas" placeholder="Buscar tarefa, projeto ou responsável…" value={query} onChange={event => setQuery(event.target.value)} />
      </label>
      <Select
        className="select-compact"
        aria-label="Filtrar tarefas por projeto"
        value={projectId}
        onValueChange={setProjectId}
        searchable
        options={[
          { value: '', label: 'Todos os projetos' },
          ...rows.filter(row => row.canReadTasks).map(({ project }) => ({ value: project.id, label: project.name })),
        ]} />
      <Select
        className="select-compact"
        aria-label="Filtrar tarefas por status"
        value={status}
        onValueChange={setStatus}
        searchable
        options={[
          { value: '', label: 'Todos os status' },
          ...Object.entries(taskStatuses).map(([value, label]) => ({ value, label })),
        ]} />
      <Select
        className="select-compact"
        aria-label="Filtrar tarefas por responsável"
        value={owner}
        onValueChange={setOwner}
        searchable
        options={[
          { value: '', label: 'Todos os responsáveis' },
          ...owners.map(id => ({ value: id || 'unassigned', label: names.get(id) ?? 'Sem responsável' })),
        ]} />
    </div>
    {visible.length ? <div className="panel portfolio-table-wrap">
      <table className="portfolio-table portfolio-task-table" role="table" aria-label="Tarefas e entregas dos projetos">
        <thead role="rowgroup"><tr role="row">{['Tarefa e projeto', 'Responsável', 'Prazo', 'Status', 'Ações'].map(label =>
          <th role="columnheader" scope="col" key={label}>{label}</th>)}</tr></thead>
        <tbody role="rowgroup">{visible.map(({ project, task }) => {
          const editable = project.active && can(projectTaskResource, 'update', projectTarget(state, project.id, task.assigneeId))
          return <tr role="row" key={task.id}>
            <td role="cell"><strong>{task.title}</strong><Link className="portfolio-table-link" to={projectPath(project.id)}>{project.name}</Link></td>
            <td role="cell" data-label="Responsável">{names.get(task.assigneeId) ?? 'Sem responsável'}</td>
            <td role="cell" data-label="Prazo">{task.dueOn ? <time dateTime={task.dueOn}>{shortProjectDate(task.dueOn)}</time> : 'A definir'}</td>
            <td role="cell" data-label="Status">{editable ? <Select
              className="select-compact"
              aria-label={`Situação de ${task.title}`}
              value={task.status}
              disabled={move.isPending}
              onValueChange={nextValue => { setNotice(''); move.mutate({ task, next: nextValue as TaskStatus }, { onSuccess: () => setNotice('Situação da tarefa atualizada.') }) }}
              options={Object.entries(taskStatuses).map(([value, label]) => ({ value, label }))} /> : <Badge tone={task.status === 'done' ? 'green' : 'neutral'}>{taskStatuses[task.status]}</Badge>}</td>
            <td role="cell" className="portfolio-task-actions">
              {editable && <IconButton label={`Editar tarefa ${task.title}`} onClick={() => setEditing({ project, task })}><Pencil size={15} /></IconButton>}
              {hoursProjects.has(project.id) && <Link className="portfolio-table-link" to={portfolioRoute('horas', { projeto: project.id, tarefa: task.id })}>Horas</Link>}
            </td>
          </tr>
        })}</tbody>
      </table>
    </div> : <section className="panel"><Empty title="Nenhuma tarefa encontrada" description="As tarefas vinculadas aos projetos aparecem conforme o escopo de consulta da sua conta." /></section>}
    {editing && <TaskEditor project={editing.project} task={editing.task} onClose={() => setEditing(undefined)}
      onSaved={() => { setEditing(undefined); setNotice('Tarefa atualizada.') }} />}
  </section>
}

export function SquadAllocation({ rows }: { rows: PortfolioProject[] }) {
  const { can, state } = useApp()
  const names = usePeopleNames()
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<OrgUnit>()
  const [saved, setSaved] = useState(false)
  const areas = new Map<string, PortfolioProject[]>()
  for (const row of rows) {
    const id = row.team?.id ?? ''
    const projects = areas.get(id) ?? []
    projects.push(row)
    areas.set(id, projects)
  }
  const squads = [...areas.entries()].filter(([, projects]) =>
    normalize(`${projects[0].team?.name ?? 'Sem squad ou área'} ${projects.map(row => `${row.project.name} ${row.project.code}`).join(' ')}`).includes(normalize(query)))
    .sort((left, right) => (left[1][0].team?.name ?? '').localeCompare(right[1][0].team?.name ?? '', 'pt-BR'))

  return <section className="page-stack portfolio-page">
    <PageHeading title="Squads e alocação" description="Veja os projetos e responsáveis por equipe ou área e ajuste a alocação quando necessário." />
    {saved && <Notice>Alocação do projeto atualizada.</Notice>}
    <label className="filter-search portfolio-search"><Search size={17} aria-hidden="true" />
      <input type="search" aria-label="Buscar squads e áreas" placeholder="Buscar squad, área ou projeto…" value={query} onChange={event => setQuery(event.target.value)} />
    </label>
    {squads.length ? <div className="portfolio-squads">{squads.map(([id, projects]) => {
      const open = projects.filter(row => row.open).length
      return <section className="panel portfolio-overview-panel" key={id}>
        <header className="portfolio-squad-heading"><span className="tile-icon tile-blue"><UsersRound size={18} aria-hidden="true" /></span>
          <div><h2>{projects[0].team?.name ?? 'Sem squad ou área'}</h2><p className="muted">{open} em aberto · {projects.length} no total</p></div>
          {id && <Link className="text-link" to={`${projectsPath}?${new URLSearchParams({ area: id })}`}>Ver portfólio <ArrowUpRight size={14} aria-hidden="true" /></Link>}
        </header>
        <ul className="portfolio-squad-projects">{projects.map(row => <li key={row.project.id}>
          <div><Link className="project-card-link" to={projectPath(row.project.id)}><span>{row.project.name}</span><ArrowUpRight size={14} aria-hidden="true" /></Link>
            <small className="muted">{names.get(row.plan?.ownerId ?? '') ?? 'Sem responsável'}</small></div>
          <Badge tone={row.status === 'done' ? 'green' : 'neutral'}>{portfolioStatuses[row.status]}</Badge>
          {row.project.active && can('projetos', 'update', projectTarget(state, row.project.id)) &&
            <IconButton label={`Realocar ${row.project.name}`} onClick={() => { setSaved(false); setEditing(row.project) }}><Pencil size={15} aria-hidden="true" /></IconButton>}
        </li>)}</ul>
      </section>
    })}</div> : <section className="panel"><Empty title="Nenhuma equipe encontrada" description="As equipes aparecem conforme os projetos visíveis para sua conta." /></section>}
    {editing && <ProjectEditor project={editing} onClose={() => setEditing(undefined)} onSaved={() => { setEditing(undefined); setSaved(true) }} />}
  </section>
}
