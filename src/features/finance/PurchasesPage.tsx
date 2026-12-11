import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, ClipboardList, Clock3, PackageCheck, Plus, Search, ShoppingCart } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { useWorkspaceMutation } from '../../api/client'
import { apiClient } from '../../api/http-client'
import { useApp } from '../../app/context'
import { activeDate } from '../../domain/access'
import { toCents } from '../../domain/billing'
import {
  minimumQuotes, purchaseRequestInputSchema, purchaseStatuses, quoteBlock, quoteInputSchema, singleQuoteCents, supplierInputSchema,
  type PurchaseRequestInput, type QuoteInput, type SupplierInput,
} from '../../domain/purchasing'
import { Badge, Button, Empty, ErrorText, Field, FormFooter, Loading, Modal, Notice, PageHeading } from '../../ui/components'
import { dateLabel } from '../records/Records'
import { financeOverviewKey } from './FinancePage'
import './purchases.css'

const purchasesKey = ['purchases'] as const
const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const overviewSchema = z.object({
  requests: z.array(z.object({
    id: z.string(), title: z.string(), description: z.string(), unitId: z.string(), unitName: z.string(), categoryId: z.string(),
    requesterId: z.string(), requesterName: z.string(), neededBy: z.string(), expectedDelivery: z.string().default(''), status: z.enum(Object.keys(purchaseStatuses) as [keyof typeof purchaseStatuses]),
    chosenQuoteId: z.string().nullable(), decidedBy: z.string().nullable(), justification: z.string(), titleId: z.string().nullable(),
    quotes: z.array(z.object({ id: z.string(), requestId: z.string(), supplier: z.string(), supplierId: z.string().nullable().optional(), amount: z.string(), deliveryDays: z.number(), notes: z.string() })),
    canQuote: z.boolean(), canDecide: z.boolean(), canProgress: z.boolean(),
  })),
  categories: z.array(z.object({ id: z.string(), name: z.string() })),
  units: z.array(z.object({ id: z.string(), name: z.string() })),
  suppliers: z.array(z.object({ id: z.string(), name: z.string(), cnpj: z.string(), category: z.string(), contact: z.string() })).default([]),
  canCreateSupplier: z.boolean().default(false),
  canCreate: z.boolean(),
})
type Overview = z.infer<typeof overviewSchema>
type Request = Overview['requests'][number]
type Supplier = Overview['suppliers'][number]
const path = (id: string, action: string) => `purchases/${encodeURIComponent(id)}/${action}`

