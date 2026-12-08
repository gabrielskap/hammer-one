import { useQuery } from '@tanstack/react-query'
import { FileSignature, Plus, Printer } from 'lucide-react'
import { useState } from 'react'
import { z } from 'zod'
import { useWorkspaceMutation } from '../../api/client'
import { apiClient } from '../../api/http-client'
import {
  contractKinds, contractStatuses, expiryAlertDays, templateVariables, type ContractInput, type ContractKind, type TemplateInput,
} from '../../domain/contracts'
import { Badge, Button, Empty, ErrorText, Field, Loading, Modal, Notice, PageHeading } from '../../ui/components'
import { dateLabel } from '../records/Records'

const key = ['contracts'] as const
const overviewSchema = z.object({
  templates: z.array(z.object({ id: z.string(), name: z.string(), kind: z.enum(Object.keys(contractKinds) as [ContractKind]), version: z.number(), active: z.boolean(), body: z.string() })),
  contracts: z.array(z.object({
    id: z.string(), title: z.string(), counterparty: z.string(), unitId: z.string(), createdBy: z.string(),
    status: z.enum(Object.keys(contractStatuses) as [keyof typeof contractStatuses]), startsOn: z.string(), endsOn: z.string(),
    adjustmentIndex: z.string(), templateName: z.string(), templateVersion: z.number(), parentId: z.string().nullable(), content: z.string(),
    signedOn: z.string().nullable(), signatureRef: z.string().nullable(), expiresInDays: z.number().optional(), expiring: z.boolean(),
    canIssue: z.boolean(), canSign: z.boolean(), canCancel: z.boolean(),
  })),
  units: z.array(z.object({ id: z.string(), name: z.string() })),
  canEditTemplates: z.boolean(),
  canCreate: z.boolean(),
})
type Overview = z.infer<typeof overviewSchema>
type Contract = Overview['contracts'][number]

