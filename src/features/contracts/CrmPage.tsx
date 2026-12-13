import { useQuery } from '@tanstack/react-query'
import { Mail, Plus } from 'lucide-react'
import { useState } from 'react'
import { useWorkspaceMutation } from '../../api/client'
import { apiClient } from '../../api/http-client'
import { useApp } from '../../app/context'
import { activeDate } from '../../domain/access'
import { openStages, type DealStage } from '../../domain/contracts'
import { crmEntrySchema, crmOverviewSchema, crmStageLabels, type CrmEntry, type CrmEntryTransition, type Deal } from '../../domain/crm'
import { Button, Empty, ErrorText, Loading, Modal, Notice, PageHeading } from '../../ui/components'
import { CrmFormDialog, crmEntriesKey, crmKey, type CrmForm } from '../crm/CrmForms'
import { CommercialOverview, describeEntry, DetailList, Directory, EntryList } from '../crm/CrmRecords'
import { amount, displayDate, displayMonth, money } from '../crm/crmView'
import { Forecast, Pipeline } from '../crm/Pipeline'
import '../crm/crm.css'

const headings: Record<string, [string, string]> = {
  'visao-geral': ['Visão geral comercial', 'Acompanhe as vendas, a previsão de fechamento e as metas do mês.'],
  oportunidades: ['Clientes e oportunidades', 'Acompanhe o pipeline comercial e priorize os próximos fechamentos.'],
  clientes: ['Clientes e contas', 'Consulte empresas, contatos e o histórico comercial.'],
  propostas: ['Propostas comerciais', 'Gerencie propostas vinculadas às oportunidades e acompanhe suas versões.'],
  atividades: ['Atividades e follow-ups', 'Organize reuniões, ligações e tarefas comerciais.'],
}

type Selection = { kind: 'deal' | 'client' | 'entry'; id: string }

