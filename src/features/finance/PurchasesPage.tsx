import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { useWorkspaceMutation } from '../../api/client'
import { apiClient } from '../../api/http-client'
import {
  minimumQuotes, purchaseRequestInputSchema, purchaseStatuses, quoteInputSchema, singleQuoteCents, type PurchaseRequestInput, type QuoteInput,
} from '../../domain/purchasing'
import { Badge, Button, Empty, ErrorText, Field, FormFooter, Loading, Modal, Notice, PageHeading } from '../../ui/components'
import { dateLabel } from '../records/Records'
import { financeOverviewKey } from './FinancePage'

const purchasesKey = ['purchases'] as const
const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const overviewSchema = z.object({
  requests: z.array(z.object({
    id: z.string(), title: z.string(), description: z.string(), unitId: z.string(), unitName: z.string(), categoryId: z.string(),
    requesterId: z.string(), requesterName: z.string(), neededBy: z.string(), status: z.enum(Object.keys(purchaseStatuses) as [keyof typeof purchaseStatuses]),
    chosenQuoteId: z.string().nullable(), decidedBy: z.string().nullable(), justification: z.string(), titleId: z.string().nullable(),
    quotes: z.array(z.object({ id: z.string(), requestId: z.string(), supplier: z.string(), amount: z.string(), deliveryDays: z.number(), notes: z.string() })),
    canQuote: z.boolean(), canDecide: z.boolean(), canProgress: z.boolean(),
  })),
  categories: z.array(z.object({ id: z.string(), name: z.string() })),
  units: z.array(z.object({ id: z.string(), name: z.string() })),
  canCreate: z.boolean(),
})
type Overview = z.infer<typeof overviewSchema>
type Request = Overview['requests'][number]
const path = (id: string, action: string) => `purchases/${encodeURIComponent(id)}/${action}`

