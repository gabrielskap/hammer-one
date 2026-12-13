import { useQuery } from '@tanstack/react-query'
import { CalendarClock, ChevronDown, FileSignature, FileText, Plus, Printer } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { z } from 'zod'
import { useWorkspaceMutation } from '../../api/client'
import { apiClient } from '../../api/http-client'
import { useApp } from '../../app/context'
import {
  contractKinds, contractStatuses, expiryAlertDays, templateVariables, type ContractInput, type ContractKind,
} from '../../domain/contracts'
import { documentHtml, variableLabel } from '../../domain/contractTemplate'
import { companyToContractValues } from '../../domain/settings-modules'
import { Badge, Button, Empty, ErrorText, Field, Loading, Modal, ModalClose, Notice, PageHeading } from '../../ui/components'
import { DatePicker } from '../../ui/DatePicker'
import { Select } from '../../ui/Select'
import { dateLabel } from '../records/Records'
import { ContractDocument } from './ContractDocument'
import './contracts.css'
import { TemplateDesigner } from './TemplateDesigner'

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

function ContractEditor({ data, onClose }: { data: Overview; onClose: () => void }) {
  const { state } = useApp()
  const active = data.templates.filter(item => item.active)
  const issued = data.contracts.filter(item => item.status === 'issued' || item.status === 'signed')
  const [form, setForm] = useState<ContractInput>({ templateId: active[0]?.id ?? '', title: '', counterparty: '', unitId: data.units[0]?.id ?? '',
    startsOn: '', endsOn: '', adjustmentIndex: '', values: {} })
  const template = active.find(item => item.id === form.templateId)
  const companyValues = companyToContractValues(state.companyProfile)
  const templateVars = template ? templateVariables(template.body) : []
  const canImportCompany = Boolean(template && templateVars.some(name => Boolean(companyValues[name])))
  const save = useWorkspaceMutation(() => apiClient.write('contracts', 'POST', { ...form, parentId: form.parentId || undefined }), [key])
  const set = (patch: Partial<ContractInput>) => setForm(current => ({ ...current, ...patch }))
  function importCompany() {
    const imported: Record<string, string> = {}
    for (const name of templateVars) {
      if (companyValues[name]) imported[name] = companyValues[name]
    }
    set({ values: { ...form.values, ...imported } })
  }
  return <Modal size="lg" title="Redigir contrato" description="O texto é preenchido a partir do modelo; após a emissão ele não muda mais." pending={save.isPending} onClose={onClose}
    footer={<>
      <ModalClose asChild><Button variant="outline" disabled={save.isPending}>Cancelar</Button></ModalClose>
      <Button loading={save.isPending} disabled={!template} onClick={() => save.mutate(undefined, { onSuccess: onClose })}>
        {save.isPending ? 'Salvando…' : 'Salvar rascunho'}
      </Button>
    </>}
  >
    <div className="form-body contract-dialog-body">
      {canImportCompany && <div className="settings-actions">
        <Button variant="outline" onClick={importCompany}>Importar dados da empresa</Button>
      </div>}
      <div className="form-grid">
        <Field label="Título" className="form-span"><input maxLength={120} value={form.title} onChange={event => set({ title: event.target.value })} /></Field>
        <Select label="Modelo" value={form.templateId} onValueChange={nextValue => set({ templateId: nextValue, values: {} })} searchable
          options={active.map(item => ({ value: item.id, label: item.name, badge: `v${item.version}` }))} />
        <Field label="Contraparte"><input maxLength={120} value={form.counterparty} onChange={event => set({ counterparty: event.target.value })} /></Field>
        <Select label="Unidade responsável" value={form.unitId} onValueChange={nextValue => set({ unitId: nextValue })} searchable
          options={data.units.map(unit => ({ value: unit.id, label: unit.name }))} />
        <DatePicker label="Início da vigência" value={form.startsOn} onValueChange={nextDate => set({ startsOn: nextDate })} />
        <DatePicker label="Fim da vigência" value={form.endsOn} onValueChange={nextDate => set({ endsOn: nextDate })} />
        <Field label="Índice de reajuste"><input maxLength={40} placeholder="IPCA, IGP-M…" value={form.adjustmentIndex} onChange={event => set({ adjustmentIndex: event.target.value })} /></Field>
        <Select label="Aditivo de" value={form.parentId ?? ''} onValueChange={nextValue => set({ parentId: nextValue })} searchable
          options={[{ value: '', label: 'Contrato novo' }, ...issued.map(item => ({ value: item.id, label: item.title }))]} />
        {template && templateVariables(template.body).map(name => <Field key={name} label={variableLabel(name)}>
          <input maxLength={2000} value={form.values[name] ?? ''} onChange={event => set({ values: { ...form.values, [name]: event.target.value } })} /></Field>)}
      </div>
      <ErrorText error={save.error} />
    </div>
  </Modal>
}

