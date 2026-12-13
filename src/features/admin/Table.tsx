import type { ReactNode } from 'react'
import { useState } from 'react'
import { ChevronLeft, ChevronRight, Search } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { Empty, IconButton, normalize } from '../../ui/components'
import { Select } from '../../ui/Select'

const pageSize = 8

export function DirectoryTable<T extends { id: string; active: boolean }>({ items, searchable, columns, row, label }: {
  items: T[]; searchable: (item: T) => string; columns: string[]; row: (item: T) => ReactNode; label: string
}) {
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [page, setPage] = useState(0)
  const [params, setParams] = useSearchParams()
  const recordId = params.get('registro')
  const filtered = recordId ? items.filter(item => item.id === recordId) :
    items.filter(item => normalize(searchable(item)).includes(normalize(search)) &&
    (status === 'all' || item.active === (status === 'active')))
  const lastPage = Math.max(0, Math.ceil(filtered.length / pageSize) - 1)
  const currentPage = Math.min(page, lastPage)
  const start = currentPage * pageSize
  return <section className="panel table-panel" aria-label={label}>
    {recordId ? <div className="table-tools">
      <p className="muted">Registro selecionado pela busca.</p>
      <button type="button" className="quiet-link" onClick={() => {
        const next = new URLSearchParams(params)
        next.delete('registro')
        setSearch('')
        setStatus('all')
        setPage(0)
        setParams(next, { replace: true })
      }}>Ver todos os registros</button>
    </div> : <div className="table-tools">
      <label className="filter-search"><Search size={17} /><input type="search" aria-label={`Buscar em ${label}`} placeholder="Buscar…" value={search} onChange={event => { setSearch(event.target.value); setPage(0) }} /></label>
      <Select className="select-compact" aria-label="Filtrar por status" value={status} onValueChange={nextValue => { setStatus(nextValue); setPage(0) }}
        options={[{ value: 'all', label: 'Todos os status' }, { value: 'active', label: 'Ativos' }, { value: 'inactive', label: 'Inativos' }]} />
    </div>}
    {filtered.length ? <div className="table-scroll"><table><thead><tr>{columns.map(head => <th key={head} scope="col">{head}</th>)}</tr></thead>
      <tbody>{filtered.slice(start, start + pageSize).map(item => <tr key={item.id}>{row(item)}</tr>)}</tbody></table></div> :
      <Empty title="Nenhum registro encontrado" description={recordId ? 'Confira os registros disponíveis na lista.' : 'Revise o termo de busca e o filtro de status.'} />}
    <div className="table-pagination"><span>{filtered.length ? `${start + 1}–${Math.min(start + pageSize, filtered.length)} de ${filtered.length}` : '0 registros'}</span>
      <div><IconButton label="Página anterior" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}><ChevronLeft size={18} /></IconButton>
        <IconButton label="Próxima página" disabled={currentPage === lastPage} onClick={() => setPage(currentPage + 1)}><ChevronRight size={18} /></IconButton></div></div>
  </section>
}