export function CrmPage({ kind = 'oportunidades' }: { kind?: string }) {
  const { state } = useApp()
  const today = activeDate(state.settings.timeZone)
  const [selected, setSelected] = useState<Selection>()
  const overview = useQuery({ queryKey: crmKey, networkMode: 'always', queryFn: () => apiClient.readJson('crm', crmOverviewSchema, 'o CRM') })
  const records = useQuery({ queryKey: crmEntriesKey, networkMode: 'always', enabled: Boolean(overview.data) && (kind !== 'oportunidades' || Boolean(selected)),
    queryFn: () => apiClient.readJson('crm/records', crmEntrySchema.array(), 'os registros comerciais'), retry: false })
  const [form, setForm] = useState<CrmForm>()
  const [notice, setNotice] = useState('')
  const move = useWorkspaceMutation((input: { id: string; stage: DealStage }) =>
    apiClient.write(`crm/deals/${encodeURIComponent(input.id)}/stage`, 'PATCH', { stage: input.stage, lostReason: '' }), [crmKey])
  const transition = useWorkspaceMutation((input: { id: string; status: CrmEntryTransition }) =>
    apiClient.write(`crm/records/${encodeURIComponent(input.id)}/status`, 'PATCH', { status: input.status }), [crmKey])
  if (overview.isPending) return <Loading label="Carregando CRM…" />
  const data = overview.data
  if (!data) return <section className="panel form-body"><ErrorText error={overview.error} />
    <Button variant="outline" onClick={() => void overview.refetch()}>Tentar novamente</Button></section>

  const entries = records.data ?? []
  const units = new Set(data.units.map(unit => unit.id))
  const clientNames = new Map(data.clients.map(client => [client.id, client.name]))
  const clientName = (deal: Deal) => clientNames.get(deal.clientId) ?? 'Cliente indisponível'
  const ownerName = (deal: Deal) => deal.ownerName || state.users.find(user => user.id === deal.ownerId)?.name || 'Responsável indisponível'
  const relationship = (entry: CrmEntry) => entry.kind === 'proposal' ?
    data.deals.find(deal => deal.id === entry.dealId)?.title ?? 'Oportunidade indisponível' :
    clientNames.get(entry.clientId ?? '') ?? 'Cliente indisponível'
  const deal = selected?.kind === 'deal' ? data.deals.find(row => row.id === selected.id) : undefined
  const client = selected?.kind === 'client' ? data.clients.find(row => row.id === selected.id) : undefined
  const entry = selected?.kind === 'entry' ? entries.find(row => row.id === selected.id) : undefined

  function open(row: Selection) {
    transition.reset()
    setSelected(row)
  }

  function changeStage(row: Deal, stage: DealStage) {
    setNotice('')
    if (stage === 'lost') { setForm({ kind: 'loss', deal: row }); return }
    move.mutate({ id: row.id, stage }, { onSuccess: () => setNotice(`Oportunidade movida para ${crmStageLabels[stage]}.`) })
  }

  function create(label: string, value: CrmForm, outlined = false) {
    return <Button variant={outlined ? 'outline' : 'primary'} onClick={() => { setNotice(''); setForm(value) }}>
      <Plus size={16} aria-hidden="true" />{label}
    </Button>
  }

  function closeDetails() { if (!transition.isPending) setSelected(undefined) }
  const actions = data.canCreate && (kind === 'oportunidades' ? <>
    {create('Cliente', { kind: 'client' }, true)}{data.clients.length > 0 && create('Oportunidade', { kind: 'deal' })}
  </> : kind === 'clientes' ? create('Cliente', { kind: 'client' }) : records.data && (kind === 'propostas' ?
    data.deals.some(row => units.has(row.unitId)) && create('Proposta', { kind: 'proposal' }) : kind === 'atividades' ?
      data.clients.some(row => units.has(row.unitId)) && create('Atividade', { kind: 'activity' }) : create('Meta de vendas', { kind: 'goal' })))
  const [title, description] = headings[kind] ?? headings.oportunidades

  return <section className="page-stack crm-page">
    <PageHeading title={title} description={description} action={<div className="crm-actions">{actions}</div>} />
    {notice && <Notice>{notice}</Notice>}
    <ErrorText error={overview.error ?? move.error} />
    {kind !== 'oportunidades' && records.isError && <ErrorText error={records.error} />}
    {kind === 'oportunidades' ? <Pipeline rows={data.deals} today={today} clientName={clientName} ownerName={ownerName}
      onOpen={row => open({ kind: 'deal', id: row.id })} canMove={row => row.canMove && openStages.includes(row.stage)}
      onMove={changeStage} moving={move.isPending} /> : kind === 'clientes' ?
      <Directory clients={data.clients} onOpen={row => open({ kind: 'client', id: row.id })} /> : kind === 'visao-geral' ?
        <CommercialOverview deals={data.deals} goals={entries.filter(row => row.kind === 'goal')} today={today} onOpen={row => open({ kind: 'entry', id: row.id })} /> :
        records.isPending ? <Loading label="Carregando registros comerciais…" /> : records.data &&
          <EntryList entries={entries.filter(row => row.kind === (kind === 'atividades' ? 'activity' : 'proposal'))} agenda={kind === 'atividades'}
            relationship={relationship} onOpen={row => open({ kind: 'entry', id: row.id })} />}
    {kind === 'oportunidades' && !data.deals.length && <Empty title="Nenhuma oportunidade cadastrada" description="Cadastre um cliente e abra a primeira oportunidade." />}

    {!form && deal && <Modal title={deal.title} description="Oportunidade comercial" onClose={closeDetails} placement="right">
      <div className="form-body crm-detail">
        <dl className="crm-detail-grid">
          <div><dt>Cliente</dt><dd>{clientNames.has(deal.clientId) ? <button type="button" className="quiet-link" onClick={() => open({ kind: 'client', id: deal.clientId })}>{clientName(deal)}</button> : clientName(deal)}</dd></div>
          <div><dt>Responsável</dt><dd>{ownerName(deal)}</dd></div>
          <div><dt>Valor</dt><dd>{money(amount(deal))}</dd></div>
          <div><dt>Etapa</dt><dd>{crmStageLabels[deal.stage]}</dd></div>
          <div><dt>Previsão de fechamento</dt><dd><Forecast row={deal} today={today} /></dd></div>
          {deal.closedOn && <div><dt>Data de fechamento</dt><dd>{displayDate(deal.closedOn)}</dd></div>}
          {deal.lostReason && <div><dt>Motivo da perda</dt><dd>{deal.lostReason}</dd></div>}
        </dl>
        {records.data && <DetailList title="Propostas vinculadas" items={entries.filter(row => row.dealId === deal.id).map(row => ({
          id: row.id, title: row.title, details: describeEntry(row), open: () => open({ kind: 'entry', id: row.id }),
        }))} />}
        {records.data && units.has(deal.unitId) && <div className="crm-actions">{create('Proposta', { kind: 'proposal', deal }, true)}</div>}
      </div>
    </Modal>}

    {!form && client && <Modal title={client.name} description="Cliente e conta" onClose={closeDetails} placement="right">
      <div className="form-body crm-detail">
        <dl className="crm-detail-grid">
          <div><dt>Contato</dt><dd>{client.contactName || 'Sem contato cadastrado'}</dd></div>
          <div><dt>E-mail</dt><dd>{client.contactEmail || 'Sem e-mail cadastrado'}</dd></div>
          {client.segment && <div><dt>Segmento</dt><dd>{client.segment}</dd></div>}
          {client.document && <div><dt>CNPJ</dt><dd>{client.document}</dd></div>}
        </dl>
        <DetailList title="Oportunidades" items={data.deals.filter(row => row.clientId === client.id).map(row => ({ id: row.id, title: row.title,
          details: `${crmStageLabels[row.stage]} · ${money(amount(row))}`, open: () => open({ kind: 'deal', id: row.id }) }))} />
        {records.data && <DetailList title="Histórico de propostas e atividades" items={entries.filter(row => row.clientId === client.id ||
          data.deals.some(related => related.id === row.dealId && related.clientId === client.id)).map(row => ({ id: row.id, title: row.title,
          details: describeEntry(row), open: () => open({ kind: 'entry', id: row.id }) }))} />}
        <div className="crm-actions">
          {data.canCreate && create('Oportunidade', { kind: 'deal', client }, true)}
          {records.data && units.has(client.unitId) && create('Atividade', { kind: 'activity', client })}
        </div>
      </div>
    </Modal>}

    {!form && entry && <EntryDetail entry={entry} entries={entries} relationship={relationship(entry)} canRevise={units.has(entry.unitId) &&
      data.deals.some(row => row.id === entry.dealId)} onClose={closeDetails} onOpen={row => open({ kind: 'entry', id: row.id })}
      onRevise={() => setForm({ kind: 'proposal', source: entry })} pending={transition.isPending} error={transition.error}
      onChange={status => transition.mutate({ id: entry.id, status })} />}

    {form && <CrmFormDialog form={form} data={data} today={today} onClose={() => setForm(undefined)} onSaved={() => {
      setNotice(form.kind === 'loss' ? 'Perda registrada.' : 'Registro comercial salvo.')
      setForm(undefined)
    }} />}
  </section>
}

