import { useState } from 'react'
import { api, useDemoMutation } from '../../api/client'
import { useApp } from '../../app/context'
import { requestTarget } from '../../domain/requests'
import type { Activity, Approval, RequestDecision } from '../../domain/model'
import { Button, Empty, ErrorText, Modal, Notice, PageHeading } from '../../ui/components'
import { icons } from '../../ui/icons'
import { RequestListTools, RequestStatusBadge, useRequestList } from './RequestList'

const eventIcons = {
  users: icons.people, profiles: icons.shield, organization: icons.org, settings: icons.settings,
  approvals: icons.approvals, requests: icons.inbox, projects: icons.briefcase, tasks: icons.approvals, records: icons.file,
  hours: icons.calendar, imports: icons.upload,
}

export function ActivityList({ events, timeZone }: { events: Activity[]; timeZone: string }) {
  const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone })
  if (!events.length) return <Empty title="Sem atividade" description="As alterações registradas aparecerão aqui." />
  return <ul className="activity-list">{events.map(event => {
    const Icon = eventIcons[event.category]
    return <li key={event.id}><span className="tile-icon tile-mint"><Icon size={16} /></span>
      <span><strong>{event.title}</strong><small>{event.detail}</small></span>
      <time dateTime={event.at}>{date.format(new Date(event.at))}</time>
    </li>
  })}</ul>
}

export function Audit() {
  const { state, mode } = useApp()
  const [filter, setFilter] = useState('all')
  const categories = {
    all: 'Todas', users: 'Usuários', profiles: 'Perfis', organization: 'Organização', settings: 'Configurações',
    requests: 'Solicitações', approvals: 'Aprovações', projects: 'Projetos', tasks: 'Tarefas de projetos', records: 'Registros',
    hours: 'Horas', imports: 'Importações',
  }
  return <div className="page-stack">
    <PageHeading title={mode === 'pilot' ? 'Auditoria' : 'Auditoria local'} description={mode === 'pilot' ?
      'Consulte quem realizou as operações registradas pela API.' :
      'Veja as últimas alterações da demonstração armazenadas neste navegador.'} />
    <div className="tabs" aria-label="Filtrar atividade">{Object.entries(categories).filter(([key]) => mode === 'pilot' || (key !== 'imports' && key !== 'hours'))
      .map(([key, label]) => <button type="button" key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>)}</div>
    <section className="panel"><ActivityList timeZone={state.settings.timeZone} events={state.activity.filter(event => filter === 'all' || event.category === filter)} /></section>
  </div>
}

export function Approvals() {
  const { state, user, can, mode } = useApp()
  const list = useRequestList(state.approvals.filter(item => mode === 'demo' || can('approvals', 'read', requestTarget(state, item))))
  const [selected, setSelected] = useState<Approval>()
  const [notice, setNotice] = useState('')
  const mutation = useDemoMutation(async (status: RequestDecision) => {
    if (selected) await api.reviewApproval(user.id, selected.id, status)
  })
  async function review(status: RequestDecision) {
    try {
      await mutation.mutateAsync(status)
      const outcome = status === 'approved' ? 'aprovada' : 'devolvida'
      setNotice(`Solicitação ${outcome}${mode === 'demo' ? ' na demonstração' : ''}.`)
      setSelected(undefined)
    } catch { /* mutation state holds the error */ }
  }

  return <div className="page-stack">
    <PageHeading title="Aprovações" description={mode === 'pilot' ? 'Analise as solicitações permitidas para sua conta.' :
      'Exercite a análise de solicitações fictícias e a restrição de autoaprovação.'} />
    {notice && <Notice>{notice}</Notice>}
    <RequestListTools {...list} />
    <section className="panel table-panel">
      {list.rows.length ? <div className="table-scroll" role="region" aria-label="Tabela de aprovações" tabIndex={0}><table>
        <thead><tr><th scope="col">Solicitação</th><th scope="col">Responsável</th><th scope="col">Status</th><th scope="col">Ações</th></tr></thead>
        <tbody>{list.rows.map(item => {
          const owner = state.users.find(person => person.id === item.ownerId)
          const target = requestTarget(state, item)
          return <tr key={item.id}><td><strong>{item.title}</strong><small>{item.team}</small></td><td>{owner?.name ?? 'Conta indisponível'}</td>
            <td><RequestStatusBadge status={item.status} /></td>
            <td>{item.status !== 'pending' ? '—' : can('approvals', 'approve', target) ?
              <Button variant="outline" onClick={() => { mutation.reset(); setNotice(''); setSelected(item) }}>Analisar</Button> :
              <span className="muted">{item.ownerId === user.id ? 'Autoaprovação bloqueada' : 'Somente consulta'}</span>}</td></tr>
        })}</tbody></table></div> : <Empty title={list.selectedId ? 'Solicitação indisponível' : 'Sem solicitações'}
          description={list.selectedId ? 'Confira as solicitações disponíveis na lista de aprovações.' : 'Selecione outro status para consultar a lista.'} />}
    </section>
    {selected && <Modal title={mode === 'pilot' ? 'Analisar solicitação' : 'Analisar solicitação demo'} description={selected.title} onClose={() => { if (!mutation.isPending) setSelected(undefined) }}>
      <div className="form-body">
        {selected.description && <p className="request-description">{selected.description}</p>}
        <ErrorText error={mutation.error} />
        <div className="form-footer"><Button variant="outline" disabled={mutation.isPending} onClick={() => void review('returned')}>Devolver</Button><Button disabled={mutation.isPending} onClick={() => void review('approved')}>Aprovar</Button></div>
      </div>
    </Modal>}
  </div>
}
