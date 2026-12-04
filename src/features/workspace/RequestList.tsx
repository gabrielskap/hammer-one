import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { requestStatuses } from '../../domain/model'
import type { Approval } from '../../domain/model'
import { Badge } from '../../ui/components'

const filters = ['all', 'pending', 'approved', 'returned'] as const
type Filter = (typeof filters)[number]

export function useRequestList(items: Approval[]) {
  const [status, setStatus] = useState<Filter>('all')
  const [params, setParams] = useSearchParams()
  const selectedId = params.get('registro')
  const rows = items.filter(item => selectedId ? item.id === selectedId : status === 'all' || item.status === status)

  function showAll() {
    const next = new URLSearchParams(params)
    next.delete('registro')
    setStatus('all')
    setParams(next, { replace: true })
  }

  return { rows, selectedId, status, setStatus, showAll }
}

export function RequestListTools({ selectedId, status, setStatus, showAll }: Omit<ReturnType<typeof useRequestList>, 'rows'>) {
  if (selectedId) return <div className="filter-line">
    <p className="muted">Solicitação selecionada.</p>
    <button type="button" className="quiet-link" onClick={showAll}>Ver todas as solicitações</button>
  </div>

  return <div className="tabs" role="group" aria-label="Filtrar solicitações">
    {filters.map(filter => <button type="button" key={filter} aria-pressed={status === filter} onClick={() => setStatus(filter)}>
      {filter === 'all' ? 'Todas' : requestStatuses[filter]}
    </button>)}
  </div>
}

export function RequestStatusBadge({ status }: { status: Approval['status'] }) {
  return <Badge tone={status === 'approved' ? 'green' : status === 'pending' ? 'blue' : 'neutral'}>{requestStatuses[status]}</Badge>
}