function RequestEditor({ data, onClose }: { data: Overview; onClose: () => void }) {
  const { register, handleSubmit, formState: { errors } } = useForm<PurchaseRequestInput>({
    resolver: zodResolver(purchaseRequestInputSchema),
    defaultValues: { title: '', description: '', unitId: data.units[0]?.id ?? '', categoryId: data.categories[0]?.id ?? '', neededBy: '' },
  })
  const save = useWorkspaceMutation((input: PurchaseRequestInput) => apiClient.write('purchases', 'POST', input), [purchasesKey])
  return <Modal title="Nova solicitação de compra" description={`Até ${currency.format(singleQuoteCents / 100)} basta uma cotação; acima, ${minimumQuotes}.`} onClose={() => { if (!save.isPending) onClose() }}>
    <form className="form-body purchase-dialog-body" noValidate onSubmit={handleSubmit(input => save.mutate(input, { onSuccess: onClose }))}>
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

const moneyLabel = (amount: string | number) => currency.format(Number(amount))
const searchText = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR').trim()
const supplierLabel = (supplier: Supplier) => `${supplier.name} · ${cnpjLabel(supplier.cnpj)}`
const cnpjLabel = (cnpj: string) => cnpj.replace(/^(..)(...)(...)(....)(..)$/, '$1.$2.$3/$4-$5')

function SupplierForm({ onSaved, onClose }: { onSaved: (supplier: SupplierInput) => void; onClose: () => void }) {
  const { register, handleSubmit, formState: { errors } } = useForm<SupplierInput>({
    resolver: zodResolver(supplierInputSchema),
    defaultValues: { name: '', cnpj: '', category: '', contact: '' },
  })
  const save = useWorkspaceMutation((input: SupplierInput) => apiClient.write('purchases/suppliers', 'POST', input), [purchasesKey])
  return <form className="purchase-stack" onSubmit={handleSubmit(input => save.mutate(input, { onSuccess: () => onSaved(input) }))}>
    <Field label="Nome do fornecedor" error={errors.name?.message}><input autoFocus maxLength={120} {...register('name')} /></Field>
    <div className="form-grid">
      <Field label="CNPJ" error={errors.cnpj?.message}><input maxLength={22} {...register('cnpj')} /></Field>
      <Field label="Categoria" error={errors.category?.message}><input maxLength={80} {...register('category')} /></Field>
    </div>
    <Field label="Contato comercial" error={errors.contact?.message}><input maxLength={160} {...register('contact')} /></Field>
    <ErrorText error={save.error} />
    <FormFooter onClose={onClose} pending={save.isPending} submit="Cadastrar fornecedor" />
  </form>
}

function QuoteForm({ request, data, onSaved }: { request: Request; data: Overview; onSaved: () => void }) {
  const [search, setSearch] = useState('')
  const [addingSupplier, setAddingSupplier] = useState(false)
  const [registered, setRegistered] = useState(false)
  const { register, handleSubmit, watch, formState: { errors } } = useForm<z.input<typeof quoteInputSchema>, unknown, QuoteInput>({
    resolver: zodResolver(quoteInputSchema), defaultValues: { supplierId: undefined, amount: '', deliveryDays: 0, notes: '' },
  })
  const selectedId = watch('supplierId')
  const options = data.suppliers.filter(supplier => supplier.id === selectedId || [supplierLabel(supplier), supplier.cnpj, supplier.category]
    .some(value => searchText(value).includes(searchText(search))))
  const save = useWorkspaceMutation((input: QuoteInput) => apiClient.write(path(request.id, 'quotes'), 'POST', input), [purchasesKey])
  return <div className="purchase-stack">
    {registered && <Notice>Fornecedor cadastrado. Selecione-o para registrar a cotação.</Notice>}
    <form className="purchase-stack" noValidate onSubmit={handleSubmit(input => save.mutate(input, { onSuccess: onSaved }))}>
      <div className="form-grid">
        <Field label="Buscar fornecedor"><input type="search" value={search} placeholder="Nome, CNPJ ou categoria" onChange={event => setSearch(event.target.value)} /></Field>
        <Field label="Fornecedor" error={errors.supplierId?.message}><select {...register('supplierId', { setValueAs: value => value || undefined })}>
          <option value="">{options.length ? 'Selecione um fornecedor' : 'Nenhum fornecedor encontrado'}</option>
          {options.map(supplier => <option key={supplier.id} value={supplier.id}>{supplierLabel(supplier)}</option>)}
        </select></Field>
      </div>
      {data.canCreateSupplier && !addingSupplier && <div><Button variant="ghost" onClick={() => setAddingSupplier(true)}><Plus size={14} /> Cadastrar fornecedor</Button></div>}
      <div className="form-grid">
        <Field label="Valor (R$)" error={errors.amount?.message}><input inputMode="decimal" {...register('amount')} /></Field>
        <Field label="Prazo (dias)" error={errors.deliveryDays?.message}><input type="number" min={0} max={365} {...register('deliveryDays')} /></Field>
      </div>
      <Field label="Observações" error={errors.notes?.message}><textarea rows={2} maxLength={300} {...register('notes')} /></Field>
      <ErrorText error={save.error} />
      <div className="purchase-actions"><Button type="submit" disabled={save.isPending || !data.suppliers.length || addingSupplier}>Registrar cotação</Button></div>
    </form>
    {addingSupplier && <section className="purchase-workflow">
      <h3>Cadastrar fornecedor</h3>
      <SupplierForm onClose={() => setAddingSupplier(false)} onSaved={supplier => {
        setRegistered(true)
        setSearch(cnpjLabel(supplier.cnpj))
        setAddingSupplier(false)
      }} />
    </section>}
  </div>
}
function Receipt({ request, today, onClose, onDone }: { request: Request; today: string; onClose: () => void; onDone: () => void }) {
  const [values, setValues] = useState({ receivedOn: today, firstDueDate: today, installments: 1, documentRef: '' })
  const receive = useWorkspaceMutation(() => apiClient.write(path(request.id, 'receipt'), 'PATCH', values), [purchasesKey, financeOverviewKey])
  return <Modal title="Registrar recebimento" description="Gera a conta a pagar da cotação vencedora." onClose={() => { if (!receive.isPending) onClose() }}>
    <div className="form-body purchase-dialog-body"><div className="form-grid">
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

const statusTones = {
  quoting: 'blue', approved: 'green', ordered: 'blue', received: 'green', rejected: 'danger', cancelled: 'neutral',
} as const
const activeOrder = (request: Request) => request.status === 'approved' || request.status === 'ordered'
const isOpen = (request: Request) => request.status === 'quoting' || activeOrder(request)
const lowestQuote = (request: Request) => request.quotes.reduce<Request['quotes'][number] | undefined>(
  (lowest, quote) => !lowest || toCents(quote.amount) < toCents(lowest.amount) ? quote : lowest, undefined)
const readyForDecision = (request: Request) =>
  request.status === 'quoting' && request.quotes.length > 0 && !quoteBlock(request.quotes, lowestQuote(request)?.id, '')

function Status({ request }: { request: Request }) {
  return readyForDecision(request) ? <Badge tone="amber">Aguardando aprovação</Badge>
    : <Badge tone={statusTones[request.status]}>{purchaseStatuses[request.status]}</Badge>
}

function Deadline({ date, today, isPending }: { date: string; today: string; isPending: boolean }) {
  if (!date) return <span className="purchase-secondary">A definir</span>
  const remaining = (Date.parse(date) - Date.parse(today)) / 86400000
  if (!isPending || remaining > 7) return <time dateTime={date}>{dateLabel(date)}</time>
  return <span className="purchase-deadline"><time dateTime={date}>{dateLabel(date)}</time>
    <Badge tone={remaining < 0 ? 'danger' : 'amber'}>{remaining < 0 ? 'Vencido' : remaining === 0 ? 'Hoje' : 'Próximo'}</Badge></span>
}

function QuoteComparison({ request, onDone }: { request: Request; onDone: (message: string) => void }) {
  const [selection, setSelection] = useState('')
  const [justification, setJustification] = useState('')
  const decide = useWorkspaceMutation((decision: 'approved' | 'rejected') =>
    apiClient.write(path(request.id, 'decision'), 'PATCH', { decision, quoteId: selection || undefined, justification }), [purchasesKey])
  const lowest = lowestQuote(request)
  const fastest = Math.min(...request.quotes.map(quote => quote.deliveryDays))
  const selected = request.quotes.find(quote => quote.id === selection)
  const block = selected ? quoteBlock(request.quotes, selected.id, justification.trim()) : undefined

  return <section className="purchase-stack">
    <h3>Comparativo de cotações</h3>
    {lowest ? <table className="purchase-table purchase-comparison">
      <thead><tr><th scope="col">Fornecedor</th><th scope="col">Valor</th><th scope="col">Prazo</th>
        {request.canDecide && <th scope="col">Escolha</th>}</tr></thead>
      <tbody>{request.quotes.map(quote => <tr key={quote.id}>
        <td><strong>{quote.supplier}</strong>{quote.notes && <small>{quote.notes}</small>}
          {quote.id === request.chosenQuoteId && <Badge tone="green">Vencedora</Badge>}</td>
        <td><strong>{moneyLabel(quote.amount)}</strong>{toCents(quote.amount) === toCents(lowest.amount) && <Badge tone="green">Menor valor</Badge>}</td>
        <td>{quote.deliveryDays} {quote.deliveryDays === 1 ? 'dia' : 'dias'}{quote.deliveryDays === fastest && <Badge tone="blue">Menor prazo</Badge>}</td>
        {request.canDecide && <td><Button variant="outline" aria-pressed={selection === quote.id} disabled={decide.isPending}
          onClick={() => setSelection(quote.id)}>{selection === quote.id ? 'Selecionada' : 'Selecionar vencedora'}</Button></td>}
      </tr>)}</tbody>
    </table> : <p className="purchase-secondary">Nenhuma cotação registrada.</p>}
    {request.canDecide && lowest && <div className="purchase-stack">
      {selected && <Field label="Justificativa da escolha"><input maxLength={300} value={justification} onChange={event => setJustification(event.target.value)} /></Field>}
      {block && <p className="purchase-secondary" role="status">{block}</p>}
      <ErrorText error={decide.error} />
      <div className="purchase-actions">
        <Button disabled={!selected || !!block || decide.isPending} onClick={() => decide.mutate('approved', { onSuccess: () => onDone('Compra aprovada.') })}>Aprovar compra</Button>
        <Button variant="ghost" disabled={decide.isPending} onClick={() => decide.mutate('rejected', { onSuccess: () => onDone('Compra reprovada.') })}>Reprovar</Button>
      </div>
    </div>}
  </section>
}

function RequestDrawer({ request, data, today, onClose, onNotice }: {
  request: Request; data: Overview; today: string; onClose: () => void; onNotice: (message: string) => void
}) {
  const [quoting, setQuoting] = useState(false)
  const [receiving, setReceiving] = useState(false)
  const [notice, setNotice] = useState('')
  function announce(message: string) { setNotice(message); onNotice(message) }
  const order = useWorkspaceMutation(() => apiClient.write(path(request.id, 'order'), 'PATCH', {}), [purchasesKey])

  return receiving ? <Receipt request={request} today={today} onClose={() => setReceiving(false)}
    onDone={() => { setReceiving(false); announce('Recebimento registrado e conta a pagar gerada.') }} />
    : <Modal sidePanel title={request.title} description="Detalhes da solicitação de compra" onClose={onClose}>
      <div className="form-body purchase-drawer-body">
        <div><Status request={request} /></div>
        {notice && <Notice>{notice}</Notice>}
        <dl className="purchase-meta">
          <div><dt>Unidade / Centro de custo</dt><dd>{request.unitName}</dd></div>
          <div><dt>Solicitante</dt><dd>{request.requesterName}</dd></div>
          <div><dt>Necessário até</dt><dd><Deadline date={request.neededBy} today={today} isPending={isOpen(request)} /></dd></div>
          {(request.status === 'ordered' || request.status === 'received') &&
            <div><dt>Previsão de entrega</dt><dd><Deadline date={request.expectedDelivery} today={today} isPending={request.status === 'ordered'} /></dd></div>}
        </dl>
        {request.description && <p className="purchase-prose">{request.description}</p>}
        <QuoteComparison request={request} onDone={announce} />
        {request.justification && <section className="purchase-workflow"><h3>Justificativa da decisão</h3><p className="purchase-prose">{request.justification}</p></section>}
        {request.canQuote && <details className="purchase-workflow" open={quoting} onToggle={event => setQuoting(event.currentTarget.open)}>
          <summary>Adicionar cotação</summary>
          {quoting && <QuoteForm request={request} data={data} onSaved={() => { setQuoting(false); announce('Cotação registrada.') }} />}
        </details>}
        {request.canProgress && <div className="purchase-workflow">
          <ErrorText error={order.error} />
          <div className="purchase-actions">
            {request.status === 'approved' && <Button disabled={order.isPending} onClick={() => order.mutate(undefined, { onSuccess: () => announce('Pedido emitido.') })}>Emitir pedido</Button>}
            {request.status === 'ordered' && <Button onClick={() => setReceiving(true)}>Registrar recebimento</Button>}
          </div>
        </div>}
      </div>
    </Modal>
}

function ProcurementKpis({ requests }: { requests: Request[] }) {
  const values = [
    { label: 'Solicitações abertas', count: requests.filter(isOpen).length, icon: ClipboardList },
    { label: 'Em cotação', count: requests.filter(item => item.status === 'quoting' && !readyForDecision(item)).length, icon: ShoppingCart },
    { label: 'Aguardando aprovação', count: requests.filter(readyForDecision).length, icon: Clock3 },
    { label: 'Recebimentos pendentes', count: requests.filter(activeOrder).length, icon: PackageCheck },
  ]
  return <section className="purchase-kpis" aria-label="Indicadores de compras">{values.map(({ label, count, icon: Icon }) =>
    <div className="panel purchase-kpi" key={label}><Icon size={18} aria-hidden="true" /><span>{label}</span><strong>{count}</strong></div>)}</section>
}

function ProcurementOverview({ requests }: { requests: Request[] }) {
  const spending = new Map<string, { name: string; cents: number }>()
  let savings = 0
  for (const request of requests) {
    const chosen = request.quotes.find(quote => quote.id === request.chosenQuoteId)
    if (!chosen) continue
    const cents = toCents(chosen.amount)
    savings += Math.max(...request.quotes.map(quote => toCents(quote.amount))) - cents
    if (request.status !== 'received') continue
    const group = spending.get(request.unitId) ?? { name: request.unitName, cents: 0 }
    spending.set(request.unitId, { ...group, cents: group.cents + cents })
  }
  return <div className="purchase-overview">
    <section className="panel purchase-stack"><h2>Economia nas compras decididas</h2><strong className="purchase-total">{moneyLabel(savings / 100)}</strong>
      <p className="purchase-secondary">Diferença entre a maior cotação de cada solicitação e o valor aprovado.</p></section>
    <section className="panel purchase-stack"><h2>Gastos por centro de custo</h2>
      {spending.size ? <dl className="purchase-totals">{[...spending].sort(([, a], [, b]) => b.cents - a.cents).map(([id, item]) =>
        <div key={id}><dt>{item.name}</dt><dd>{moneyLabel(item.cents / 100)}</dd></div>)}</dl> :
        <p className="purchase-secondary">Nenhuma compra recebida.</p>}</section>
  </div>
}

function Requests({ requests, today, deliveries, onOpen }: {
  requests: Request[]; today: string; deliveries: boolean; onOpen: (id: string) => void
}) {
  const columns = ['Item solicitado', 'Unidade / Centro de custo', 'Solicitante', deliveries ? 'Previsão de entrega' : 'Necessário até', 'Cotações', 'Status', 'Ação']
  const cells = (request: Request): ReactNode[] => {
    const lowest = lowestQuote(request)
    const count = request.quotes.length
    return [
      <strong>{request.title}</strong>, request.unitName, request.requesterName,
      <Deadline date={deliveries ? request.expectedDelivery : request.neededBy} today={today} isPending={isOpen(request)} />,
      <div>{count} {count === 1 ? 'cotação' : 'cotações'}{lowest && <small>A partir de {moneyLabel(lowest.amount)}</small>}</div>,
      <Status request={request} />,
      <Button variant="outline" onClick={() => onOpen(request.id)} aria-label={`${request.status === 'quoting' ? 'Cotar / Comparar' : 'Ver detalhes'} · ${request.title}`}>
        {request.status === 'quoting' ? 'Cotar / Comparar' : 'Ver detalhes'}<ArrowRight size={14} aria-hidden="true" /></Button>,
    ]
  }
  if (!requests.length) return <div className="panel"><Empty title="Nenhuma solicitação encontrada" description="As solicitações que correspondem aos filtros aparecerão aqui." /></div>
  return <>
    <div className="panel purchase-table-wrap"><table className="purchase-table purchase-requests">
      <thead><tr>{columns.map(column => <th key={column} scope="col">{column}</th>)}</tr></thead>
      <tbody>{requests.map(request => <tr key={request.id}>{cells(request).map((cell, index) => index === 0 ?
        <th key={columns[index]} scope="row">{cell}</th> : <td key={columns[index]}>{cell}</td>)}</tr>)}</tbody>
    </table></div>
    <ul className="purchase-cards">{requests.map(request => {
      const [title, unit, requester, date, quotes, status, action] = cells(request)
      return <li className="panel purchase-stack" key={request.id}>
        <div className="purchase-card-title"><h2>{title}</h2>{status}</div>
        <dl className="purchase-meta">
          {[unit, requester, date, quotes].map((value, index) => <div key={columns[index + 1]}><dt>{columns[index + 1]}</dt><dd>{value}</dd></div>)}
        </dl>
        <div>{action}</div>
      </li>
    })}</ul>
  </>
}

const pages = {
  'visao-geral': { title: 'Visão geral de suprimentos', description: 'Acompanhe a operação de compras e os gastos por centro de custo.' },
  solicitacoes: { title: 'Solicitações de compra', description: 'Acompanhe as requisições, compare cotações e consulte o status de cada compra.' },
  cotacoes: { title: 'Cotações e comparativos', description: 'Registre propostas, compare fornecedores e acompanhe as decisões pendentes.' },
  pedidos: { title: 'Pedidos e recebimento', description: 'Acompanhe os pedidos, consulte as previsões de entrega e registre recebimentos.' },
  fornecedores: { title: 'Fornecedores', description: 'Consulte o catálogo de fornecedores e o histórico de cotações vinculadas.' },
}

function Suppliers({ data, onOpenRequest }: { data: Overview; onOpenRequest: (id: string) => void }) {
  const [search, setSearch] = useState('')
  const needle = searchText(search)
  const suppliers = data.suppliers.filter(supplier => [supplierLabel(supplier), supplier.cnpj, supplier.contact, supplier.category]
    .some(value => searchText(value).includes(needle)))
  const history = new Map<string, { request: Request; quote: Request['quotes'][number] }[]>()
  for (const request of data.requests) for (const quote of request.quotes) {
    if (!quote.supplierId) continue
    const entries = history.get(quote.supplierId) ?? []
    entries.push({ request, quote })
    history.set(quote.supplierId, entries)
  }
  return <>
    <div className="panel purchase-toolbar"><Field label="Buscar fornecedor"><input type="search" value={search}
      onChange={event => setSearch(event.target.value)} placeholder="Nome, CNPJ, categoria ou contato" /></Field></div>
    {suppliers.length ? <ul className="purchase-suppliers">{suppliers.map(supplier => {
      const entries = history.get(supplier.id) ?? []
      return <li key={supplier.id} className="panel purchase-stack">
        <h2>{supplier.name}</h2>
        <dl className="purchase-meta">
          <div><dt>CNPJ</dt><dd>{cnpjLabel(supplier.cnpj)}</dd></div>
          <div><dt>Categoria</dt><dd>{supplier.category}</dd></div>
          <div><dt>Contato comercial</dt><dd>{supplier.contact}</dd></div>
        </dl>
        <details className="purchase-workflow"><summary>Histórico de cotações ({entries.length})</summary>
          {entries.length ? <ul className="purchase-stack">{entries.map(({ request, quote }) => <li key={quote.id}>
            <Button variant="ghost" onClick={() => onOpenRequest(request.id)}>{request.title} · {moneyLabel(quote.amount)}</Button>
          </li>)}</ul> : <p className="purchase-secondary">Nenhuma cotação vinculada.</p>}
        </details>
      </li>
    })}</ul> : <div className="panel"><Empty title="Nenhum fornecedor encontrado" description="Fornecedores cadastrados que correspondam à busca aparecerão aqui." /></div>}
  </>
}

export function PurchasesPage({ kind = 'solicitacoes' }: { kind?: string }) {
  const { state } = useApp()
  const today = activeDate(state.settings.timeZone)
  const page = pages[kind as keyof typeof pages] ?? pages.solicitacoes
  const overview = useQuery({ queryKey: purchasesKey, networkMode: 'always', queryFn: () => apiClient.readJson('purchases', overviewSchema, 'as compras') })
  const [creating, setCreating] = useState(false)
  const [openId, setOpenId] = useState('')
  const [notice, setNotice] = useState('')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [unit, setUnit] = useState('')
  const [sort, setSort] = useState('')
  const data = overview.data
  const suppliers = kind === 'fornecedores'
  const dashboard = kind === 'visao-geral'
  const deliveries = kind === 'pedidos'
  const openRequest = data?.requests.find(request => request.id === openId)
  const scoped = (data?.requests ?? []).filter(request => deliveries ? activeOrder(request) || request.status === 'received' :
    kind !== 'cotacoes' || request.status === 'quoting')
  const units = [...new Map(scoped.map(request => [request.unitId, request.unitName])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'))
  const needle = searchText(search)
  const filtered = scoped.filter(request => (
    (!unit || request.unitId === unit) &&
    (!status || (status === 'ready' ? readyForDecision(request) : status === 'quoting' ?
      request.status === 'quoting' && !readyForDecision(request) : request.status === status)) &&
    [request.title, request.requesterName, ...request.quotes.map(quote => quote.supplier)].some(value => searchText(value).includes(needle))
  ))
  const dateKey = deliveries ? 'expectedDelivery' : 'neededBy'
  const dateLabelText = deliveries ? 'Previsão de entrega' : 'Necessário até'
  if (sort) filtered.sort((a, b) => Number(!a[dateKey]) - Number(!b[dateKey]) ||
    (sort === 'soonest' ? a[dateKey].localeCompare(b[dateKey]) : b[dateKey].localeCompare(a[dateKey])))
  const canCreate = suppliers ? data?.canCreateSupplier : data?.canCreate
  const hideRequestAction = dashboard || deliveries

  return <div className="page-stack purchases-page">
    <PageHeading {...page} action={canCreate && !hideRequestAction && <Button onClick={() => setCreating(true)}>
      <Plus size={16} /> {suppliers ? 'Novo fornecedor' : 'Nova solicitação'}</Button>} />
    {notice && <Notice>{notice}</Notice>}
    {overview.isPending && <Loading label="Carregando compras…" />}
    {!data && overview.error && <div className="panel form-body"><ErrorText error={overview.error} />
      <div><Button variant="outline" onClick={() => { void overview.refetch() }}>Tentar novamente</Button></div></div>}
    {data && (suppliers ? <Suppliers data={data} onOpenRequest={setOpenId} /> : <>
      <ProcurementKpis requests={data.requests} />
      {dashboard ? <><ProcurementOverview requests={data.requests} />
        <div className="purchase-actions"><Link className="text-link" to="/setores/compras">Ver solicitações de compra <ArrowRight size={16} /></Link></div></> :
        <>
          <div className="panel purchase-toolbar">
            <Field label="Buscar solicitações"><span className="purchase-search"><Search size={16} aria-hidden="true" />
              <input type="search" value={search} placeholder="Item, solicitante ou fornecedor" onChange={event => setSearch(event.target.value)} /></span></Field>
            <Field label="Status"><select value={status} onChange={event => setStatus(event.target.value)}>
              <option value="">Todas</option>
              {!deliveries && <><option value="quoting">Em cotação</option><option value="ready">Aguardando aprovação</option></>}
              {kind !== 'cotacoes' && <><option value="approved">Aprovadas</option><option value="ordered">Pedidos emitidos</option><option value="received">Recebidas</option></>}
              {kind === 'solicitacoes' && <><option value="rejected">Reprovadas</option><option value="cancelled">Canceladas</option></>}
            </select></Field>
            <Field label="Unidade / Centro de custo"><select value={unit} onChange={event => setUnit(event.target.value)}>
              <option value="">Todos</option>{units.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select></Field>
            <Field label="Ordenar por prazo"><select value={sort} onChange={event => setSort(event.target.value)}>
              <option value="">Mais recentes</option><option value="soonest">{dateLabelText} · mais próximo</option><option value="latest">{dateLabelText} · mais distante</option>
            </select></Field>
          </div>
          <Requests requests={filtered} today={today} deliveries={deliveries} onOpen={setOpenId} />
        </>}
    </>)}
    {creating && data && (suppliers ?
      <Modal title="Novo fornecedor" description="Cadastre os dados comerciais do fornecedor homologado." onClose={() => setCreating(false)}>
        <div className="form-body"><SupplierForm onClose={() => setCreating(false)} onSaved={() => { setCreating(false); setNotice('Fornecedor cadastrado.') }} /></div>
      </Modal> : <RequestEditor data={data} onClose={() => setCreating(false)} />)}
    {openRequest && data && <RequestDrawer key={openRequest.id} request={openRequest} data={data} today={today}
      onClose={() => setOpenId('')} onNotice={setNotice} />}
  </div>
}
