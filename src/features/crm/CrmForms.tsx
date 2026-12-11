import { useState, type FormEvent } from 'react'
import { useWorkspaceMutation } from '../../api/client'
import { apiClient } from '../../api/http-client'
import { activityTypes, type Client, type CrmEntry, type CrmOverview, type Deal } from '../../domain/crm'
import { ErrorText, Field, FormFooter, Modal } from '../../ui/components'

export const crmKey = ['crm'] as const
export const crmEntriesKey = ['crm', 'records'] as const
type Option = { value: string; label: string }
type InputField = { name: string; label: string; options?: Option[]; type?: string; required?: boolean; initial?: string; maxLength?: number }
export type CrmForm = { kind: 'client' | 'deal' | 'proposal' | 'activity' | 'goal'; client?: Client; source?: CrmEntry; deal?: Deal } |
  { kind: 'loss'; deal: Deal }

function formDefinition(form: CrmForm, data: CrmOverview, today: string): { title: string; path: string; fields: InputField[] } {
  const units = data.units.map(unit => ({ value: unit.id, label: unit.name }))
  const clients = data.clients.map(client => ({ value: client.id, label: client.name }))
  const canCreateIn = new Set(units.map(unit => unit.value))
  const unit: InputField = { name: 'unitId', label: 'Unidade responsável', options: units, required: true }
  const notes: InputField = { name: 'notes', label: 'Observações', type: 'textarea', maxLength: 6000 }
  const title: InputField = { name: 'title', label: 'Título', required: true, maxLength: 120 }
  const date: InputField = { name: 'date', label: 'Data', type: 'date' }
  const value: InputField = { name: 'value', label: 'Valor (R$)', type: 'decimal', required: true, initial: '0' }

  switch (form.kind) {
    case 'client': return { title: 'Novo cliente', path: 'crm/clients', fields: [
      { name: 'name', label: 'Razão social', required: true, maxLength: 120 }, { name: 'document', label: 'CNPJ (opcional)', maxLength: 20 },
      { name: 'segment', label: 'Segmento', maxLength: 60 }, { name: 'contactName', label: 'Contato', maxLength: 120 },
      { name: 'contactEmail', label: 'E-mail do contato', type: 'email' }, unit,
    ] }
    case 'deal': return { title: 'Nova oportunidade', path: 'crm/deals', fields: [
      { name: 'clientId', label: 'Cliente', options: clients, initial: form.client?.id, required: true },
      { ...title, label: 'Oportunidade' }, { ...value, label: 'Valor estimado (R$)' },
      { name: 'expectedClose', label: 'Previsão de fechamento', type: 'date' }, unit,
    ] }
    case 'proposal': return { title: form.source ? 'Nova versão da proposta' : 'Nova proposta', path: 'crm/records', fields: [
      ...(!form.source ? [{ name: 'dealId', label: 'Oportunidade vinculada', required: true, initial: form.deal?.id,
        options: data.deals.filter(deal => canCreateIn.has(deal.unitId)).map(deal => ({ value: deal.id, label: deal.title })) }] : []),
      { ...title, initial: form.source?.title }, { ...value, initial: form.source?.value ?? form.deal?.value ?? '0' },
      { ...date, label: 'Validade da proposta' }, { name: 'recipient', label: 'E-mail do destinatário', type: 'email',
        initial: form.source?.recipient ?? data.clients.find(client => client.id === form.deal?.clientId)?.contactEmail },
      { ...notes, label: 'Texto da proposta', initial: form.source?.notes, required: true },
    ] }
    case 'activity': return { title: 'Nova atividade', path: 'crm/records', fields: [
      title, { name: 'clientId', label: 'Cliente', required: true, initial: form.client?.id,
        options: data.clients.filter(client => canCreateIn.has(client.unitId)).map(client => ({ value: client.id, label: client.name })) },
      { name: 'type', label: 'Tipo de atividade', required: true, initial: 'Tarefa', options: activityTypes.map(type => ({ value: type, label: type })) },
      { ...date, label: 'Data da atividade', required: true }, notes,
    ] }
    case 'goal': return { title: 'Nova meta de vendas', path: 'crm/records', fields: [
      title, { ...value, label: 'Meta (R$)' }, { ...date, label: 'Mês de referência', type: 'month', required: true, initial: today.slice(0, 7) }, unit,
    ] }
    case 'loss': return { title: 'Registrar oportunidade perdida', path: `crm/deals/${encodeURIComponent(form.deal.id)}/stage`, fields: [
      { ...notes, name: 'lostReason', label: 'Motivo da perda', maxLength: 200, required: true },
    ] }
  }
}

export function CrmFormDialog({ form, data, today, onClose, onSaved }: {
  form: CrmForm; data: CrmOverview; today: string; onClose: () => void; onSaved: () => void
}) {
  const definition = formDefinition(form, data, today)
  const [lossError, setLossError] = useState('')
  const save = useWorkspaceMutation((fields: Record<string, string>) => {
    if (form.kind === 'loss') return apiClient.write(definition.path, 'PATCH', { ...fields, stage: 'lost' })
    if (form.kind === 'client' || form.kind === 'deal') return apiClient.write(definition.path, 'POST', fields)
    const body = form.kind === 'goal' ? { ...fields, date: `${fields.date}-01` } : form.kind === 'proposal' && form.source ?
      { ...fields, previousId: form.source.id, dealId: form.source.dealId } : fields
    return apiClient.write(definition.path, 'POST', { ...body, kind: form.kind })
  }, [crmKey])
  const close = () => { if (!save.isPending) onClose() }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = Object.fromEntries(Array.from(new FormData(event.currentTarget), ([name, value]) => [name, String(value).trim()]))
    if (form.kind === 'loss' && fields.lostReason.length < 3) { setLossError('Informe um motivo com ao menos três caracteres.'); return }
    setLossError('')
    save.mutate(fields, { onSuccess: onSaved })
  }

  return <Modal title={definition.title} description={form.kind === 'loss' ? form.deal.title : 'Preencha os dados do registro comercial.'} onClose={close} sidePanel>
    <form className="form-body" onSubmit={submit}>
      <div className="form-grid">{definition.fields.map(field => <Field key={field.name} label={field.label}>
        {field.options ? <select name={field.name} required={field.required} defaultValue={field.initial ?? (field.name === 'unitId' ? field.options[0]?.value : '')}>
          <option value="" disabled>Selecione</option>{field.options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select> : field.type === 'textarea' ? <textarea name={field.name} defaultValue={field.initial} rows={form.kind === 'proposal' ? 6 : 3}
          maxLength={field.maxLength} required={field.required} /> : <input name={field.name} type={field.type === 'decimal' ? 'text' : field.type ?? 'text'}
          inputMode={field.type === 'decimal' ? 'decimal' : undefined} defaultValue={field.initial} required={field.required} maxLength={field.maxLength} />}
      </Field>)}</div>
      <ErrorText error={lossError || save.error} />
      <FormFooter onClose={close} pending={save.isPending} submit={form.kind === 'loss' ? 'Registrar perda' : form.kind === 'proposal' && form.source ? 'Criar versão' : 'Cadastrar'} />
    </form>
  </Modal>
}
