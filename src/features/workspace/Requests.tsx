import { useState } from 'react'
import { Plus } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { api, useWorkspaceMutation } from '../../api/client'
import { useApp } from '../../app/context'
import { requestInputSchema } from '../../domain/model'
import type { RequestInput } from '../../domain/model'
import { Badge, Button, Empty, ErrorText, Field, FormFooter, Modal, Notice, PageHeading } from '../../ui/components'
import { RequestListTools, RequestStatusBadge, useRequestList } from './RequestList'

const civilDate = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'UTC' })

function RequestForm({ onClose, onSent }: { onClose: () => void; onSent: () => void }) {
  const { register, handleSubmit, formState: { errors } } = useForm<RequestInput>({
    resolver: zodResolver(requestInputSchema),
    defaultValues: { title: '', description: '' },
  })
  const mutation = useWorkspaceMutation((input: RequestInput) => api.createRequest(input))
  const close = () => { if (!mutation.isPending) onClose() }

  async function send(input: RequestInput) {
    try {
      await mutation.mutateAsync(input)
      onSent()
    } catch { /* mutation state holds the error */ }
  }

  return <Modal title="Nova solicitação" description="Descreva o pedido para a equipe responsável pela análise." onClose={close}
    form={{ onSubmit: handleSubmit(send), noValidate: true }}
    pending={mutation.isPending}
    footer={<FormFooter pending={mutation.isPending} submit="Enviar solicitação" />}
  >
    <div className="form-body">
      <Field label="Título" error={errors.title?.message}>
        <input autoFocus {...register('title')} aria-invalid={Boolean(errors.title)} maxLength={100} />
      </Field>
      <Field label="Descrição" error={errors.description?.message}>
        <textarea {...register('description')} aria-invalid={Boolean(errors.description)} maxLength={600} rows={4} />
      </Field>
      <ErrorText error={mutation.error} />
    </div>
  </Modal>
}

export function Requests() {
  const { state, user, can } = useApp()
  const [creating, setCreating] = useState(false)
  const [sent, setSent] = useState(false)
  const requests = state.approvals.filter(item => item.ownerId === user.id)
  const list = useRequestList(requests)

  return <div className="page-stack">
    <PageHeading title="Solicitações internas" description="Envie solicitações e acompanhe as decisões."
      action={can('solicitacoes', 'create') ? <Button onClick={() => { setSent(false); setCreating(true) }}><Plus size={17} /> Nova solicitação</Button> : <Badge>Modo consulta</Badge>} />
    {sent && <Notice>Solicitação enviada.</Notice>}
    <RequestListTools {...list} />
    <section className="panel table-panel">
      {list.rows.length ? <div className="table-scroll" role="region" tabIndex={0} aria-label="Minhas solicitações">
        <table>
          <thead><tr><th scope="col">Solicitação</th><th scope="col">Envio</th><th scope="col">Status</th></tr></thead>
          <tbody>{list.rows.map(item => <tr key={item.id}>
            <td><strong>{item.title}</strong>{item.description && <small>{item.description}</small>}</td>
            <td><time dateTime={item.date}>{civilDate.format(new Date(item.date))}</time></td>
            <td><RequestStatusBadge status={item.status} /></td>
          </tr>)}</tbody>
        </table>
      </div> : <Empty title={list.selectedId ? 'Solicitação indisponível' : 'Sem solicitações'}
        description={list.selectedId ? 'Confira as solicitações disponíveis na sua lista.' : 'As solicitações da sua conta aparecem aqui.'} />}
    </section>
    {creating && <RequestForm onClose={() => setCreating(false)} onSent={() => { list.showAll(); setCreating(false); setSent(true) }} />}
  </div>
}
