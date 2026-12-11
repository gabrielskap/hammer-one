import { zodResolver } from '@hookform/resolvers/zod'
import { Archive, ArrowUpRight, Download, Pencil, Plus, Search } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { api, useWorkspaceMutation } from '../../api/client'
import { useApp } from '../../app/context'
import { bookArea, bookDefinition, bookResource, bookStatuses, numberLabels, projectBooks, projectHoursBook, recordStatuses } from '../../domain/books'
import type { BookId } from '../../domain/books'
import { hoursReviewLabel } from '../../domain/billing'
import { workRecordFields } from '../../domain/model'
import type { OrgUnit, WorkRecord, WorkRecordInput } from '../../domain/model'
import { hundredthsOfHour, projectHoursData, projectHoursInputSchema } from '../../domain/project-hours'
import { projectProgress, projectTarget, projectTaskResource } from '../../domain/projects'
import { canReadProjectBook, canReadWorkRecord, workRecordTarget } from '../../domain/work-records'
import { Badge, Button, ConfirmDialog, Empty, ErrorText, Field, FormFooter, IconButton, Modal, normalize, Notice, PageHeading } from '../../ui/components'
import { RecordAttachments } from './RecordAttachments'
import './records.css'

export const dateLabel = (value: string) => value ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'UTC' }).format(new Date(value)) : 'A definir'
const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const decimal = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })
const hoursFormFields = workRecordFields.superRefine((input, context) => {
  const result = projectHoursInputSchema.safeParse(projectHoursData(input))
  if (!result.success) for (const issue of result.error.issues) {
    context.addIssue({ code: 'custom', path: issue.path, message: issue.message })
  }
})

function displayNumber(record: WorkRecord) {
  const type = bookDefinition(record.book).number
  const value = Number(record.number)
  if (type === 'money') return currency.format(value)
  const amount = decimal.format(value)
  if (type === 'hours') return `${amount} h`
  if (type === 'percent') return `${amount}%`
  return amount
}