function TemplateEditor({ template, onClose }: { template?: Overview['templates'][number]; onClose: () => void }) {
  const [values, setValues] = useState<TemplateInput>({ name: template?.name ?? '', kind: template?.kind ?? 'service', body: template?.body ?? '' })
  const save = useWorkspaceMutation(() => apiClient.write(template ? `contracts/templates/${encodeURIComponent(template.id)}` : 'contracts/templates',
    template ? 'PUT' : 'POST', values), [key])
  return <Modal wide title={template ? `Revisar modelo · versão ${template.version + 1}` : 'Novo modelo'} onClose={() => { if (!save.isPending) onClose() }}
    description="Use {{nome_da_variavel}} para os campos preenchidos na emissão. Contratos já emitidos mantêm a versão que usaram.">
    <div className="form-body">
      <div className="form-grid">
        <Field label="Nome do modelo"><input maxLength={100} value={values.name} onChange={event => setValues({ ...values, name: event.target.value })} /></Field>
        <Field label="Tipo"><select value={values.kind} onChange={event => setValues({ ...values, kind: event.target.value as ContractKind })}>
          {Object.entries(contractKinds).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
      </div>
      <Field label="Texto do modelo"><textarea rows={14} maxLength={60000} value={values.body} onChange={event => setValues({ ...values, body: event.target.value })} /></Field>
      <p className="muted">Variáveis: {templateVariables(values.body).join(', ') || 'nenhuma'}</p>
      <ErrorText error={save.error} />
      <div className="form-footer"><Button variant="outline" onClick={onClose}>Cancelar</Button>
        <Button disabled={save.isPending} onClick={() => save.mutate(undefined, { onSuccess: onClose })}>Salvar modelo</Button></div>
    </div>
  </Modal>
}

function ContractEditor({ data, onClose }: { data: Overview; onClose: () => void }) {
  const active = data.templates.filter(item => item.active)
  const issued = data.contracts.filter(item => item.status === 'issued' || item.status === 'signed')
  const [form, setForm] = useState<ContractInput>({ templateId: active[0]?.id ?? '', title: '', counterparty: '', unitId: data.units[0]?.id ?? '',
    startsOn: '', endsOn: '', adjustmentIndex: '', values: {} })
  const template = active.find(item => item.id === form.templateId)
  const save = useWorkspaceMutation(() => apiClient.write('contracts', 'POST', { ...form, parentId: form.parentId || undefined }), [key])
  const set = (patch: Partial<ContractInput>) => setForm(current => ({ ...current, ...patch }))
  return <Modal wide title="Redigir contrato" description="O texto é preenchido a partir do modelo; após a emissão ele não muda mais." onClose={() => { if (!save.isPending) onClose() }}>
    <div className="form-body">
      <div className="form-grid">
        <Field label="Modelo"><select value={form.templateId} onChange={event => set({ templateId: event.target.value, values: {} })}>
          {active.map(item => <option key={item.id} value={item.id}>{item.name} · v{item.version}</option>)}</select></Field>
        <Field label="Título"><input maxLength={120} value={form.title} onChange={event => set({ title: event.target.value })} /></Field>
        <Field label="Contraparte"><input maxLength={120} value={form.counterparty} onChange={event => set({ counterparty: event.target.value })} /></Field>
        <Field label="Unidade responsável"><select value={form.unitId} onChange={event => set({ unitId: event.target.value })}>
          {data.units.map(unit => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</select></Field>
        <Field label="Início da vigência"><input type="date" value={form.startsOn} onChange={event => set({ startsOn: event.target.value })} /></Field>
        <Field label="Fim da vigência"><input type="date" value={form.endsOn} onChange={event => set({ endsOn: event.target.value })} /></Field>
        <Field label="Índice de reajuste"><input maxLength={40} placeholder="IPCA, IGP-M…" value={form.adjustmentIndex} onChange={event => set({ adjustmentIndex: event.target.value })} /></Field>
        <Field label="Aditivo de"><select value={form.parentId ?? ''} onChange={event => set({ parentId: event.target.value })}>
          <option value="">Contrato novo</option>{issued.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></Field>
        {template && templateVariables(template.body).map(name => <Field key={name} label={name.replaceAll('_', ' ')}>
          <input maxLength={2000} value={form.values[name] ?? ''} onChange={event => set({ values: { ...form.values, [name]: event.target.value } })} /></Field>)}
      </div>
      <ErrorText error={save.error} />
      <div className="form-footer"><Button variant="outline" onClick={onClose}>Cancelar</Button>
        <Button disabled={save.isPending || !template} onClick={() => save.mutate(undefined, { onSuccess: onClose })}>Salvar rascunho</Button></div>
    </div>
  </Modal>
}

function printContract(contract: Contract) {
  const page = window.open('', '_blank')
  if (!page) return
  const escape = (text: string) => text.replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]!)
  page.document.write(`<!doctype html><meta charset="utf-8"><title>${escape(contract.title)}</title>
    <body style="font:12pt/1.5 Georgia,serif;max-width:720px;margin:40px auto;white-space:pre-wrap">${escape(contract.content)}</body>`)
  page.document.close()
  page.print()
}

function SignatureDialog({ contract, onClose }: { contract: Contract; onClose: () => void }) {
  const [signedOn, setSignedOn] = useState(new Date().toISOString().slice(0, 10))
  const [reference, setReference] = useState('')
  const sign = useWorkspaceMutation(() => apiClient.write(`contracts/${encodeURIComponent(contract.id)}/signature`, 'PATCH', { signedOn, reference }), [key])
  return <Modal title="Registrar assinatura" description="Informe a data e a referência do envelope ou do protocolo de assinatura." onClose={() => { if (!sign.isPending) onClose() }}>
    <div className="form-body"><div className="form-grid">
      <Field label="Assinado em"><input type="date" value={signedOn} onChange={event => setSignedOn(event.target.value)} /></Field>
      <Field label="Referência"><input maxLength={120} value={reference} onChange={event => setReference(event.target.value)} /></Field>
    </div><ErrorText error={sign.error} />
    <div className="form-footer"><Button variant="outline" onClick={onClose}>Cancelar</Button>
      <Button disabled={sign.isPending || reference.trim().length < 3} onClick={() => sign.mutate(undefined, { onSuccess: onClose })}>Registrar</Button></div></div>
  </Modal>
}

/** Fase 3 (regras provisórias): modelos versionados, emissão com texto imutável, assinatura e alerta de vigência. */
export function ContractsPage() {
  const overview = useQuery({ queryKey: key, networkMode: 'always', queryFn: () => apiClient.readJson('contracts', overviewSchema, 'os contratos') })
  const [editingTemplate, setEditingTemplate] = useState<Overview['templates'][number] | 'new'>()
  const [creating, setCreating] = useState(false)
  const [reading, setReading] = useState<Contract>()
  const [signing, setSigning] = useState<Contract>()
  const [notice, setNotice] = useState('')
  const act = useWorkspaceMutation((input: { id: string; action: 'issue' | 'cancel' }) =>
    apiClient.write(`contracts/${encodeURIComponent(input.id)}/${input.action}`, 'PATCH', {}), [key])
  if (overview.isPending) return <Loading label="Carregando contratos…" />
  const data = overview.data
  if (!data) return <section className="panel"><ErrorText error={overview.error} /></section>
  const expiring = data.contracts.filter(item => item.expiring)

  return <div className="page-stack">
    <PageHeading title="Contratos" description="Modelos reutilizáveis, emissão, assinatura e vigências. Regras provisórias."
      action={data.canCreate && data.templates.some(item => item.active) && <Button onClick={() => setCreating(true)}><Plus size={16} /> Redigir contrato</Button>} />
    {notice && <Notice>{notice}</Notice>}
    {expiring.length > 0 && <p className="error-text" role="status">
      {expiring.length} contrato(s) vencem em até {expiryAlertDays} dias: {expiring.map(item => item.title).join(', ')}.</p>}
    <ErrorText error={act.error} />
    {data.contracts.length ? <section className="panel table-panel"><div className="table-scroll" role="region" aria-label="Contratos" tabIndex={0}><table>
      <thead><tr><th scope="col">Contrato</th><th scope="col">Vigência</th><th scope="col">Situação</th><th scope="col">Ações</th></tr></thead>
      <tbody>{data.contracts.map(item => <tr key={item.id}>
        <td><strong>{item.title}</strong><small>{item.counterparty} · {item.templateName} v{item.templateVersion}{item.parentId && ' · aditivo'}</small></td>
        <td>{dateLabel(item.startsOn)} a {dateLabel(item.endsOn)}{item.adjustmentIndex && <small>Reajuste: {item.adjustmentIndex}</small>}</td>
        <td><Badge tone={item.status === 'signed' ? 'green' : 'blue'}>{contractStatuses[item.status]}</Badge>
          {item.signatureRef && <small>{item.signatureRef}</small>}</td>
        <td className="row-actions">
          <Button variant="ghost" onClick={() => setReading(item)}>Ler</Button>
          {item.canIssue && <Button variant="outline" disabled={act.isPending} onClick={() => act.mutate({ id: item.id, action: 'issue' },
            { onSuccess: () => setNotice('Contrato emitido. O texto agora é definitivo.') })}>Emitir</Button>}
          {item.canSign && <Button variant="outline" onClick={() => setSigning(item)}><FileSignature size={15} /> Assinatura</Button>}
          {item.canCancel && <Button variant="ghost" disabled={act.isPending} onClick={() => act.mutate({ id: item.id, action: 'cancel' },
            { onSuccess: () => setNotice('Contrato cancelado.') })}>Cancelar</Button>}
        </td></tr>)}</tbody></table></div></section> :
      <section className="panel"><Empty title="Nenhum contrato" description="Crie um modelo e redija o primeiro contrato." /></section>}
    {(data.canEditTemplates || data.templates.length > 0) && <section className="panel page-stack" aria-label="Modelos">
      <div className="record-heading"><h2>Modelos</h2>
        {data.canEditTemplates && <Button variant="outline" onClick={() => setEditingTemplate('new')}><Plus size={16} /> Novo modelo</Button>}</div>
      <ul className="activity-list">{data.templates.map(item => <li key={item.id}>
        <span><strong>{item.name}</strong><small>{contractKinds[item.kind]} · versão {item.version} · {templateVariables(item.body).length} variáveis</small></span>
        {data.canEditTemplates && <Button variant="ghost" onClick={() => setEditingTemplate(item)}>Revisar</Button>}
      </li>)}</ul>
    </section>}
    {editingTemplate && <TemplateEditor template={editingTemplate === 'new' ? undefined : editingTemplate} onClose={() => setEditingTemplate(undefined)} />}
    {creating && <ContractEditor data={data} onClose={() => setCreating(false)} />}
    {signing && <SignatureDialog contract={signing} onClose={() => setSigning(undefined)} />}
    {reading && <Modal wide title={reading.title} description={`${reading.counterparty} · ${contractStatuses[reading.status]}`} onClose={() => setReading(undefined)}>
      <div className="form-body"><p className="record-text">{reading.content}</p>
        <Button variant="outline" className="self-start" onClick={() => printContract(reading)}><Printer size={16} /> Imprimir ou salvar em PDF</Button></div>
    </Modal>}
  </div>
}