function printContract(contract: Contract) {
  const page = window.open('', '_blank')
  if (!page) return
  page.document.write(documentHtml(contract.content, contract.title))
  page.document.close()
  page.print()
}

function SignatureDialog({ contract, onClose }: { contract: Contract; onClose: () => void }) {
  const [signedOn, setSignedOn] = useState(new Date().toISOString().slice(0, 10))
  const [reference, setReference] = useState('')
  const sign = useWorkspaceMutation(() => apiClient.write(`contracts/${encodeURIComponent(contract.id)}/signature`, 'PATCH', { signedOn, reference }), [key])
  return <Modal title="Registrar assinatura" description="Informe a data e a referência do envelope ou do protocolo de assinatura." pending={sign.isPending} onClose={onClose}
    footer={<>
      <ModalClose asChild><Button variant="outline" disabled={sign.isPending}>Cancelar</Button></ModalClose>
      <Button loading={sign.isPending} disabled={reference.trim().length < 3} onClick={() => sign.mutate(undefined, { onSuccess: onClose })}>
        {sign.isPending ? 'Registrando…' : 'Registrar'}
      </Button>
    </>}
  >
    <div className="form-body contract-dialog-body"><div className="form-grid">
      <DatePicker label="Assinado em" value={signedOn} onValueChange={setSignedOn} />
      <Field label="Referência"><input maxLength={120} value={reference} onChange={event => setReference(event.target.value)} /></Field>
    </div><ErrorText error={sign.error} />
    </div>
  </Modal>
}

