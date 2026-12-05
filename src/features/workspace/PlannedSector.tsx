import { CheckCircle2 } from 'lucide-react'
import { Badge } from '../../ui/components'
import { icons } from '../../ui/icons'

export function PlannedSector({ title, description, icon, next }: {
  title: string; description: string; icon: keyof typeof icons; next?: readonly string[]
}) {
  const Icon = icons[icon]
  return <div className="page-stack">
    <section className="panel planned-sector-intro">
      <span className="tile-icon tile-mint"><Icon size={24} /></span>
      <Badge tone="blue">Planejado</Badge>
      <h1>{title}</h1><p>{description}</p>
    </section>
    {next && <section className="panel planned-sector-next">
      <h2>O que precisa ser definido</h2>
      <ul>{next.map(item => <li key={item}><CheckCircle2 size={17} />{item}</li>)}</ul>
    </section>}
  </div>
}
