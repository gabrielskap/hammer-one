import { useState } from 'react'
import { api, useDemoMutation } from '../../api/client'
import { useApp } from '../../app/context'
import { orgAttributes } from '../../domain/access'
import type { Activity, Approval } from '../../domain/model'
import { Badge, Button, Empty, ErrorText, Modal, Notice, PageHeading } from '../../ui/components'
import { icons } from '../../ui/icons'

const eventIcons = { users: icons.people, profiles: icons.shield, organization: icons.org, settings: icons.settings, approvals: icons.approvals }

export function ActivityList({ events, timeZone }: { events: Activity[]; timeZone: string }) {
  const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone })
  if (!events.length) return <Empty title="Sem atividade" description="As alterações da demonstração aparecerão aqui." />
  return <ul className="activity-list">{events.map(event => {
    const Icon = eventIcons[event.category]
    return <li key={event.id}><span className="tile-icon tile-mint"><Icon size={16} /></span>
      <span><strong>{event.title}</strong><small>{event.detail}</small></span>
      <time dateTime={event.at}>{date.format(new Date(event.at))}</time>
    </li>
  })}</ul>
}

export function Audit() {
  const { state } = useApp()
  const [filter, setFilter] = useState('all')
  const categories = { all: 'Todas', users: 'Usuários', profiles: 'Perfis', organization: 'Organização', settings: 'Configurações', approvals: 'Aprovações' }
  return <div className="page-stack">
    <PageHeading title="Auditoria local" description="Veja as últimas alterações da demonstração armazenadas neste navegador." />
    <div className="tabs" aria-label="Filtrar atividade">{Object.entries(categories).map(([key, label]) => <button type="button" key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>)}</div>
    <section className="panel"><ActivityList timeZone={state.settings.timeZone} events={state.activity.filter(event => filter === 'all' || event.category === filter)} /></section>
  </div>
}

const statuses = { pending: 'Pendente', approved: 'Aprovada', returned: 'Devolvida' }

export function Approvals() {
  const { state, user, can } = useApp()
  const [filter, setFilter] = useState<string>('all')
  const [selected, setSelected] = useState<Approval>()
  const [notice, setNotice] = useState('')
  const mutation = useDemoMutation(async (status: 'approved' | 'returned') => {
    if (selected) await api.reviewApproval(user.id, selected.id, status)
  })
  const list = state.approvals.filter(item => filter === 'all' || item.status === filter)

  async function review(status: 'approved' | 'returned') {
    try {
      await mutation.mutateAsync(status)
      setNotice(status === 'approved' ? 'Solicitação aprovada na demonstração.' : 'Solicitação devolvida na demonstração.')
      setSelected(undefined)
    } catch { /* mutation state holds the error */ }
  }

  return <div className="page-stack">
    <PageHeading title="Aprovações" description="Exercite a análise de solicitações fictícias e a restrição de autoaprovação." />
    {notice && <Notice>{notice}</Notice>}
    <div className="tabs" aria-label="Filtrar solicitações">{Object.entries({ all: 'Todas', ...statuses }).map(([key, label]) => <button type="button" key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>)}</div>
    <section className="panel table-panel">
      {list.length ? <div className="table-scroll"><table><thead><tr><th>Solicitação</th><th>Responsável</th><th>Status</th><th>Ações</th></tr></thead>
        <tbody>{list.map(item => {
          const owner = state.users.find(person => person.id === item.ownerId)
          const target = { ...orgAttributes(owner?.organizationId ?? '', state.org), owner: item.ownerId }
          return <tr key={item.id}><td><strong>{item.title}</strong><small>{item.team}</small></td><td>{owner?.name ?? 'Conta indisponível'}</td>
            <td><Badge tone={item.status === 'pending' ? 'amber' : item.status === 'approved' ? 'green' : 'neutral'}>{statuses[item.status]}</Badge></td>
            <td>{item.status !== 'pending' ? '—' : can('approvals', 'approve', target) ?
              <Button variant="outline" onClick={() => { mutation.reset(); setNotice(''); setSelected(item) }}>Analisar</Button> :
              <span className="muted">{item.ownerId === user.id ? 'Autoaprovação bloqueada' : 'Somente consulta'}</span>}</td></tr>
        })}</tbody></table></div> : <Empty title="Sem solicitações" description="Selecione outro status para consultar a demonstração." />}
    </section>
    {selected && <Modal title="Analisar solicitação demo" description={selected.title} onClose={() => { if (!mutation.isPending) setSelected(undefined) }}>
      <div className="form-body">
        <ErrorText error={mutation.error} />
        <div className="form-footer"><Button variant="outline" disabled={mutation.isPending} onClick={() => void review('returned')}>Devolver</Button><Button disabled={mutation.isPending} onClick={() => void review('approved')}>Aprovar</Button></div>
      </div>
    </Modal>}
  </div>
}
