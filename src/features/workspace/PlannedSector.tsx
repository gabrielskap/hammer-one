import { CheckCircle2 } from 'lucide-react'
import type { Area } from '../../domain/catalog'
import { Badge } from '../../ui/components'
import { icons } from '../../ui/icons'

export function PlannedSector({ area }: { area: Area }) {
  const Icon = icons[area.icon]
  return <div className="page-stack">
    <section className="panel planned-sector-intro">
      <span className="tile-icon tile-mint"><Icon size={24} /></span>
      <Badge tone="blue">Planejado</Badge>
      <h1>{area.name}</h1><p>{area.description}</p>
    </section>
    <section className="panel planned-sector-next">
      <h2>O que precisa ser definido</h2>
      <ul>{area.next.map(item => <li key={item}><CheckCircle2 size={17} />{item}</li>)}</ul>
    </section>
  </div>
}
