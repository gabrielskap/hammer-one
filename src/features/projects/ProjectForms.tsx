import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { api, useWorkspaceMutation } from '../../api/client'
import { useApp } from '../../app/context'
import { orgTypes, parentTypes, projectInputSchema, taskInputSchema } from '../../domain/model'
import type { OrgUnit, ProjectInput, ProjectTask, TaskInput } from '../../domain/model'
import { draftProjectTarget, projectTarget, projectTaskResource, taskStatuses } from '../../domain/projects'
import { Button, ConfirmDialog, ErrorText, Field, FormFooter, Modal } from '../../ui/components'
import { FormDatePicker } from '../../ui/DatePicker'
import { FormSelect } from '../../ui/Select'

type EditorCallbacks = {
  onClose: () => void
  onSaved: () => void
}

export function ProjectEditor({ project, onClose, onSaved }: EditorCallbacks & { project?: OrgUnit }) {
  const { state, can } = useApp()
  const plan = state.projectPlans.find(item => item.projectId === project?.id)
  const owners = state.users.filter(person => person.active || person.id === plan?.ownerId)
  const possibleOwners = ['', ...owners.map(person => person.id)]
  const canSaveIn = (parentId: string, ownerId: string) => {
    const target = draftProjectTarget(project?.id ?? '', parentId, state.org, ownerId)
    return can('projetos', 'read', target) && can('projetos', project ? 'update' : 'create', target)
  }
  const parents = state.org.filter(unit => unit.active && parentTypes.project.includes(unit.type) &&
    possibleOwners.some(owner => canSaveIn(unit.id, owner)))
  const { control, register, handleSubmit, formState: { errors } } = useForm<ProjectInput>({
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
  const mutation = useWorkspaceMutation((input: ProjectInput) => api.saveProject(input, project?.id))
  const close = () => { if (!mutation.isPending) onClose() }

  async function submit(input: ProjectInput) {
    try {
      await mutation.mutateAsync(input)
      onSaved()
    } catch { /* mutation state holds the error */ }
  }

  return <Modal title={project ? 'Editar projeto' : 'Novo projeto'} description="Preencha o cadastro e escolha uma unidade superior para o projeto." onClose={close}
    form={{ noValidate: true, onSubmit: handleSubmit(submit) }}
    pending={mutation.isPending}
    footer={<FormFooter pending={mutation.isPending} submit={project ? 'Salvar projeto' : 'Cadastrar projeto'} />}
  >
    <div className="form-body">
      <div className="form-grid">
        <Field label="Nome do projeto" className="form-span" error={errors.name?.message}><input autoFocus maxLength={80} {...register('name')} /></Field>
        <Field label="Código" error={errors.code?.message}><input maxLength={20} {...register('code')} /></Field>
        <FormSelect label="Unidade superior" error={errors.parentId?.message} control={control} name="parentId" required searchable
          options={[
            { value: '', label: 'Selecione uma unidade' },
            ...parents.map(unit => ({ value: unit.id, label: `${unit.name} · ${orgTypes[unit.type]}` })),
          ]} />
        <FormSelect label="Responsável pelo projeto" error={errors.ownerId?.message} control={control} name="ownerId" searchable
          options={[
            { value: '', label: 'Sem responsável' },
            ...owners.map(person => ({ value: person.id, label: `${person.name}${person.active ? '' : ' (inativo)'}` })),
          ]} />
        <FormDatePicker label="Data de início" error={errors.startsOn?.message} control={control} name="startsOn" />
        <FormDatePicker label="Data de entrega" error={errors.dueOn?.message} control={control} name="dueOn" />
      </div>
      <Field label="Descrição" error={errors.description?.message}><textarea rows={3} maxLength={600} {...register('description')} /></Field>
      <ErrorText error={mutation.error} />
    </div>
  </Modal>
}

export function TaskEditor({ project, task, onClose, onSaved }: EditorCallbacks & { project: OrgUnit; task?: ProjectTask }) {
  const { state, can } = useApp()
  const action = task ? 'update' : 'create'
  const canAssign = (id: string) => {
    const target = projectTarget(state, project.id, id)
    return can(projectTaskResource, 'read', target) && can(projectTaskResource, action, target)
  }
  const assignees = state.users.filter(person => (person.active || person.id === task?.assigneeId) && canAssign(person.id))
  const canUnassign = canAssign('')
  const { control, register, handleSubmit, formState: { errors } } = useForm<TaskInput>({
    resolver: zodResolver(taskInputSchema),
    defaultValues: task ?? {
      title: '',
      description: '',
      assigneeId: canUnassign ? '' : assignees[0]?.id ?? '',
      dueOn: '',
      status: 'todo',
    },
  })
  const mutation = useWorkspaceMutation((input: TaskInput) => api.saveProjectTask(project.id, input, task?.id))
  const archive = useWorkspaceMutation((id: string) => api.archiveProjectTask(project.id, id))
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

  return <Modal title={task ? 'Editar tarefa' : 'Nova tarefa'} description={`Atividade vinculada a ${project.name}.`} onClose={close}
    form={{ noValidate: true, onSubmit: handleSubmit(submit) }}
    pending={mutation.isPending}
    footer={<FormFooter pending={mutation.isPending} submit={task ? 'Salvar tarefa' : 'Criar tarefa'} />}
  >
    <div className="form-body">
      <Field label="Título da tarefa" error={errors.title?.message}><input autoFocus maxLength={100} {...register('title')} /></Field>
      <div className="form-grid">
        <FormSelect label="Responsável pela tarefa" error={errors.assigneeId?.message} control={control} name="assigneeId" searchable
          options={[
            ...(canUnassign ? [{ value: '', label: 'Sem responsável' }] : []),
            ...assignees.map(person => ({ value: person.id, label: `${person.name}${person.active ? '' : ' (inativo)'}` })),
          ]} />
        <FormDatePicker label="Prazo" error={errors.dueOn?.message} control={control} name="dueOn" />
        <FormSelect label="Situação da tarefa" error={errors.status?.message} control={control} name="status" searchable
          options={Object.entries(taskStatuses).map(([value, label]) => ({ value, label }))} />
      </div>
      <Field label="Descrição" error={errors.description?.message}><textarea rows={3} maxLength={600} {...register('description')} /></Field>
      <ErrorText error={mutation.error} />
      {canArchive && <Button variant="ghost" className="self-start" onClick={() => { archive.reset(); setConfirming(true) }}>
        Arquivar tarefa
      </Button>}
    </div>
  </Modal>
}
