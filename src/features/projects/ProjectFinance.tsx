import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { Check, CircleDollarSign, Pencil, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useWorkspaceMutation } from '../../api/client'
import { apiClient } from '../../api/http-client'
import { billingModes, billingTermsSchema, costRateSchema, type BillingTerms, type CostRate, type ProjectFinance as Finance } from '../../domain/billing'
import type { OrgUnit } from '../../domain/model'
import { useApp } from '../../app/context'
import { Badge, Button, Empty, ErrorText, Field, FormFooter, Loading, Modal, Notice } from '../../ui/components'
import { FormDatePicker } from '../../ui/DatePicker'
import { FormSelect } from '../../ui/Select'
import { dateLabel } from '../records/Records'

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const hours = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })
const cents = (value: number) => currency.format(value / 100)
export const financeKey = (projectId: string) => ['project-finance', projectId] as const
export const costRatesKey = ['cost-rates'] as const

function TermsEditor({ project, terms, onClose, onSaved }: { project: OrgUnit; terms?: BillingTerms; onClose: () => void; onSaved: () => void }) {
  const { control, register, handleSubmit, formState: { errors } } = useForm<BillingTerms>({
    resolver: zodResolver(billingTermsSchema),
    defaultValues: terms ?? { clientName: '', contractRef: '', billingMode: 'ust', unitPrice: '', startsOn: '', endsOn: '' },
  })
  const save = useWorkspaceMutation((values: BillingTerms) => apiClient.saveBillingTerms(project.id, values), [financeKey(project.id)])
  return <Modal title="Condições de cobrança" description={`${project.name} · base para valorar as medições aprovadas.`} pending={save.isPending} onClose={onClose}
    form={{ noValidate: true, onSubmit: handleSubmit(values => save.mutate(values, { onSuccess: onSaved })) }}
    footer={<FormFooter pending={save.isPending} submit="Salvar condições" />}
  >
    <div className="form-body">
      <div className="form-grid">
        <Field label="Cliente" error={errors.clientName?.message}><input autoFocus maxLength={120} {...register('clientName')} /></Field>
        <Field label="Referência do contrato" error={errors.contractRef?.message}><input maxLength={60} {...register('contractRef')} /></Field>
        <FormSelect label="Forma de cobrança" error={errors.billingMode?.message} control={control} name="billingMode"
          options={Object.entries(billingModes).map(([value, label]) => ({ value, label }))} />
        <Field label="Preço unitário (R$)" error={errors.unitPrice?.message}><input inputMode="decimal" placeholder="0,00" {...register('unitPrice')} /></Field>
        <FormDatePicker label="Início da vigência" error={errors.startsOn?.message} control={control} name="startsOn" />
        <FormDatePicker label="Fim da vigência" error={errors.endsOn?.message} control={control} name="endsOn" />
      </div>
      <ErrorText error={save.error} />
    </div>
  </Modal>
}

function CostRateEditor({ people, onClose }: { people: { id: string; name: string }[]; onClose: () => void }) {
  const { control, register, handleSubmit, formState: { errors } } = useForm<CostRate>({
    resolver: zodResolver(costRateSchema), defaultValues: { userId: people[0]?.id ?? '', validFrom: '', hourlyCost: '' },
  })
  const save = useWorkspaceMutation((rate: CostRate) => apiClient.saveCostRate(rate), [costRatesKey, ['project-finance']])
  return <Modal title="Custo-hora" description="Vale a partir da data informada, até a próxima vigência cadastrada para a pessoa." pending={save.isPending} onClose={onClose}
    form={{ noValidate: true, onSubmit: handleSubmit(rate => save.mutate(rate, { onSuccess: onClose })) }}
    footer={<FormFooter pending={save.isPending} submit="Salvar custo-hora" />}
  >
    <div className="form-body">
      <div className="form-grid">
        <FormSelect label="Pessoa" error={errors.userId?.message} control={control} name="userId" searchable
          options={people.map(person => ({ value: person.id, label: person.name }))} />
        <FormDatePicker label="Vigente a partir de" error={errors.validFrom?.message} control={control} name="validFrom" />
        <Field label="Custo por hora (R$)" error={errors.hourlyCost?.message}><input inputMode="decimal" placeholder="0,00" {...register('hourlyCost')} /></Field>
      </div>
      <ErrorText error={save.error} />
    </div>
  </Modal>
}

function Summary({ summary, names }: { summary: NonNullable<Finance['summary']>; names: Map<string, string> }) {
  return <>
    <div className="record-totals">
      <div className="panel record-total"><span>Faturamento previsto</span><strong>{cents(summary.revenue)}</strong><small>Medições aprovadas e previsões</small></div>
      <div className="panel record-total"><span>Custo de pessoal</span><strong>{cents(summary.labor)}</strong>
        <small>{hours.format(summary.approvedHundredths / 100)} h aprovadas × custo-hora</small></div>
      <div className="panel record-total"><span>Outros custos</span><strong>{cents(summary.costs)}</strong><small>Custos lançados no projeto</small></div>
      <div className="panel record-total"><span>Margem</span><strong>{cents(summary.margin)}</strong>
        <small>{summary.marginPercent === undefined ? 'Sem faturamento previsto' : `${hours.format(summary.marginPercent)}% do faturamento`}</small></div>
    </div>
    {summary.pendingHundredths > 0 && <p className="muted">{hours.format(summary.pendingHundredths / 100)} h ainda aguardam aprovação e não entram no custo.</p>}
    {summary.unpricedOwners.length > 0 && <p className="error-text" role="status">
      Sem custo-hora vigente: {summary.unpricedOwners.map(id => names.get(id) ?? 'conta indisponível').join(', ')}. A margem está superestimada.
    </p>}
  </>
}

