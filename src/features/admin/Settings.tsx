import { CompanySettings } from './CompanySettings'
import { IntegrationsSettings } from './IntegrationsSettings'
import { LgpdSettings } from './LgpdSettings'

export function Settings({ section }: { section: 'empresa' | 'integracoes' | 'lgpd' }) {
  switch (section) {
    case 'empresa': return <CompanySettings />
    case 'integracoes': return <IntegrationsSettings />
    case 'lgpd': return <LgpdSettings />
  }
}
