import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { Check, FileUp, Plus, X } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import type { z } from 'zod'
import { useWorkspaceMutation } from '../../api/client'
import { apiClient } from '../../api/http-client'
import {
  approvalStatuses, financeOverviewSchema, financeTitleInputSchema, reconcileResultSchema, secondApprovalCents, titleKinds, titleStatuses,
  type FinanceOverview, type FinanceTitleInput, type TitleKind,
} from '../../domain/finance-titles'
import { Badge, Button, Empty, ErrorText, Field, FormFooter, Loading, Modal, Notice, PageHeading } from '../../ui/components'
import { dateLabel } from '../records/Records'

export const financeOverviewKey = ['finance'] as const
const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const brl = (value: string | number) => currency.format(Number(value))
type Title = FinanceOverview['titles'][number]
type Installment = Title['installments'][number]

export function useFinanceOverview(enabled = true) {
  return useQuery({ queryKey: financeOverviewKey, enabled, networkMode: 'always',
    queryFn: () => apiClient.readJson('finance', financeOverviewSchema, 'o financeiro') })
}

function TitleEditor({ data, kind, onClose }: { data: FinanceOverview; kind?: TitleKind; onClose: () => void }) {
  const today = new Date().toISOString().slice(0, 10)
  const { register, handleSubmit, watch, formState: { errors } } = useForm<z.input<typeof financeTitleInputSchema>, unknown, FinanceTitleInput>({
    resolver: zodResolver(financeTitleInputSchema),
    defaultValues: { kind: kind ?? 'payable', counterparty: '', categoryId: '', unitId: data.units[0]?.id ?? '', documentRef: '', description: '',
      total: '', issueDate: today, firstDueDate: today, installments: 1 },
  })
  const selected = watch('kind')
  const save = useWorkspaceMutation((input: FinanceTitleInput) => apiClient.write('finance/titles', 'POST', input), [financeOverviewKey])
  return <Modal title="Novo título" description={`Contas a pagar acima de ${brl(secondApprovalCents / 100)} exigem duas aprovações.`} onClose={() => { if (!save.isPending) onClose() }}>
    <form className="form-body" noValidate onSubmit={handleSubmit(input => save.mutate(input, { onSuccess: onClose }))}>
      <div className="form-grid">
        <Field label="Tipo"><select {...register('kind')}>{Object.entries(titleKinds).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
        <Field label="Contraparte" error={errors.counterparty?.message}><input autoFocus maxLength={120} {...register('counterparty')} /></Field>
        <Field label="Categoria" error={errors.categoryId?.message}><select {...register('categoryId')}>
          <option value="">Selecione</option>
          {data.categories.filter(item => item.active && (item.kind === 'income') === (selected === 'receivable'))
            .map(item => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}
        </select></Field>
        <Field label="Centro de custo ou unidade" error={errors.unitId?.message}><select {...register('unitId')}>
          {data.units.map(unit => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
        </select></Field>
        <Field label="Valor total (R$)" error={errors.total?.message}><input inputMode="decimal" placeholder="0,00" {...register('total')} /></Field>
        <Field label="Documento (NF, boleto)" error={errors.documentRef?.message}><input maxLength={60} {...register('documentRef')} /></Field>
        <Field label="Emissão" error={errors.issueDate?.message}><input type="date" {...register('issueDate')} /></Field>
        <Field label="Primeiro vencimento" error={errors.firstDueDate?.message}><input type="date" {...register('firstDueDate')} /></Field>
        <Field label="Parcelas mensais" error={errors.installments?.message}><input type="number" min={1} max={60} {...register('installments')} /></Field>
      </div>
      <Field label="Descrição" error={errors.description?.message}><textarea rows={2} maxLength={600} {...register('description')} /></Field>
      <ErrorText error={save.error} />
      <FormFooter onClose={onClose} pending={save.isPending} submit="Cadastrar título" />
    </form>
  </Modal>
}

function SettleDialog({ data, installment, statement, onClose }: {
  data: FinanceOverview; installment: Installment; statement?: { id: string; date: string }; onClose: () => void
}) {
  const accounts = data.bankAccounts.filter(item => item.active)
  const [bankAccountId, setBankAccountId] = useState(accounts[0]?.id ?? '')
  const [paidOn, setPaidOn] = useState(statement?.date ?? new Date().toISOString().slice(0, 10))
  const settle = useWorkspaceMutation(() => apiClient.write(`finance/installments/${encodeURIComponent(installment.id)}/settle`, 'PATCH',
    { bankAccountId, paidOn, ...(statement ? { statementRef: statement.id } : {}) }), [financeOverviewKey])
  return <Modal title="Baixar parcela" description={`Parcela ${installment.number} · ${brl(installment.amount)} · vence ${dateLabel(installment.dueDate)}`} onClose={() => { if (!settle.isPending) onClose() }}>
    <div className="form-body">
      {accounts.length ? <div className="form-grid">
        <Field label="Conta bancária"><select value={bankAccountId} onChange={event => setBankAccountId(event.target.value)}>
          {accounts.map(item => <option key={item.id} value={item.id}>{item.name} · {item.bank}</option>)}</select></Field>
        <Field label="Data do pagamento"><input type="date" value={paidOn} onChange={event => setPaidOn(event.target.value)} /></Field>
      </div> : <p className="muted">Cadastre uma conta bancária antes de baixar parcelas.</p>}
      <ErrorText error={settle.error} />
      <div className="form-footer"><Button variant="outline" onClick={onClose}>Cancelar</Button>
        <Button disabled={!bankAccountId || settle.isPending} onClick={() => settle.mutate(undefined, { onSuccess: onClose })}>Confirmar baixa</Button></div>
    </div>
  </Modal>
}

function Reconciliation({ data }: { data: FinanceOverview }) {
  const [settling, setSettling] = useState<{ installment: Installment; statement: { id: string; date: string } }>()
  const read = useWorkspaceMutation(async (file: File) => {
    const response = await fetch('/api/finance/reconcile', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: await file.text() }),
    })
    if (!response.ok) throw new Error((await response.json().catch(() => undefined))?.message ?? 'Não foi possível ler o extrato.')
    const result = reconcileResultSchema.safeParse(await response.json())
    if (!result.success) throw new Error('Resposta inesperada da conciliação.')
    return result.data
  })
  const installments = new Map(data.titles.flatMap(title => title.installments.map(item => [item.id, item] as const)))
  return <section className="panel page-stack" aria-label="Conciliação bancária">
    <div className="record-heading"><div><h2>Conciliação por extrato OFX</h2>
      <p className="muted">Sugere a parcela pelo valor e por vencimento a até 3 dias. A baixa continua sendo confirmada por você.</p></div>
      <label className="button button-outline"><FileUp size={16} /> Abrir extrato
        <input type="file" hidden accept=".ofx,application/x-ofx,text/plain" onChange={event => { const file = event.target.files?.[0]; if (file) read.mutate(file) }} /></label>
    </div>
    <ErrorText error={read.error} />
    {read.data && <div className="table-scroll" role="region" aria-label="Linhas do extrato" tabIndex={0}><table>
      <thead><tr><th scope="col">Data</th><th scope="col">Histórico</th><th scope="col">Valor</th><th scope="col">Sugestão</th></tr></thead>
      <tbody>{read.data.lines.map(line => {
        const match = line.installmentId ? installments.get(line.installmentId) : undefined
        return <tr key={line.id}><td>{dateLabel(line.date)}</td><td>{line.memo}</td><td>{brl(line.cents / 100)}</td>
          <td>{match ? <Button variant="outline" onClick={() => setSettling({ installment: match, statement: { id: line.id, date: line.date } })}>
            Baixar {line.counterparty}</Button> : <span className="muted">Sem parcela correspondente</span>}</td></tr>
      })}</tbody></table></div>}
    {settling && <SettleDialog data={data} installment={settling.installment} statement={settling.statement} onClose={() => setSettling(undefined)} />}
  </section>
}

function BankAccounts({ data }: { data: FinanceOverview }) {
  const [name, setName] = useState('')
  const [bank, setBank] = useState('')
  const save = useWorkspaceMutation(() => apiClient.write('finance/bank-accounts', 'POST', { name, bank }), [financeOverviewKey])
  return <section className="panel page-stack" aria-label="Contas bancárias">
    <h2>Contas bancárias</h2>
    {data.bankAccounts.length ? <p>{data.bankAccounts.map(item => `${item.name} (${item.bank})`).join(' · ')}</p> : <p className="muted">Nenhuma conta cadastrada.</p>}
    <div className="form-grid">
      <Field label="Apelido da conta"><input maxLength={80} value={name} onChange={event => setName(event.target.value)} /></Field>
      <Field label="Banco"><input maxLength={80} value={bank} onChange={event => setBank(event.target.value)} /></Field>
    </div>
    <ErrorText error={save.error} />
    <Button variant="outline" className="self-start" disabled={name.trim().length < 2 || bank.trim().length < 2 || save.isPending}
      onClick={() => save.mutate(undefined, { onSuccess: () => { setName(''); setBank('') } })}>Cadastrar conta</Button>
  </section>
}

/** Fase 2 (regras provisórias): títulos com parcelas, aprovação com segregação de funções, baixa e conciliação. */
export function FinancePage({ kind }: { kind?: string }) {
  const overview = useFinanceOverview()
  const [creating, setCreating] = useState(false)
  const [settling, setSettling] = useState<Installment>()
  const [notice, setNotice] = useState('')
  const filterKind = (Object.entries(titleKinds).find(([, label]) => label === kind)?.[0]) as TitleKind | undefined
  const decide = useWorkspaceMutation((input: { id: string; decision: 'approved' | 'rejected' }) =>
    apiClient.write(`finance/titles/${encodeURIComponent(input.id)}/decision`, 'PATCH', { decision: input.decision }), [financeOverviewKey])
  const cancel = useWorkspaceMutation((id: string) => apiClient.write(`finance/titles/${encodeURIComponent(id)}/cancel`, 'PATCH', {}), [financeOverviewKey])

  if (overview.isPending) return <Loading label="Carregando financeiro…" />
  const data = overview.data
  if (!data) return <section className="panel"><ErrorText error={overview.error} /></section>
  const titles = data.titles.filter(title => !filterKind || title.kind === filterKind)
  const open = (value: TitleKind) => titles.filter(title => title.kind === value && title.status !== 'cancelled')
    .flatMap(title => title.installments.filter(item => !item.paidOn)).reduce((sum, item) => sum + Number(item.amount), 0)

  return <div className="page-stack">
    <PageHeading title={kind ?? 'Contas a pagar e receber'} description="Títulos com parcelas, aprovação, baixa e conciliação bancária. Regras provisórias."
      action={data.canCreate && <Button onClick={() => setCreating(true)}><Plus size={16} /> Novo título</Button>} />
    {notice && <Notice>{notice}</Notice>}
    <div className="record-totals">
      {(!filterKind || filterKind === 'receivable') && <div className="panel record-total"><span>A receber em aberto</span><strong>{brl(open('receivable'))}</strong><small>Parcelas não baixadas</small></div>}
      {(!filterKind || filterKind === 'payable') && <div className="panel record-total"><span>A pagar em aberto</span><strong>{brl(open('payable'))}</strong><small>Parcelas não baixadas</small></div>}
    </div>
    <ErrorText error={decide.error ?? cancel.error} />
    {titles.length ? <section className="panel table-panel"><div className="table-scroll" role="region" aria-label="Títulos" tabIndex={0}><table>
      <thead><tr><th scope="col">Título</th><th scope="col">Valor</th><th scope="col">Aprovação</th><th scope="col">Parcelas</th><th scope="col">Ações</th></tr></thead>
      <tbody>{titles.map(title => <tr key={title.id}>
        <td><strong>{title.counterparty}</strong><small>{titleKinds[title.kind]} · {title.categoryName} · {title.unitName}</small></td>
        <td>{brl(title.total)}<small>{titleStatuses[title.status]}</small></td>
        <td><Badge tone={title.approval === 'approved' || title.approval === 'notRequired' ? 'green' : 'blue'}>{approvalStatuses[title.approval]}</Badge>
          {title.approvals.length > 0 && <small>{title.approvals.map(item => item.approverName).join(', ')}</small>}</td>
        <td>{title.installments.map(item => <div key={item.id}>
          {item.number}ª {dateLabel(item.dueDate)} · {brl(item.amount)} {item.paidOn ? <Badge tone="green">Paga</Badge> :
            title.canSettle && title.status !== 'cancelled' && (title.approval === 'approved' || title.approval === 'notRequired') &&
            <Button variant="ghost" onClick={() => setSettling(item)}>Baixar</Button>}
        </div>)}</td>
        <td className="row-actions">
          {title.canApprove && <>
            <Button variant="outline" disabled={decide.isPending} onClick={() => decide.mutate({ id: title.id, decision: 'approved' },
              { onSuccess: () => setNotice('Aprovação registrada.') })}><Check size={15} /> Aprovar</Button>
            <Button variant="ghost" disabled={decide.isPending} onClick={() => decide.mutate({ id: title.id, decision: 'rejected' },
              { onSuccess: () => setNotice('Título reprovado.') })}><X size={15} /> Reprovar</Button>
          </>}
          {title.status === 'open' && <Button variant="ghost" disabled={cancel.isPending} onClick={() => cancel.mutate(title.id,
            { onSuccess: () => setNotice('Título cancelado.') })}>Cancelar</Button>}
        </td>
      </tr>)}</tbody></table></div></section> :
      <section className="panel"><Empty title="Nenhum título" description="Os títulos visíveis para sua conta aparecem aqui." /></section>}
    {data.canManageAccounts && <><Reconciliation data={data} /><BankAccounts data={data} /></>}
    {creating && <TitleEditor data={data} kind={filterKind} onClose={() => setCreating(false)} />}
    {settling && <SettleDialog data={data} installment={settling} onClose={() => setSettling(undefined)} />}
  </div>
}