/** Fase 1 (regras provisórias): condições de cobrança, aprovação de horas e medições, e margem do projeto. */
export function ProjectFinance({ project }: { project: OrgUnit }) {
  const { state } = useApp()
  const finance = useQuery({ queryKey: financeKey(project.id), queryFn: () => apiClient.projectFinance(project.id), networkMode: 'always' })
  const rates = useQuery({ queryKey: costRatesKey, queryFn: apiClient.costRates, networkMode: 'always', retry: false })
  const [editingTerms, setEditingTerms] = useState(false)
  const [editingRate, setEditingRate] = useState(false)
  const [notice, setNotice] = useState('')
  const related = [financeKey(project.id)]
  const review = useWorkspaceMutation((input: { id: string; status: 'approved' | 'returned' }) =>
    apiClient.reviewHours(project.id, input.id, input.status), related)
  const approve = useWorkspaceMutation((id: string) => apiClient.approveMeasurement(id), related)
  const names = new Map(state.users.map(user => [user.id, user.name]))
  const data = finance.data

  if (finance.isPending) return <section className="panel"><Loading label="Carregando faturamento…" /></section>
  if (!data) return <section className="panel"><ErrorText error={finance.error} /></section>
  const people = [...new Set([...state.workRecords.filter(row => row.projectId === project.id).map(row => row.ownerId)])]
    .map(id => ({ id, name: names.get(id) ?? id }))

  return <section className="page-stack" aria-labelledby="project-finance-title">
    <div className="record-heading">
      <div><h2 id="project-finance-title"><CircleDollarSign size={20} /> Faturamento e margem</h2>
        <p className="muted">Regras provisórias: a medição aprovada gera a previsão de faturamento pelo preço unitário do contrato.</p></div>
      <div className="row-actions">
        {rates.data?.canEdit && people.length > 0 && <Button variant="outline" onClick={() => setEditingRate(true)}>Custo-hora</Button>}
        {data.canEditTerms && <Button variant="outline" onClick={() => setEditingTerms(true)}><Pencil size={16} /> Condições de cobrança</Button>}
      </div>
    </div>
    {notice && <Notice>{notice}</Notice>}
    <div className="panel">
      {data.terms ? <dl className="project-details">
        <div><dt>Cliente</dt><dd>{data.terms.clientName}</dd></div>
        <div><dt>Forma de cobrança</dt><dd>{billingModes[data.terms.billingMode]}</dd></div>
        <div><dt>Preço unitário</dt><dd>{currency.format(Number(data.terms.unitPrice))}</dd></div>
        <div><dt>Vigência</dt><dd>{dateLabel(data.terms.startsOn)} a {dateLabel(data.terms.endsOn)}</dd></div>
      </dl> : <Empty title="Sem condições de cobrança" description="Cadastre o cliente, a forma de cobrança e o preço unitário para aprovar medições." />}
    </div>
    {data.summary && <Summary summary={data.summary} names={names} />}
    <ErrorText error={review.error ?? approve.error} />
    {data.pendingHours.length > 0 && <div className="panel table-panel"><div className="table-scroll" role="region" aria-label="Horas para aprovar" tabIndex={0}><table>
      <thead><tr><th scope="col">Horas para aprovar</th><th scope="col">Pessoa</th><th scope="col">Data</th><th scope="col">Horas</th><th scope="col">Ações</th></tr></thead>
      <tbody>{data.pendingHours.map(row => <tr key={row.id}><td>{row.title}</td><td>{row.ownerName}</td><td>{dateLabel(row.date)}</td>
        <td>{hours.format(Number(row.number))} h</td>
        <td className="row-actions">
          <Button variant="outline" disabled={review.isPending} onClick={() => review.mutate({ id: row.id, status: 'approved' },
            { onSuccess: () => setNotice('Horas aprovadas.') })}><Check size={15} /> Aprovar</Button>
          <Button variant="ghost" disabled={review.isPending} onClick={() => review.mutate({ id: row.id, status: 'returned' },
            { onSuccess: () => setNotice('Horas devolvidas para correção.') })}><Undo2 size={15} /> Devolver</Button>
        </td></tr>)}</tbody>
    </table></div></div>}
    {data.measurements.length > 0 && <div className="panel table-panel"><div className="table-scroll" role="region" aria-label="Medições" tabIndex={0}><table>
      <thead><tr><th scope="col">Medição</th><th scope="col">Quantidade</th><th scope="col">Valor</th><th scope="col">Situação</th></tr></thead>
      <tbody>{data.measurements.map(row => <tr key={row.id}><td><strong>{row.title}</strong><small>{dateLabel(row.date)}</small></td>
        <td>{hours.format(Number(row.quantity))}</td><td>{row.amountCents === undefined ? '—' : cents(row.amountCents)}</td>
        <td>{row.approvedAt ? <Badge tone="green">Aprovada</Badge> : data.canApproveMeasurements && data.terms ?
          <Button variant="outline" disabled={approve.isPending} onClick={() => approve.mutate(row.id,
            { onSuccess: () => setNotice('Medição aprovada e previsão de faturamento gerada.') })}>Aprovar medição</Button> :
          <Badge tone="blue">Em análise</Badge>}</td></tr>)}</tbody>
    </table></div></div>}
    {editingTerms && <TermsEditor project={project} terms={data.terms} onClose={() => setEditingTerms(false)}
      onSaved={() => { setEditingTerms(false); setNotice('Condições de cobrança salvas.') }} />}
    {editingRate && <CostRateEditor people={people} onClose={() => setEditingRate(false)} />}
  </section>
}