function RecordEditor({ book, projectId, kind, row, initialTaskId, onClose, onSaved }: {
  book: BookId; projectId: string; kind?: string; row?: WorkRecord; initialTaskId?: string; onClose: () => void; onSaved: () => void
}) {
  const { state, user, can } = useApp()
  const projectHours = book === projectHoursBook
  const taskOptions = projectHours && state.projectHoursTaskLinks && !row?.taskLinkRestricted ? state.projectTasks.filter(task =>
    task.projectId === projectId && can(projectTaskResource, 'read', projectTarget(state, projectId, task.assigneeId))) : []
  const definition = bookDefinition(book)
  const resource = bookResource(book)
  const allows = (ownerId: string) => {
    const target = workRecordTarget(state, { projectId, ownerId, scopeUnitId: row?.ownerId === ownerId ? row?.scopeUnitId : undefined })
    if (!can(bookArea(book), 'read', projectId ? projectTarget(state, projectId) : target)) return false
    return can(resource, 'read', target) && can(resource, row ? 'update' : 'create', target)
  }
  const owners = projectHours ? [] : state.users.filter(person => (person.active || person.id === row?.ownerId) && allows(person.id))
  const initialOwner = projectHours ? user.id : (owners.find(person => person.id === user.id) ?? owners[0])?.id ?? ''
  const { register, handleSubmit, formState: { errors } } = useForm<WorkRecordInput>({
    resolver: zodResolver(projectHours ? hoursFormFields : workRecordFields),
    defaultValues: row ?? {
      book, projectId, title: '', kind: kind ?? definition.kinds[0], ownerId: initialOwner,
      date: '', number: '', reference: '', status: projectHours ? 'tracking' : 'draft', detail: '',
      taskId: taskOptions.some(task => task.id === initialTaskId) ? initialTaskId : undefined,
    },
  })
  const mutation = useWorkspaceMutation((input: WorkRecordInput) => api.saveWorkRecord(input, row?.id, row?.updatedAt))
  const close = () => { if (!mutation.isPending) onClose() }

  async function save(input: WorkRecordInput) {
    try { await mutation.mutateAsync(input); onSaved() } catch { /* shown in the form */ }
  }

  const title = projectHours ? (row ? 'Editar apontamento' : 'Novo apontamento') : (row ? 'Editar registro' : 'Novo registro')
  return <Modal title={title} description={projectHours ? 'Informe a atividade, a data e o tempo dedicado ao projeto.' :
    definition.title} onClose={close}>
    <form className="form-body" noValidate onSubmit={handleSubmit(save)}>
      <Field label="Título" error={errors.title?.message}><input autoFocus maxLength={100} {...register('title')} /></Field>
      <div className="form-grid">
        <Field label="Tipo de registro" error={errors.kind?.message}><select {...register('kind')}>
          {(kind && !row ? [kind] : definition.kinds).map(value => <option key={value}>{value}</option>)}
        </select></Field>
        {!projectHours && <Field label="Situação"><select {...register('status')}>
          {recordStatuses.map(status => <option key={status} value={status}>{bookStatuses(book)[status]}</option>)}
        </select></Field>}
        {!projectHours && <Field label="Responsável"><select {...register('ownerId')}>
          {owners.map(owner => <option key={owner.id} value={owner.id}>{owner.name}</option>)}
        </select></Field>}
        <Field label={definition.date} error={errors.date?.message}><input type="date" {...register('date')} /></Field>
        {taskOptions.length > 0 && <Field label="Tarefa vinculada" error={errors.taskId?.message}>
          <select {...register('taskId')}><option value="">Sem tarefa vinculada</option>
            {taskOptions.map(task => <option key={task.id} value={task.id}>{task.title}</option>)}
          </select>
        </Field>}
        {definition.reference && <Field label={definition.reference} error={errors.reference?.message}><input maxLength={100} {...register('reference')} /></Field>}
        {definition.number && <Field label={numberLabels[definition.number]} error={errors.number?.message}>
          <input inputMode="decimal" placeholder="0,00" {...register('number')} />
        </Field>}
      </div>
      <Field label={definition.publication ? 'Conteúdo' : 'Observações'} error={errors.detail?.message}>
        <textarea rows={definition.publication ? 6 : 3} maxLength={6000} {...register('detail')} />
      </Field>
      <ErrorText error={mutation.error} />
      <FormFooter onClose={close} pending={mutation.isPending} submit={row ? 'Salvar alterações' : projectHours ? 'Registrar horas' : 'Cadastrar registro'} />
    </form>
  </Modal>
}

