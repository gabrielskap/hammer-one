import { useQuery } from '@tanstack/react-query'
import { CheckCircle2, Circle, Plus } from 'lucide-react'
import { useState } from 'react'
import { z } from 'zod'
import { useDemoMutation } from '../../api/client'
import { pilotClient } from '../../api/pilot-client'
import { contractTypes, type ContractType, type EmployeeInput } from '../../domain/people'
import { Badge, Button, Empty, ErrorText, Field, Loading, Modal, Notice, PageHeading } from '../../ui/components'
import { dateLabel } from '../records/Records'

export const peopleKey = ['people'] as const
const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const balanceSchema = z.object({ periods: z.array(z.object({ starts: z.string(), ends: z.string(), days: z.number() })), available: z.number() })
const requestSchema = z.object({ id: z.string(), startsOn: z.string(), days: z.number(), status: z.string() })
const overviewSchema = z.object({
  employees: z.array(z.object({
    id: z.string(), name: z.string(), cpf: z.string(), contractType: z.enum(['clt', 'pj']), role: z.string(), unitId: z.string(), unitName: z.string(),
    userId: z.string().nullable(), admissionDate: z.string(), weeklyHours: z.number(), pay: z.string().optional(), pjCnpj: z.string().nullable(),
    terminationDate: z.string().nullable(), terminationReason: z.string().nullable(), vacation: balanceSchema.optional(),
    vacationRequests: z.array(requestSchema), steps: z.array(z.object({ position: z.number(), step: z.string(), done: z.boolean() })),
    canEdit: z.boolean(), canApproveVacation: z.boolean(),
  })),
  units: z.array(z.object({ id: z.string(), name: z.string() })),
  users: z.array(z.object({ id: z.string(), name: z.string() })),
  canCreate: z.boolean(), seesPay: z.boolean(),
})
type Overview = z.infer<typeof overviewSchema>
type Employee = Overview['employees'][number]
const statusLabel: Record<string, string> = { pending: 'Pendente', approved: 'Aprovadas', rejected: 'Recusadas' }

