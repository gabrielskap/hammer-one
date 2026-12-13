import { useState } from 'react'
import { FlaskConical } from 'lucide-react'
import { activeDate, evaluateAccess, orgAttributes, subjectAttributes } from '../../domain/access'
import type { Action } from '../../domain/catalog'
import { actions, resourceById, resources } from '../../domain/catalog'
import { grantSchema, scopeLabels } from '../../domain/model'
import type { Profile } from '../../domain/model'
import { useApp } from '../../app/context'
import { Badge } from '../../ui/components'
import { DatePicker } from '../../ui/DatePicker'
import { Select } from '../../ui/Select'

const resourceOptions = [...new Set(resources.map(resource => resource.group))].flatMap(group =>
  resources.filter(resource => resource.group === group).map(resource => ({
    value: resource.id, label: resource.name, description: group,
  })))

export function Preview({ profile }: { profile: Profile }) {
  const { state, user } = useApp()
  const [subject, setSubject] = useState(user.id)
  const [targetUnit, setTargetUnit] = useState('')
  const [owner, setOwner] = useState('')
  const [resourceId, setResourceId] = useState(profile.grants[0]?.resource ?? 'dashboard')
  const resource = resourceById.get(resourceId) ?? resources[0]
  const [action, setAction] = useState<Action>(resource.actions[0])
  const [date, setDate] = useState(activeDate(state.settings.timeZone))
  const [includeExisting, setIncludeExisting] = useState(false)
  const account = state.users.find(person => person.id === subject)
  const validGrants = profile.grants.filter(grant => grantSchema.safeParse(grant).success)
  const otherProfiles = includeExisting ? state.profiles.filter(item => item.id !== profile.id && account?.profileIds.includes(item.id)) : []
  const result = evaluateAccess(
    [{ ...profile, grants: validGrants }, ...otherProfiles],
    { resource: resource.id, action, target: { ...orgAttributes(targetUnit, state.org), owner: owner || undefined } },
    account ? subjectAttributes(account, state.org) : {},
    date || activeDate(state.settings.timeZone),
    account?.active ?? false,
  )

  return <div className="preview">
    <div className="preview-heading"><FlaskConical size={20} /><div><h3>Simular acesso</h3><p>Teste as regras deste perfil com o usuário e o registro escolhidos.</p></div></div>
    <div className="form-grid">
      <Select label="Usuário simulado" value={subject} onValueChange={setSubject} searchable
        options={state.users.map(item => ({ value: item.id, label: item.name, badge: item.active ? undefined : 'Inativo' }))} />
      <DatePicker label="Data da simulação" value={date} today={activeDate(state.settings.timeZone)} onValueChange={setDate} />
      <Select label="Recurso simulado" value={resourceId} searchable options={resourceOptions} onValueChange={nextValue => {
        const nextResource = resourceById.get(nextValue)
        setResourceId(nextValue)
        if (nextResource) setAction(nextResource.actions[0])
      }} />
      <Select label="Ação simulada" value={action} onValueChange={nextValue => setAction(nextValue as Action)}
        options={resource.actions.map(item => ({ value: item, label: actions[item] }))} />
      <Select label="Unidade do registro" value={targetUnit} onValueChange={setTargetUnit} searchable clearable
        placeholder="Sem unidade"
        options={state.org.map(item => ({ value: item.id, label: item.name, description: scopeLabels[item.type] }))} />
      <Select label="Responsável pelo registro" value={owner} onValueChange={setOwner} searchable clearable
        placeholder="Sem responsável" options={state.users.map(item => ({ value: item.id, label: item.name }))} />
    </div>
    <label className="inline-check"><input type="checkbox" checked={includeExisting} onChange={event => setIncludeExisting(event.target.checked)} /> Incluir os demais perfis atribuídos ao usuário</label>
    {profile.grants.length !== validGrants.length && <p className="muted">Regras incompletas ficam fora da simulação até serem preenchidas.</p>}
    <div className="preview-result" aria-live="polite">
      <Badge tone={result.allowed ? 'green' : 'blue'}>{result.allowed ? 'Acesso permitido' : 'Acesso negado'}</Badge>
      <span>{result.reason}{result.matched.length ? ` Perfis correspondentes: ${result.matched.join(', ')}.` : ''}</span>
    </div>
  </div>
}
