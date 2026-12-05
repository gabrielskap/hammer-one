import { ArrowUpRight, CheckCircle2, Search } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../../app/context'
import { areas, isDemoArea } from '../../domain/catalog'
import type { Area } from '../../domain/catalog'
import { Badge, Empty, LinkButton, normalize, PageHeading } from '../../ui/components'
import { icons } from '../../ui/icons'

export function ModuleCatalog() {
  const { links, mode } = useApp()
  const [group, setGroup] = useState('Todos')
  const [search, setSearch] = useState('')
  const available = areas.filter(area => links.some(item => item.id === area.id))
  const groups = ['Todos', ...new Set(available.map(area => area.group))]
  const visible = available.filter(area => (group === 'Todos' || area.group === group) && normalize(`${area.name} ${area.description}`).includes(normalize(search)))
    .sort((left, right) => Number(isDemoArea(right.id)) - Number(isDemoArea(left.id)))
  return <div className="page-stack">
    <PageHeading title="Módulos" description="Explore as áreas disponíveis e consulte o que está em planejamento." />
    <div className="filter-line">
      <div className="tabs" aria-label="Grupo de módulos">{groups.map(item => <button type="button" key={item} aria-pressed={group === item} onClick={() => setGroup(item)}>{item}</button>)}</div>
      <label className="filter-search"><Search size={17} /><input type="search" aria-label="Filtrar módulos" value={search} onChange={event => setSearch(event.target.value)} placeholder="Filtrar módulos…" /></label>
    </div>
    {visible.length ? <div className="module-grid">{visible.map(area => {
      const Icon = icons[area.icon]
      return <Link className="panel module-card" key={area.id} to={`/modulos/${area.id}`}>
        <div><span className="tile-icon tile-mint"><Icon size={21} /></span><ArrowUpRight size={18} /></div>
        <h2>{area.name}</h2><p>{area.description}</p>
        {isDemoArea(area.id) ? <Badge tone="green">{mode === 'pilot' ? 'Disponível' : 'Em demonstração'}</Badge> : <Badge>Planejado</Badge>}
      </Link>
    })}</div> : <div className="panel"><Empty title="Nenhum módulo encontrado" description="Revise o filtro ou confira os acessos disponíveis para sua conta." /></div>}
  </div>
}

export function PlannedModule({ area }: { area: Area }) {
  const Icon = icons[area.icon]
  return <div className="page-stack">
    <LinkButton to="/modulos" back>Catálogo de módulos</LinkButton>
    <section className="panel module-intro">
      <span className="tile-icon tile-mint"><Icon size={24} /></span>
      <Badge tone="blue">Planejado</Badge>
      <h1>{area.name}</h1><p>{area.description}</p>
    </section>
    <section className="panel module-next">
      <h2>O que precisa ser definido</h2>
      <ul>{area.next.map(item => <li key={item}><CheckCircle2 size={17} />{item}</li>)}</ul>
      <p className="muted">
        {area.id === 'rh-dp' ? 'O processamento de folha e as obrigações oficiais ficam para etapas futuras de desenvolvimento e homologação.' :
            'Esta área apresenta o escopo inicial. As operações serão implementadas após o levantamento dos processos.'}
      </p>
    </section>
  </div>
}
