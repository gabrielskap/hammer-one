import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { api, useDemoMutation } from '../../api/client'
import { useApp } from '../../app/context'
import { orgTypes, parentTypes, projectInputSchema, taskInputSchema } from '../../domain/model'
import type { OrgUnit, ProjectInput, ProjectTask, TaskInput } from '../../domain/model'
import { draftProjectTarget, projectTarget, projectTaskResource, taskStatuses } from '../../domain/projects'
import { Button, ConfirmDialog, ErrorText, Field, FormFooter, Modal } from '../../ui/components'

type EditorCallbacks = {
  onClose: () => void
  onSaved: () => void
}

export function ProjectEditor({ project, onClose, onSaved }: EditorCallbacks & { project?: OrgUnit }) {
  const { state, user, can, mode } = useApp()
  const plan = state.projectPlans.find(item => item.projectId === project?.id)
  const owners = state.users.filter(person => person.active || person.id === plan?.ownerId)
  const possibleOwners = ['', ...owners.map(person => person.id)]
  const canSaveIn = (parentId: string, ownerId: string) => {
    const target = draftProjectTarget(project?.id ?? '', parentId, state.org, ownerId)
    return can('projetos', 'read', target) && can('projetos', project ? 'update' : 'create', target)
  }
  const parents = state.org.filter(unit => unit.active && parentTypes.project.includes(unit.type) &&
    (mode === 'demo' || possibleOwners.some(owner => canSaveIn(unit.id, owner))))
  const { register, handleSubmit, formState: { errors } } = useForm<ProjectInput>({
    resolver: zodResolver(projectInputSchema),
    defaultValues: {
      name: project?.name ?? '',
      code: project?.code ?? '',
      parentId: project?.parentId ?? '',
      ownerId: plan?.ownerId ?? '',
      startsOn: plan?.startsOn ?? '',
      dueOn: plan?.dueOn ?? '',
      description: plan?.description ?? '',
    },
  })
  const mutation = useDemoMutation((input: ProjectInput) => api.saveProject(user.id, input, project?.id))
  const close = () => { if (!mutation.isPending) onClose() }

  async function submit(input: ProjectInput) {
    try {
      await mutation.mutateAsync(input)
      onSaved()
    } catch { /* mutation state holds the error */ }
  }

  return <Modal title={project ? 'Editar projeto' : 'Novo projeto'} description="Preencha o cadastro fictício e vincule o projeto à estrutura organizacional." onClose={close}>
    <form className="form-body" noValidate onSubmit={handleSubmit(submit)}>
      <div className="form-grid">
        <Field label="Nome do projeto" error={errors.name?.message}><input autoFocus maxLength={80} {...register('name')} /></Field>
        <Field label="Código" error={errors.code?.message}><input maxLength={20} {...register('code')} /></Field>
        <Field label="Unidade superior" error={errors.parentId?.message}>
          <select {...register('parentId')} required>
            <option value="">Selecione uma unidade</option>
            {parents.map(unit => <option key={unit.id} value={unit.id}>{unit.name} · {orgTypes[unit.type]}</option>)}
          </select>
        </Field>
        <Field label="Responsável pelo projeto" error={errors.ownerId?.message}>
          <select {...register('ownerId')}>
            <option value="">Sem responsável</option>
            {owners.map(person => <option value={person.id} key={person.id}>{person.name}{person.active ? '' : ' (inativo)'}</option>)}
          </select>
        </Field>
        <Field label="Data de início" error={errors.startsOn?.message}><input type="date" {...register('startsOn')} /></Field>
        <Field label="Data de entrega" error={errors.dueOn?.message}><input type="date" {...register('dueOn')} /></Field>
      </div>
      <Field label="Descrição" error={errors.description?.message}><textarea rows={3} maxLength={600} {...register('description')} /></Field>
      <ErrorText error={mutation.error} />
      <FormFooter onClose={close} pending={mutation.isPending} submit={project ? 'Salvar projeto' : 'Cadastrar projeto'} />
    </form>
  </Modal>
}

export function TaskEditor({ project, task, onClose, onSaved }: EditorCallbacks & { project: OrgUnit; task?: ProjectTask }) {
  const { state, user, can } = useApp()
  const action = task ? 'update' : 'create'
  const canAssign = (id: string) => {
    const target = projectTarget(state, project.id, id)
    return can(projectTaskResource, 'read', target) && can(projectTaskResource, action, target)
  }
  const assignees = state.users.filter(person => (person.active || person.id === task?.assigneeId) && canAssign(person.id))
  const canUnassign = canAssign('')
  const { register, handleSubmit, formState: { errors } } = useForm<TaskInput>({
    resolver: zodResolver(taskInputSchema),
    defaultValues: task ?? {
      title: '',
      description: '',
      assigneeId: canUnassign ? '' : assignees[0]?.id ?? '',
      dueOn: '',
      status: 'todo',
    },
  })
  const mutation = useDemoMutation((input: TaskInput) => api.saveProjectTask(user.id, project.id, input, task?.id))
  const archive = useDemoMutation((id: string) => api.archiveProjectTask(user.id, project.id, id))
  const [confirming, setConfirming] = useState(false)
  const canArchive = task && can(projectTaskResource, 'update', projectTarget(state, project.id, task.assigneeId))
  const close = () => { if (!mutation.isPending && !archive.isPending) onClose() }

  if (task && confirming) return <ConfirmDialog title="Arquivar tarefa?" confirm="Arquivar tarefa"
    description={`${task.title} sai do quadro e do cálculo de progresso. A auditoria mantém o histórico.`}
    pending={archive.isPending} error={archive.error} onClose={() => setConfirming(false)}
    onConfirm={() => archive.mutate(task.id, { onSuccess: onSaved })} />

  async function submit(input: TaskInput) {
    try {
      await mutation.mutateAsync(input)
      onSaved()
    } catch { /* mutation state holds the error */ }
  }

  return <Modal title={task ? 'Editar tarefa' : 'Nova tarefa'} description={`Atividade de demonstração vinculada a ${project.name}.`} onClose={close}>
    <form className="form-body" noValidate onSubmit={handleSubmit(submit)}>
      <Field label="Título da tarefa" error={errors.title?.message}><input autoFocus maxLength={100} {...register('title')} /></Field>
      <div className="form-grid">
        <Field label="Responsável pela tarefa" error={errors.assigneeId?.message}>
          <select {...register('assigneeId')}>
            {canUnassign && <option value="">Sem responsável</option>}
            {assignees.map(person => <option value={person.id} key={person.id}>{person.name}{person.active ? '' : ' (inativo)'}</option>)}
          </select>
        </Field>
        <Field label="Prazo" error={errors.dueOn?.message}><input type="date" {...register('dueOn')} /></Field>
        <Field label="Situação da tarefa" error={errors.status?.message}>
          <select {...register('status')}>
            {Object.entries(taskStatuses).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
          </select>
        </Field>
      </div>
      <Field label="Descrição" error={errors.description?.message}><textarea rows={3} maxLength={600} {...register('description')} /></Field>
      <ErrorText error={mutation.error} />
      {canArchive && <Button variant="ghost" className="self-start" onClick={() => { archive.reset(); setConfirming(true) }}>
        Arquivar tarefa
      </Button>}
      <FormFooter onClose={close} pending={mutation.isPending} submit={task ? 'Salvar tarefa' : 'Criar tarefa'} />
    </form>
  </Modal>
}
