import { useState } from 'react'
import { FlaskConical } from 'lucide-react'
import { activeDate, evaluateAccess, orgAttributes, subjectAttributes } from '../../domain/access'
import type { Action } from '../../domain/catalog'
import { actions, resourceById, resources } from '../../domain/catalog'
import { grantSchema, scopeLabels } from '../../domain/model'
import type { Profile } from '../../domain/model'
import { useApp } from '../../app/context'
import { Badge, Field } from '../../ui/components'

const resourceGroups = [...new Set(resources.map(resource => resource.group))]

function ResourceOptions() {
  return <>
    {resourceGroups.map(group => {
      const options = resources.filter(resource => resource.group === group)
      return options.length > 0 && <optgroup key={group} label={group}>
        {options.map(resource => <option key={resource.id} value={resource.id}>{resource.name}</option>)}
      </optgroup>
    })}
  </>
}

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
      <Field label="Usuário simulado"><select value={subject} onChange={event => setSubject(event.target.value)}>{state.users.map(item =>
        <option key={item.id} value={item.id}>{item.name}{item.active ? '' : ' (inativo)'}</option>)}</select></Field>
      <Field label="Data da simulação"><input type="date" value={date} onChange={event => setDate(event.target.value)} /></Field>
      <Field label="Recurso simulado"><select value={resourceId} onChange={event => {
        const nextResource = resourceById.get(event.target.value)
        setResourceId(event.target.value)
        if (nextResource) setAction(nextResource.actions[0])
      }}><ResourceOptions /></select></Field>
      <Field label="Ação simulada"><select value={action} onChange={event => setAction(event.target.value as Action)}>{resource.actions.map(item =>
        <option key={item} value={item}>{actions[item]}</option>)}</select></Field>
      <Field label="Unidade do registro"><select value={targetUnit} onChange={event => setTargetUnit(event.target.value)}>
        <option value="">Sem unidade</option>{state.org.map(item => <option key={item.id} value={item.id}>{item.name} · {scopeLabels[item.type]}</option>)}
      </select></Field>
      <Field label="Responsável pelo registro"><select value={owner} onChange={event => setOwner(event.target.value)}>
        <option value="">Sem responsável</option>{state.users.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></Field>
    </div>
    <label className="inline-check"><input type="checkbox" checked={includeExisting} onChange={event => setIncludeExisting(event.target.checked)} /> Incluir os demais perfis atribuídos ao usuário</label>
    {profile.grants.length !== validGrants.length && <p className="muted">Regras incompletas ficam fora da simulação até serem preenchidas.</p>}
    <div className="preview-result" aria-live="polite">
      <Badge tone={result.allowed ? 'green' : 'blue'}>{result.allowed ? 'Acesso permitido' : 'Acesso negado'}</Badge>
      <span>{result.reason}{result.matched.length ? ` Perfis correspondentes: ${result.matched.join(', ')}.` : ''}</span>
    </div>
  </div>
}