/** Fase 3 (regras provisórias): modelos versionados, emissão com texto imutável, assinatura e alerta de vigência. */
export function ContractsPage() {
  const overview = useQuery({ queryKey: key, networkMode: 'always', queryFn: () => apiClient.readJson('contracts', overviewSchema, 'os contratos') })
  // A tela de modelos fica no endereço (?modelo=novo ou ?modelo=<id>): voltar no navegador volta para a lista.
  const [params, setParams] = useSearchParams()
  const editingTemplate = params.get('modelo')
  const openTemplate = (id: string | null) => setParams(current => {
    const next = new URLSearchParams(current)
    if (id) next.set('modelo', id)
    else next.delete('modelo')
    return next
  })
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

  if (editingTemplate && data.canEditTemplates) {
    const template = editingTemplate === 'novo' ? undefined : data.templates.find(item => item.id === editingTemplate)
    if (editingTemplate !== 'novo' && !template) return <section className="panel">
      <Empty title="Modelo não encontrado" description="O modelo pode ter sido removido." action={<Button variant="outline" onClick={() => openTemplate(null)}>Voltar para contratos</Button>} />
    </section>
    return <TemplateDesigner key={editingTemplate} template={template} onClose={() => openTemplate(null)}
      onSaved={message => { setNotice(message); openTemplate(null) }} />
  }

  const hasActiveTemplate = data.templates.some(item => item.active)
  const canDraft = data.canCreate && hasActiveTemplate
  const showTemplates = data.canEditTemplates || data.templates.length > 0
  const showPrimaryTemplateAction = data.canEditTemplates && !hasActiveTemplate
  const contractCount = data.contracts.length
  const expiryCount = expiring.length
  const statusTones = { draft: 'neutral', issued: 'blue', signed: 'green', cancelled: 'danger' } as const

  return <div className="page-stack contracts-page">
    <PageHeading title="Contratos" description="Gerencie documentos, modelos reutilizáveis, assinaturas e vigências."
      action={canDraft ? <Button onClick={() => setCreating(true)}><Plus size={17} /> Redigir contrato</Button> :
        showPrimaryTemplateAction ? <Button onClick={() => openTemplate('novo')}><Plus size={17} /> Novo modelo</Button> : undefined} />

    {notice && <Notice>{notice}</Notice>}
    {expiryCount > 0 && <details className="contracts-expiry">
      <summary>
        <CalendarClock size={18} aria-hidden="true" />
        <span>
          <strong>{expiryCount === 1 ? '1 contrato com vigência a revisar' : expiryCount + ' contratos com vigência a revisar'}</strong>
          <small>Vencidos ou com vencimento em até {expiryAlertDays} dias.</small>
        </span>
        <ChevronDown size={16} className="contracts-expiry-chevron" aria-hidden="true" />
      </summary>
      <ul>{expiring.map(item => <li key={item.id}><strong>{item.title}</strong><span>{dateLabel(item.endsOn)}</span></li>)}</ul>
    </details>}
    <ErrorText error={act.error} />

    <div className={'contracts-layout' + (showTemplates ? ' contracts-layout-with-models' : '')}>
      <section className="panel contracts-list" aria-label="Documentos">
        <div className="panel-heading contracts-section-heading">
          <h2>Documentos</h2>
          {contractCount > 0 && <span className="contracts-count">{contractCount} {contractCount === 1 ? 'contrato' : 'contratos'}</span>}
        </div>
        {contractCount ? <table className="contracts-table" role="table" aria-label="Contratos">
          <thead role="rowgroup"><tr role="row">
            <th role="columnheader" scope="col">Contrato</th>
            <th role="columnheader" scope="col">Vigência</th>
            <th role="columnheader" scope="col">Situação</th>
            <th role="columnheader" scope="col">Ações</th>
          </tr></thead>
          <tbody role="rowgroup">{data.contracts.map(item => <tr key={item.id} role="row">
            <td role="cell" className="contracts-identity">
              <strong>{item.title}</strong>
              <small>{item.counterparty}</small>
              <small>{item.templateName} · v{item.templateVersion}{item.parentId && ' · Aditivo'}</small>
            </td>
            <td role="cell">
              <span className="contracts-cell-label" aria-hidden="true">Vigência</span>
              <span>{dateLabel(item.startsOn)} a {dateLabel(item.endsOn)}</span>
              {item.adjustmentIndex && <small>Reajuste · {item.adjustmentIndex}</small>}
            </td>
            <td role="cell">
              <span className="contracts-cell-label" aria-hidden="true">Situação</span>
              <Badge tone={statusTones[item.status]}>{contractStatuses[item.status]}</Badge>
              {item.signatureRef && <small>{item.signatureRef}</small>}
            </td>
            <td role="cell" className="contracts-actions-cell">
              <div className="contracts-row-actions">
                <Button variant="outline" onClick={() => setReading(item)}>Ler</Button>
                {item.canIssue && <Button variant="outline" disabled={act.isPending} onClick={() => act.mutate({ id: item.id, action: 'issue' },
                  { onSuccess: () => setNotice('Contrato emitido. O texto agora é definitivo.') })}>Emitir</Button>}
                {item.canSign && <Button variant="outline" onClick={() => setSigning(item)}><FileSignature size={15} /> Assinatura</Button>}
                {item.canCancel && <Button variant="ghost" disabled={act.isPending} onClick={() => act.mutate({ id: item.id, action: 'cancel' },
                  { onSuccess: () => setNotice('Contrato cancelado.') })}>Cancelar</Button>}
              </div>
            </td>
          </tr>)}</tbody>
        </table> : <Empty title="Nenhum contrato" description={canDraft ? 'Use um modelo ativo para redigir o primeiro contrato.' :
          data.canCreate && data.canEditTemplates ? 'Crie um modelo para começar a redigir contratos.' :
          data.canCreate ? 'Um modelo ativo é necessário para redigir contratos.' : 'Os contratos disponíveis para sua conta aparecerão aqui.'} />}
      </section>

      {showTemplates && <section className="panel contracts-models" aria-label="Modelos">
        <div className="panel-heading contracts-section-heading">
          <h2>Modelos</h2>
          {data.canEditTemplates && !showPrimaryTemplateAction &&
            <Button variant="outline" onClick={() => openTemplate('novo')}><Plus size={16} /> Novo modelo</Button>}
        </div>
        {data.templates.length ? <ul className="contracts-model-list">{data.templates.map(item => {
          const variables = templateVariables(item.body).length
          return <li key={item.id}>
            <span className="tile-icon tile-mint" aria-hidden="true"><FileText size={17} /></span>
            <div className="contracts-model-info">
              <strong>{item.name}</strong>
              <small>{contractKinds[item.kind]} · v{item.version}</small>
              <small>{variables} {variables === 1 ? 'campo variável' : 'campos variáveis'}</small>
              {!item.active && <Badge>Inativo</Badge>}
            </div>
            {data.canEditTemplates && <Button variant="ghost" onClick={() => openTemplate(item.id)}>Revisar</Button>}
          </li>
        })}</ul> : <Empty title="Nenhum modelo" description="Os modelos guardam cláusulas e campos para reutilizar em novos contratos." />}
      </section>}
    </div>

    {creating && <ContractEditor data={data} onClose={() => setCreating(false)} />}
    {signing && <SignatureDialog contract={signing} onClose={() => setSigning(undefined)} />}
    {reading && <Modal size="xl" title={reading.title} description={`${reading.counterparty} · ${contractStatuses[reading.status]}`}
      bodyLabel="Documento do contrato" onClose={() => setReading(undefined)}
      footer={<>
        <ModalClose asChild><Button variant="outline">Fechar</Button></ModalClose>
        <Button onClick={() => printContract(reading)}><Printer size={16} /> Imprimir ou salvar em PDF</Button>
      </>}>
      <div className="form-body contract-dialog-body">
        <div className="paper-scroll paper-reading"><ContractDocument content={reading.content} /></div>
      </div>
    </Modal>}
  </div>
}