function downloadDocument(row: WorkRecord) {
  const file = new Blob([row.title, '\n\n', row.detail], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = `${normalize(row.title).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'documento'}.txt`
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function Records({ book, project, kind, title, embedded = false, initialTaskId = '' }: {
  book: BookId; project?: OrgUnit; kind?: string; title?: string; embedded?: boolean; initialTaskId?: string
}) {
  const { state, can, user } = useApp()
  const projectHours = book === projectHoursBook
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [taskFilter, setTaskFilter] = useState(initialTaskId)
  const [startsOn, setStartsOn] = useState('')
  const [endsOn, setEndsOn] = useState('')
  const [editing, setEditing] = useState<'new' | WorkRecord>()
  const [view, setView] = useState<WorkRecord>()
  const [archiving, setArchiving] = useState<WorkRecord>()
  const [saved, setSaved] = useState(false)
  const archive = useWorkspaceMutation((row: WorkRecord) => api.archiveWorkRecord(row))
  const projectId = project?.id ?? ''
  const definition = bookDefinition(book)
  const heading = title ?? definition.title
  const resource = bookResource(book)
  const statuses = bookStatuses(book)
  const projectTasks = projectHours && state.projectHoursTaskLinks ? state.projectTasks.filter(task =>
    task.projectId === projectId && can(projectTaskResource, 'read', projectTarget(state, projectId, task.assigneeId))) : []
  const taskNames = new Map(projectTasks.map(task => [task.id, task.title]))
  const selectedTask = taskNames.has(taskFilter) ? taskFilter : ''
  const rows = state.workRecords.filter(row => row.book === book && row.projectId === projectId && (!kind || row.kind === kind) &&
    canReadWorkRecord(state, can, row))
  const query = normalize(search)
  const results = rows.filter(row => (status === 'all' || row.status === status) &&
    (!startsOn || row.date >= startsOn) && (!endsOn || row.date <= endsOn) &&
    (!selectedTask || row.taskId === selectedTask) &&
    normalize(`${row.title} ${row.kind} ${row.reference} ${taskNames.get(row.taskId ?? '') ?? ''}`).includes(query))
  const activeOwners = state.users.filter(person => person.active).map(person => person.id)
  const possibleOwners = projectHours ? [user.id] : activeOwners
  const canCreate = (!project || project.active) && possibleOwners.some(ownerId => {
    const target = workRecordTarget(state, { projectId, ownerId })
    if (!can(bookArea(book), 'read', projectId ? projectTarget(state, projectId) : target)) return false
    return can(resource, 'read', target) && can(resource, 'create', target)
  })
  const activeProjects = new Set(state.org.filter(unit => unit.type === 'project' && unit.active).map(unit => unit.id))
  const tasks = book === 'relatorios.metas'
    ? state.projectTasks.filter(task => activeProjects.has(task.projectId) &&
      can(projectTaskResource, 'read', projectTarget(state, task.projectId, task.assigneeId))) : []
  const tasksPercent = tasks.length ? projectProgress(tasks).percent : undefined
  const openEditor = (row: 'new' | WorkRecord) => { setEditing(row); setSaved(false) }
  const createButton = canCreate && <Button onClick={() => openEditor('new')}><Plus size={16} /> {projectHours ? 'Lançar horas' : 'Novo registro'}</Button>
  const totalHours = projectHours ? results.reduce((total, row) => total + hundredthsOfHour(row.number), 0) : 0
  const description = kind ? 'Consulte os registros por situação ou cadastre um novo.' :
    projectHours ? 'Consulte as horas registradas neste projeto.' :
    definition.publication ? 'Gerencie o conteúdo publicado e seus rascunhos.' :
    book === 'financeiro' ? 'Consulte lançamentos, vencimentos e valores em aberto.' :
    'Consulte e edite os registros disponíveis para sua conta.'

  return <section className={`page-stack ${embedded ? 'record-embedded' : ''}`} aria-label={heading}>
    {embedded ? <div className="record-heading"><div><h2>{heading}</h2><p className="muted">{description}</p></div>{createButton}</div> :
      <PageHeading title={heading} description={description} action={createButton} />}
    {saved && <Notice>Registro salvo.</Notice>}
    <div className="filter-line">
      <label className="filter-search"><Search size={17} /><input type="search" aria-label={`Buscar em ${heading}`}
        placeholder="Buscar registros…" value={search} onChange={event => setSearch(event.target.value)} /></label>
      {!projectHours && <select className="compact-select" aria-label="Filtrar registros por situação" value={status} onChange={event => setStatus(event.target.value)}>
        <option value="all">Todas as situações</option>{recordStatuses.map(value => <option value={value} key={value}>{statuses[value]}</option>)}
      </select>}
      {projectTasks.length > 0 && <select className="compact-select" aria-label="Filtrar apontamentos por tarefa" value={selectedTask} onChange={event => setTaskFilter(event.target.value)}>
        <option value="">Todas as tarefas</option>{projectTasks.map(task => <option key={task.id} value={task.id}>{task.title}</option>)}
      </select>}
    </div>
    {projectHours && <>
      <div className="form-grid">
        <Field label="Apontamentos a partir de"><input type="date" max={endsOn || undefined} value={startsOn} onChange={event => setStartsOn(event.target.value)} /></Field>
        <Field label="Apontamentos até"><input type="date" min={startsOn || undefined} value={endsOn} onChange={event => setEndsOn(event.target.value)} /></Field>
      </div>
      <div className="panel record-total" aria-label="Total de horas"><span>Horas no recorte exibido</span>
        <strong>{decimal.format(totalHours / 100)} h</strong>
        <small>{results.length} {results.length === 1 ? 'apontamento' : 'apontamentos'}</small>
      </div>
    </>}
    {book === 'financeiro' && <div className="record-totals">
      {(kind ? [kind] : definition.kinds).map(value => <div className="panel record-total" key={value}><span>{value} · registros filtrados</span>
        <strong>{currency.format(results.filter(row => row.kind === value && row.status !== 'closed')
          .reduce((cents, row) => cents + Math.round(Number(row.number) * 100), 0) / 100)}</strong><small>Valor em aberto</small>
      </div>)}
    </div>}
    {results.length ? <div className="record-grid">
      {results.map(row => <article className="panel record-card" key={row.id}>
        <div><span className="muted">{row.kind}</span><Badge tone={row.status === 'tracking' ? 'green' : 'blue'}>
          {projectHours ? hoursReviewLabel[row.status] : statuses[row.status]}
        </Badge></div>
        <h3>{row.title}</h3>
        <p className="muted">{row.reference || state.users.find(owner => owner.id === row.ownerId)?.name || 'Sem responsável'}</p>
        {row.taskId && taskNames.has(row.taskId) && <p className="muted">Tarefa · {taskNames.get(row.taskId)}</p>}
        <div className="record-card-meta">
          <span>{definition.date} <strong>{dateLabel(row.date)}</strong></span>
          {definition.number && <strong>{displayNumber(row)}</strong>}
        </div>
        {row.book === 'relatorios.metas' && row.kind === 'Conclusão de tarefas' && <p className="muted">
          {tasksPercent === undefined ? 'Progresso indisponível para o recorte atual.' : `Atual ${tasksPercent}% · Meta ${displayNumber(row)}`}
        </p>}
        <div className="record-actions">
          <Button variant="outline" onClick={() => setView(row)}>Abrir <ArrowUpRight size={15} /></Button>
          {(!project || project.active) && can(resource, 'update', workRecordTarget(state, row)) && <>
            <IconButton label={`Editar ${row.title}`} onClick={() => openEditor(row)}><Pencil size={16} /></IconButton>
            <IconButton label={`Arquivar ${row.title}`} onClick={() => { archive.reset(); setArchiving(row) }}><Archive size={16} /></IconButton>
          </>}
        </div>
      </article>)}
    </div> : <div className="panel"><Empty title={projectHours ? 'Nenhum apontamento encontrado' : 'Nenhum registro encontrado'}
      description={projectHours ? 'Os apontamentos visíveis no período aparecem aqui.' : 'Revise os filtros para consultar os registros disponíveis.'} /></div>}
    {editing && <RecordEditor book={book} projectId={projectId} kind={kind} row={editing === 'new' ? undefined : editing} initialTaskId={selectedTask}
      onClose={() => setEditing(undefined)} onSaved={() => {
        setEditing(undefined); setSearch(''); setStatus('all'); setStartsOn(''); setEndsOn(''); setSaved(true)
      }} />}
    {archiving && <ConfirmDialog title={projectHours ? 'Arquivar apontamento?' : 'Arquivar registro?'}
      description={`${archiving.title} sai das listas e dos totais. A auditoria mantém o histórico da operação.`}
      confirm="Arquivar" pending={archive.isPending} error={archive.error} onClose={() => setArchiving(undefined)}
      onConfirm={() => archive.mutate(archiving, { onSuccess: () => setArchiving(undefined) })} />}
    {view && <Modal title={view.title} description={`${view.kind} · ${projectHours ? dateLabel(view.date) : statuses[view.status]}`} onClose={() => setView(undefined)}>
      <div className="form-body">
        {view.taskId && taskNames.has(view.taskId) && <p className="muted">Tarefa · {taskNames.get(view.taskId)}</p>}
        <p className="record-text">{view.detail || 'Sem observações.'}</p>
        {book === 'documentos' && view.detail && <Button variant="outline" onClick={() => downloadDocument(view)}><Download size={16} /> Baixar texto</Button>}
        {!projectHours && <RecordAttachments recordId={view.id} />}
      </div>
    </Modal>}
  </section>
}

export function ProjectRecords({ project }: { project: OrgUnit }) {
  const { state, can } = useApp()
  const [selected, setSelected] = useState<BookId>()
  const eligible = projectBooks.filter(book => canReadProjectBook(state, can, project.id, book))
  const current = eligible.find(book => book === selected) ?? eligible[0]
  if (!current) return null

  return <section className="page-stack">
    <h2 className="record-section-title">Registros do projeto</h2>
    <div className="tabs" role="group" aria-label="Registros do projeto">
      {eligible.map(book => <button type="button" key={book} aria-pressed={current === book}
        onClick={() => setSelected(book)}>{bookDefinition(book).title}</button>)}
    </div>
    <Records key={current} book={current} project={project} embedded />
  </section>
}
