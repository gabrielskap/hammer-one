import { useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { z } from 'zod'
import { useWorkspaceMutation } from '../../api/client'
import { apiClient } from '../../api/http-client'
import { dealStages, openStages, type DealStage } from '../../domain/contracts'
import { Button, Empty, ErrorText, Field, Loading, Modal, PageHeading } from '../../ui/components'
import { dateLabel } from '../records/Records'

const key = ['crm'] as const
const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
const stageKeys = Object.keys(dealStages) as [DealStage]
const overviewSchema = z.object({
  clients: z.array(z.object({ id: z.string(), name: z.string(), document: z.string(), segment: z.string(), contactName: z.string(),
    contactEmail: z.string(), ownerId: z.string(), unitId: z.string() })),
  deals: z.array(z.object({ id: z.string(), clientId: z.string(), title: z.string(), stage: z.enum(stageKeys), value: z.string(),
    expectedClose: z.string(), lostReason: z.string(), ownerId: z.string(), unitId: z.string(), canMove: z.boolean() })),
  units: z.array(z.object({ id: z.string(), name: z.string() })),
  canCreate: z.boolean(),
})
type Overview = z.infer<typeof overviewSchema>

function FormDialog({ title, fields, path, onClose }: {
  title: string; fields: { name: string; label: string; options?: { value: string; label: string }[]; type?: string }[]; path: string; onClose: () => void
}) {
  const [values, setValues] = useState<Record<string, string>>(Object.fromEntries(fields.map(field => [field.name, field.options?.[0]?.value ?? ''])))
  const save = useWorkspaceMutation(() => apiClient.write(path, 'POST', values), [key])
  return <Modal title={title} description="Dados de relacionamento comercial." onClose={() => { if (!save.isPending) onClose() }}>
    <div className="form-body"><div className="form-grid">
      {fields.map(field => <Field key={field.name} label={field.label}>{field.options ?
        <select value={values[field.name]} onChange={event => setValues({ ...values, [field.name]: event.target.value })}>
          {field.options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select> :
        <input type={field.type ?? 'text'} value={values[field.name]} onChange={event => setValues({ ...values, [field.name]: event.target.value })} />}</Field>)}
    </div><ErrorText error={save.error} />
    <div className="form-footer"><Button variant="outline" onClick={onClose}>Cancelar</Button>
      <Button disabled={save.isPending} onClick={() => save.mutate(undefined, { onSuccess: onClose })}>Salvar</Button></div></div>
  </Modal>
}

/** Fase 3 (regras provisórias): clientes e funil de oportunidades com etapas fixas. */
export function CrmPage() {
  const overview = useQuery({ queryKey: key, networkMode: 'always', queryFn: () => apiClient.readJson('crm', overviewSchema, 'o CRM') })
  const [dialog, setDialog] = useState<'client' | 'deal'>()
  const move = useWorkspaceMutation((input: { id: string; stage: DealStage; lostReason: string }) =>
    apiClient.write(`crm/deals/${encodeURIComponent(input.id)}/stage`, 'PATCH', { stage: input.stage, lostReason: input.lostReason }), [key])
  if (overview.isPending) return <Loading label="Carregando CRM…" />
  const data: Overview | undefined = overview.data
  if (!data) return <section className="panel"><ErrorText error={overview.error} /></section>
  const clients = new Map(data.clients.map(client => [client.id, client.name]))
  const units = data.units.map(unit => ({ value: unit.id, label: unit.name }))

  function changeStage(id: string, stage: DealStage) {
    const lostReason = stage === 'lost' ? window.prompt('Motivo da perda') ?? '' : ''
    if (stage === 'lost' && lostReason.trim().length < 3) return
    move.mutate({ id, stage, lostReason })
  }

  return <div className="page-stack">
    <PageHeading title="Clientes e oportunidades" description="Funil comercial com etapas provisórias." action={data.canCreate && <div className="row-actions">
      <Button variant="outline" onClick={() => setDialog('client')}><Plus size={16} /> Cliente</Button>
      {data.clients.length > 0 && <Button onClick={() => setDialog('deal')}><Plus size={16} /> Oportunidade</Button>}</div>} />
    <ErrorText error={move.error} />
    {data.deals.length ? <div className="project-columns">{stageKeys.map(stage => {
      const deals = data.deals.filter(deal => deal.stage === stage)
      const total = deals.reduce((sum, deal) => sum + Number(deal.value), 0)
      return <section className="project-column" key={stage} aria-label={dealStages[stage]}>
        <header><h3>{dealStages[stage]}</h3><span>{currency.format(total)}</span></header>
        {deals.map(deal => <article className="panel record-card" key={deal.id}>
          <h3>{deal.title}</h3><p className="muted">{clients.get(deal.clientId)} · {currency.format(Number(deal.value))}</p>
          {deal.expectedClose && <small>Previsão {dateLabel(deal.expectedClose)}</small>}
          {deal.lostReason && <small>Motivo: {deal.lostReason}</small>}
          {deal.canMove && openStages.includes(deal.stage) && <select aria-label={`Mover ${deal.title}`} className="compact-select" value={deal.stage}
            disabled={move.isPending} onChange={event => changeStage(deal.id, event.target.value as DealStage)}>
            {stageKeys.map(value => <option key={value} value={value}>{dealStages[value]}</option>)}</select>}
        </article>)}
      </section>
    })}</div> : <section className="panel"><Empty title="Nenhuma oportunidade" description="Cadastre um cliente e abra a primeira oportunidade." /></section>}
    {dialog === 'client' && <FormDialog title="Novo cliente" path="crm/clients" onClose={() => setDialog(undefined)} fields={[
      { name: 'name', label: 'Razão social' }, { name: 'document', label: 'CNPJ (opcional)' }, { name: 'segment', label: 'Segmento' },
      { name: 'contactName', label: 'Contato' }, { name: 'contactEmail', label: 'E-mail do contato', type: 'email' },
      { name: 'unitId', label: 'Unidade responsável', options: units }]} />}
    {dialog === 'deal' && <FormDialog title="Nova oportunidade" path="crm/deals" onClose={() => setDialog(undefined)} fields={[
      { name: 'clientId', label: 'Cliente', options: data.clients.map(client => ({ value: client.id, label: client.name })) },
      { name: 'title', label: 'Oportunidade' }, { name: 'value', label: 'Valor estimado (R$)' },
      { name: 'expectedClose', label: 'Previsão de fechamento', type: 'date' }, { name: 'unitId', label: 'Unidade responsável', options: units }]} />}
  </div>
}