function EntryDetail({ entry, entries, relationship, canRevise, onClose, onOpen, onRevise, pending, error, onChange }: {
  entry: CrmEntry; entries: CrmEntry[]; relationship: string; canRevise: boolean; onClose: () => void; onOpen: (row: CrmEntry) => void
  onRevise: () => void; pending: boolean; error: unknown; onChange: (status: CrmEntryTransition) => void
}) {
  const proposal = entry.kind === 'proposal'
  const activity = entry.kind === 'activity'
  const related = [entry]
  if (proposal) {
    let previous = entries.find(row => row.id === entry.previousId)
    while (previous && !related.includes(previous)) {
      related.push(previous)
      const previousId = previous.previousId
      previous = entries.find(row => row.id === previousId)
    }
    let next = entries.find(row => row.previousId === entry.id)
    while (next && !related.includes(next)) {
      related.push(next)
      const currentId = next.id
      next = entries.find(row => row.previousId === currentId)
    }
  }
  return <Modal title={entry.title} description={describeEntry(entry)} onClose={onClose} placement="right">
    <div className="form-body crm-detail">
      <dl className="crm-detail-grid">
        {(proposal || activity) && <div><dt>{proposal ? 'Oportunidade' : 'Cliente'}</dt><dd>{relationship}</dd></div>}
        {!activity && <div><dt>{proposal ? 'Valor' : 'Meta'}</dt><dd>{money(amount(entry))}</dd></div>}
        {entry.date && <div><dt>{proposal ? 'Validade' : activity ? 'Data da atividade' : 'Mês de referência'}</dt>
          <dd>{entry.kind === 'goal' ? displayMonth(entry.date) : displayDate(entry.date)}</dd></div>}
        {entry.recipient && <div><dt>Destinatário</dt><dd>{entry.recipient}</dd></div>}
        {entry.sentOn && <div><dt>Data do envio</dt><dd>{displayDate(entry.sentOn)}</dd></div>}
      </dl>
      {entry.notes && <section className="crm-detail-section"><h3>{proposal ? 'Texto da proposta' : 'Observações'}</h3><p className="crm-long-text">{entry.notes}</p></section>}
      {related.length > 1 && <DetailList title="Histórico de versões" items={related.filter(row => row !== entry).sort((a, b) => b.revision - a.revision)
        .map(row => ({ id: row.id, title: row.title, details: describeEntry(row), open: () => onOpen(row) }))} />}
      <ErrorText error={error} />
      <div className="crm-actions crm-detail-actions">
        {proposal && canRevise && !entry.superseded && <Button variant="outline" disabled={pending} onClick={onRevise}><Plus size={15} />Nova versão</Button>}
        {entry.canUpdate && entry.status === 'draft' && <>
          {entry.recipient && <a className="button button-outline" href={`mailto:${encodeURIComponent(entry.recipient).replace('%40', '@')}?subject=${encodeURIComponent(entry.title)}&body=${encodeURIComponent(entry.notes)}`}><Mail size={15} />Abrir e-mail</a>}
          <Button disabled={pending} onClick={() => onChange('sent')}>Registrar envio</Button>
        </>}
        {entry.canUpdate && entry.status === 'sent' && <>
          <Button variant="outline" disabled={pending} onClick={() => onChange('declined')}>Registrar recusa</Button>
          <Button disabled={pending} onClick={() => onChange('accepted')}>Registrar aceite</Button>
        </>}
        {entry.canUpdate && entry.status === 'pending' && <Button disabled={pending} onClick={() => onChange('done')}>Concluir atividade</Button>}
      </div>
    </div>
  </Modal>
}