function RequestEditor({ data, onClose }: { data: Overview; onClose: () => void }) {
  const { register, handleSubmit, formState: { errors } } = useForm<PurchaseRequestInput>({
    resolver: zodResolver(purchaseRequestInputSchema),
    defaultValues: { title: '', description: '', unitId: data.units[0]?.id ?? '', categoryId: data.categories[0]?.id ?? '', neededBy: '' },
  })
  const save = useWorkspaceMutation((input: PurchaseRequestInput) => apiClient.write('purchases', 'POST', input), [purchasesKey])
  return <Modal title="Nova solicitação de compra" description={`Até ${currency.format(singleQuoteCents / 100)} basta uma cotação; acima, ${minimumQuotes}.`} onClose={() => { if (!save.isPending) onClose() }}>
    <form className="form-body" noValidate onSubmit={handleSubmit(input => save.mutate(input, { onSuccess: onClose }))}>
      <Field label="Item ou serviço" error={errors.title?.message}><input autoFocus maxLength={100} {...register('title')} /></Field>
      <div className="form-grid">
        <Field label="Centro de custo ou unidade" error={errors.unitId?.message}><select {...register('unitId')}>
          {data.units.map(unit => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</select></Field>
        <Field label="Categoria de despesa" error={errors.categoryId?.message}><select {...register('categoryId')}>
          {data.categories.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
        <Field label="Necessário até" error={errors.neededBy?.message}><input type="date" {...register('neededBy')} /></Field>
      </div>
      <Field label="Detalhes" error={errors.description?.message}><textarea rows={3} maxLength={600} {...register('description')} /></Field>
      <ErrorText error={save.error} />
      <FormFooter onClose={onClose} pending={save.isPending} submit="Abrir solicitação" />
    </form>
  </Modal>
}

function QuoteForm({ request }: { request: Request }) {
  const { register, handleSubmit, reset, formState: { errors } } = useForm<z.input<typeof quoteInputSchema>, unknown, QuoteInput>({
    resolver: zodResolver(quoteInputSchema), defaultValues: { supplier: '', amount: '', deliveryDays: 0, notes: '' },
  })
  const save = useWorkspaceMutation((input: QuoteInput) => apiClient.write(path(request.id, 'quotes'), 'POST', input), [purchasesKey])
  return <form className="form-grid" noValidate onSubmit={handleSubmit(input => save.mutate(input, { onSuccess: () => reset() }))}>
    <Field label="Fornecedor" error={errors.supplier?.message}><input maxLength={120} {...register('supplier')} /></Field>
    <Field label="Valor (R$)" error={errors.amount?.message}><input inputMode="decimal" {...register('amount')} /></Field>
    <Field label="Prazo (dias)" error={errors.deliveryDays?.message}><input type="number" min={0} {...register('deliveryDays')} /></Field>
    <Button type="submit" variant="outline" className="self-end" disabled={save.isPending}>Registrar cotação</Button>
    <ErrorText error={save.error} />
  </form>
}

function Decision({ request, onDone }: { request: Request; onDone: (message: string) => void }) {
  const lowest = [...request.quotes].sort((a, b) => Number(a.amount) - Number(b.amount))[0]
  const [quoteId, setQuoteId] = useState(lowest?.id ?? '')
  const [justification, setJustification] = useState('')
  const decide = useWorkspaceMutation((decision: 'approved' | 'rejected') =>
    apiClient.write(path(request.id, 'decision'), 'PATCH', { decision, quoteId, justification }), [purchasesKey])
  return <div className="page-stack">
    <Field label="Cotação vencedora"><select value={quoteId} onChange={event => setQuoteId(event.target.value)}>
      {request.quotes.map(quote => <option key={quote.id} value={quote.id}>{quote.supplier} · {currency.format(Number(quote.amount))}</option>)}
    </select></Field>
    <Field label="Justificativa (obrigatória se não for a menor)"><input maxLength={300} value={justification} onChange={event => setJustification(event.target.value)} /></Field>
    <ErrorText error={decide.error} />
    <div className="row-actions">
      <Button disabled={decide.isPending || !quoteId} onClick={() => decide.mutate('approved', { onSuccess: () => onDone('Compra aprovada.') })}>Aprovar compra</Button>
      <Button variant="ghost" disabled={decide.isPending} onClick={() => decide.mutate('rejected', { onSuccess: () => onDone('Compra reprovada.') })}>Reprovar</Button>
    </div>
  </div>
}

function Receipt({ request, onClose, onDone }: { request: Request; onClose: () => void; onDone: () => void }) {
  const today = new Date().toISOString().slice(0, 10)
  const [values, setValues] = useState({ receivedOn: today, firstDueDate: today, installments: 1, documentRef: '' })
  const receive = useWorkspaceMutation(() => apiClient.write(path(request.id, 'receipt'), 'PATCH', values), [purchasesKey, financeOverviewKey])
  return <Modal title="Registrar recebimento" description="Gera a conta a pagar da cotação vencedora." onClose={() => { if (!receive.isPending) onClose() }}>
    <div className="form-body"><div className="form-grid">
      <Field label="Recebido em"><input type="date" value={values.receivedOn} onChange={event => setValues({ ...values, receivedOn: event.target.value })} /></Field>
      <Field label="Primeiro vencimento"><input type="date" value={values.firstDueDate} onChange={event => setValues({ ...values, firstDueDate: event.target.value })} /></Field>
      <Field label="Parcelas"><input type="number" min={1} max={12} value={values.installments} onChange={event => setValues({ ...values, installments: Number(event.target.value) })} /></Field>
      <Field label="Nota fiscal"><input maxLength={60} value={values.documentRef} onChange={event => setValues({ ...values, documentRef: event.target.value })} /></Field>
    </div>
    <ErrorText error={receive.error} />
    <div className="form-footer"><Button variant="outline" onClick={onClose}>Cancelar</Button>
      <Button disabled={receive.isPending} onClick={() => receive.mutate(undefined, { onSuccess: onDone })}>Confirmar recebimento</Button></div>
    </div>
  </Modal>
}

/** Fase 2 (regras provisórias): solicitação → cotações → aprovação → pedido → recebimento que gera a conta a pagar. */
export function PurchasesPage() {
  const overview = useQuery({ queryKey: purchasesKey, networkMode: 'always', queryFn: () => apiClient.readJson('purchases', overviewSchema, 'as compras') })
  const [creating, setCreating] = useState(false)
  const [receiving, setReceiving] = useState<Request>()
  const [notice, setNotice] = useState('')
  const order = useWorkspaceMutation((id: string) => apiClient.write(path(id, 'order'), 'PATCH', {}), [purchasesKey])
  if (overview.isPending) return <Loading label="Carregando compras…" />
  const data = overview.data
  if (!data) return <section className="panel"><ErrorText error={overview.error} /></section>

  return <div className="page-stack">
    <PageHeading title="Compras" description="Solicitações, cotações, aprovação, pedido e recebimento. Regras provisórias."
      action={data.canCreate && <Button onClick={() => setCreating(true)}><Plus size={16} /> Nova solicitação</Button>} />
    {notice && <Notice>{notice}</Notice>}
    <ErrorText error={order.error} />
    {data.requests.length ? data.requests.map(request => <section className="panel page-stack" key={request.id} aria-label={request.title}>
      <div className="record-heading"><div><h2>{request.title}</h2>
        <p className="muted">{request.unitName} · {request.requesterName}{request.neededBy && ` · até ${dateLabel(request.neededBy)}`}</p></div>
        <Badge tone={request.status === 'received' ? 'green' : 'blue'}>{purchaseStatuses[request.status]}</Badge></div>
      {request.quotes.length ? <ul className="activity-list">{request.quotes.map(quote => <li key={quote.id}>
        <span><strong>{quote.supplier}{quote.id === request.chosenQuoteId && ' · vencedora'}</strong>
          <small>{quote.deliveryDays} dias{quote.notes && ` · ${quote.notes}`}</small></span>
        <strong>{currency.format(Number(quote.amount))}</strong></li>)}</ul> : <p className="muted">Nenhuma cotação registrada.</p>}
      {request.justification && <p className="muted">Justificativa: {request.justification}</p>}
      {request.canQuote && <QuoteForm request={request} />}
      {request.canDecide && request.quotes.length > 0 && <Decision request={request} onDone={setNotice} />}
      {request.canProgress && request.status === 'approved' && <Button variant="outline" className="self-start" disabled={order.isPending}
        onClick={() => order.mutate(request.id, { onSuccess: () => setNotice('Pedido emitido.') })}>Emitir pedido</Button>}
      {request.canProgress && request.status === 'ordered' && <Button variant="outline" className="self-start" onClick={() => setReceiving(request)}>Registrar recebimento</Button>}
    </section>) : <section className="panel"><Empty title="Nenhuma solicitação de compra" description="As solicitações visíveis para sua conta aparecem aqui." /></section>}
    {creating && <RequestEditor data={data} onClose={() => setCreating(false)} />}
    {receiving && <Receipt request={receiving} onClose={() => setReceiving(undefined)}
      onDone={() => { setReceiving(undefined); setNotice('Recebimento registrado e conta a pagar gerada.') }} />}
  </div>
}