function EmployeeEditor({ data, employee, onClose }: { data: Overview; employee?: Employee; onClose: () => void }) {
  const [form, setForm] = useState<Omit<EmployeeInput, 'weeklyHours'> & { weeklyHours: number }>({
    name: employee?.name ?? '', cpf: employee?.cpf ?? '', contractType: employee?.contractType ?? 'clt', role: employee?.role ?? '',
    unitId: employee?.unitId ?? data.units[0]?.id ?? '', userId: employee?.userId ?? '', admissionDate: employee?.admissionDate ?? '',
    weeklyHours: employee?.weeklyHours ?? 40, pay: employee?.pay ?? '', pjCnpj: employee?.pjCnpj ?? '',
  })
  const set = (patch: Partial<typeof form>) => setForm(current => ({ ...current, ...patch }))
  const save = useDemoMutation(() => pilotClient.write(employee ? `people/${encodeURIComponent(employee.id)}` : 'people', employee ? 'PUT' : 'POST', form), [peopleKey])
  return <Modal wide title={employee ? 'Editar cadastro funcional' : 'Nova admissão'} description="Dados de vínculo. Use dados fictícios na homologação." onClose={() => { if (!save.isPending) onClose() }}>
    <div className="form-body"><div className="form-grid">
      <Field label="Nome completo"><input maxLength={120} value={form.name} onChange={event => set({ name: event.target.value })} /></Field>
      <Field label="CPF"><input inputMode="numeric" value={form.cpf} onChange={event => set({ cpf: event.target.value })} /></Field>
      <Field label="Vínculo"><select value={form.contractType} onChange={event => set({ contractType: event.target.value as ContractType })}>
        {Object.entries(contractTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
      {form.contractType === 'pj' && <Field label="CNPJ da PJ"><input value={form.pjCnpj} onChange={event => set({ pjCnpj: event.target.value })} /></Field>}
      <Field label="Cargo ou função"><input maxLength={80} value={form.role} onChange={event => set({ role: event.target.value })} /></Field>
      <Field label="Unidade"><select value={form.unitId} onChange={event => set({ unitId: event.target.value })}>
        {data.units.map(unit => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</select></Field>
      <Field label="Conta de acesso (opcional)"><select value={form.userId} onChange={event => set({ userId: event.target.value })}>
        <option value="">Sem conta vinculada</option>{data.users.map(user => <option key={user.id} value={user.id}>{user.name}</option>)}</select></Field>
      <Field label={form.contractType === 'clt' ? 'Data de admissão' : 'Início da prestação'}><input type="date" value={form.admissionDate} onChange={event => set({ admissionDate: event.target.value })} /></Field>
      <Field label="Jornada semanal (horas)"><input type="number" min={1} max={44} value={form.weeklyHours} onChange={event => set({ weeklyHours: Number(event.target.value) })} /></Field>
      <Field label={form.contractType === 'clt' ? 'Salário mensal (R$)' : 'Valor mensal da prestação (R$)'}><input inputMode="decimal" value={form.pay} onChange={event => set({ pay: event.target.value })} /></Field>
    </div><ErrorText error={save.error} />
    <div className="form-footer"><Button variant="outline" onClick={onClose}>Cancelar</Button>
      <Button disabled={save.isPending} onClick={() => save.mutate(undefined, { onSuccess: onClose })}>Salvar</Button></div></div>
  </Modal>
}

function Action({ title, fields, path, method = 'POST', onClose }: {
  title: string; fields: { name: string; label: string; type?: string }[]; path: string; method?: string; onClose: () => void
}) {
  const [values, setValues] = useState<Record<string, string>>({})
  const save = useDemoMutation(() => pilotClient.write(path, method, values), [peopleKey, ['finance']])
  return <Modal title={title} description="A operação fica registrada na auditoria." onClose={() => { if (!save.isPending) onClose() }}>
    <div className="form-body"><div className="form-grid">{fields.map(field => <Field key={field.name} label={field.label}>
      <input type={field.type ?? 'text'} value={values[field.name] ?? ''} onChange={event => setValues({ ...values, [field.name]: event.target.value })} /></Field>)}</div>
    <ErrorText error={save.error} />
    <div className="form-footer"><Button variant="outline" onClick={onClose}>Cancelar</Button>
      <Button disabled={save.isPending} onClick={() => save.mutate(undefined, { onSuccess: onClose })}>Confirmar</Button></div></div>
  </Modal>
}

function EmployeeCard({ data, employee }: { data: Overview; employee: Employee }) {
  const [dialog, setDialog] = useState<'edit' | 'vacation' | 'termination' | 'invoice'>()
  const step = useDemoMutation((position: number) => pilotClient.write(`people/${encodeURIComponent(employee.id)}/admission/${position}`, 'PATCH', {}), [peopleKey])
  const decide = useDemoMutation((input: { id: string; decision: 'approved' | 'rejected' }) =>
    pilotClient.write(`vacations/${encodeURIComponent(input.id)}/decision`, 'PATCH', { decision: input.decision }), [peopleKey])
  const base = `people/${encodeURIComponent(employee.id)}`
  const pendingSteps = employee.steps.filter(item => !item.done).length
  return <article className="panel page-stack">
    <div className="record-heading"><div><h3>{employee.name}</h3>
      <p className="muted">{employee.role} · {employee.unitName} · CPF {employee.cpf}</p></div>
      <Badge tone={employee.terminationDate ? 'neutral' : 'green'}>{contractTypes[employee.contractType]}{employee.terminationDate ? ' · desligado' : ''}</Badge></div>
    <p className="muted">Desde {dateLabel(employee.admissionDate)} · {employee.weeklyHours} h/semana
      {employee.pay && ` · ${currency.format(Number(employee.pay))}`}{employee.terminationDate && ` · desligado em ${dateLabel(employee.terminationDate)}`}</p>
    {employee.steps.length > 0 && <details><summary>Admissão: {pendingSteps ? `${pendingSteps} etapa(s) pendente(s)` : 'concluída'}</summary>
      <ul className="activity-list">{employee.steps.map(item => <li key={item.position}>
        {item.done ? <CheckCircle2 size={16} /> : <Circle size={16} />}<span>{item.step}</span>
        {!item.done && employee.canEdit && <Button variant="ghost" disabled={step.isPending} onClick={() => step.mutate(item.position)}>Concluir</Button>}
      </li>)}</ul></details>}
    {employee.vacation && <p>Férias: <strong>{employee.vacation.available} dias disponíveis</strong></p>}
    {employee.vacationRequests.map(item => <div key={item.id} className="row-actions">
      <span>{item.days} dias a partir de {dateLabel(item.startsOn)} · {statusLabel[item.status]}</span>
      {item.status === 'pending' && employee.canApproveVacation && <>
        <Button variant="outline" disabled={decide.isPending} onClick={() => decide.mutate({ id: item.id, decision: 'approved' })}>Aprovar</Button>
        <Button variant="ghost" disabled={decide.isPending} onClick={() => decide.mutate({ id: item.id, decision: 'rejected' })}>Recusar</Button></>}
    </div>)}
    <ErrorText error={step.error ?? decide.error} />
    {employee.canEdit && <div className="row-actions">
      {data.seesPay && <Button variant="outline" onClick={() => setDialog('edit')}>Editar</Button>}
      {employee.contractType === 'clt' && <Button variant="outline" onClick={() => setDialog('vacation')}>Lançar férias</Button>}
      {employee.contractType === 'pj' && data.seesPay && <Button variant="outline" onClick={() => setDialog('invoice')}>Lançar NF do mês</Button>}
      <Button variant="ghost" onClick={() => setDialog('termination')}>Registrar desligamento</Button>
    </div>}
    {dialog === 'edit' && <EmployeeEditor data={data} employee={employee} onClose={() => setDialog(undefined)} />}
    {dialog === 'vacation' && <Action title="Lançar férias" path={`${base}/vacations`} onClose={() => setDialog(undefined)}
      fields={[{ name: 'startsOn', label: 'Início', type: 'date' }, { name: 'days', label: 'Dias', type: 'number' }]} />}
    {dialog === 'termination' && <Action title="Registrar desligamento" path={`${base}/termination`} method="PATCH" onClose={() => setDialog(undefined)}
      fields={[{ name: 'date', label: 'Data do desligamento', type: 'date' }, { name: 'reason', label: 'Motivo' }]} />}
    {dialog === 'invoice' && <Action title="NF do prestador" path={`${base}/pj-invoices`} onClose={() => setDialog(undefined)}
      fields={[{ name: 'competence', label: 'Competência (AAAA-MM)' }, { name: 'amount', label: 'Valor (R$)' }, { name: 'documentRef', label: 'Número da NF' },
        { name: 'dueDate', label: 'Vencimento', type: 'date' }]} />}
  </article>
}

/** Fase 4 (regras provisórias): cadastro CLT/PJ, admissão, férias, desligamento e NF de PJ. */
export function PeoplePage() {
  const overview = useQuery({ queryKey: peopleKey, networkMode: 'always', queryFn: () => pilotClient.readJson('people', overviewSchema, 'o cadastro de pessoas') })
  const [creating, setCreating] = useState(false)
  const [showTerminated, setShowTerminated] = useState(false)
  if (overview.isPending) return <Loading label="Carregando pessoas…" />
  const data = overview.data
  if (!data) return <section className="panel"><ErrorText error={overview.error} /></section>
  const employees = data.employees.filter(item => showTerminated || !item.terminationDate)
  return <div className="page-stack">
    <PageHeading title="RH e DP" description="Cadastro funcional, admissão, férias e desligamento. Regras provisórias, a validar com o DP."
      action={data.canCreate && data.seesPay && <Button onClick={() => setCreating(true)}><Plus size={16} /> Nova admissão</Button>} />
    {!data.seesPay && <Notice>Sua conta não tem acesso à remuneração: salários ficam ocultos e o CPF aparece mascarado.</Notice>}
    <label className="row-actions"><input type="checkbox" checked={showTerminated} onChange={event => setShowTerminated(event.target.checked)} /> Mostrar desligados</label>
    {employees.length ? <div className="record-grid">{employees.map(item => <EmployeeCard key={item.id} data={data} employee={item} />)}</div> :
      <section className="panel"><Empty title="Nenhum colaborador" description="Os cadastros visíveis para sua conta aparecem aqui." /></section>}
    {creating && <EmployeeEditor data={data} onClose={() => setCreating(false)} />}
  </div>
}

const mineSchema = z.union([
  z.object({ eligible: z.literal(false) }),
  z.object({ eligible: z.literal(true), admissionDate: z.string(), balance: balanceSchema, requests: z.array(requestSchema) }),
])

/** Autoatendimento no portal: saldo e pedido de férias da própria pessoa (CLT com cadastro funcional vinculado à conta). */
export function MyVacations() {
  const key = ['me', 'vacations'] as const
  const mine = useQuery({ queryKey: key, networkMode: 'always', queryFn: () => pilotClient.readJson('me/vacations', mineSchema, 'suas férias') })
  const [startsOn, setStartsOn] = useState('')
  const [days, setDays] = useState('30')
  const request = useDemoMutation(() => pilotClient.write('me/vacations', 'POST', { startsOn, days }), [key, peopleKey])
  if (!mine.data?.eligible) return null
  return <section className="panel page-stack" aria-label="Minhas férias">
    <h2>Minhas férias</h2>
    <p>Saldo disponível: <strong>{mine.data.balance.available} dias</strong></p>
    {mine.data.requests.map(item => <p key={item.id} className="muted">{item.days} dias a partir de {dateLabel(item.startsOn)} · {statusLabel[item.status]}</p>)}
    <div className="form-grid">
      <Field label="Início"><input type="date" value={startsOn} onChange={event => setStartsOn(event.target.value)} /></Field>
      <Field label="Dias"><input type="number" min={5} max={30} value={days} onChange={event => setDays(event.target.value)} /></Field>
    </div>
    <ErrorText error={request.error} />
    {request.isSuccess && <Notice>Pedido enviado para aprovação.</Notice>}
    <Button className="self-start" disabled={!startsOn || request.isPending} onClick={() => request.mutate()}>Solicitar férias</Button>
  </section>
}
