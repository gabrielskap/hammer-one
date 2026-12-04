import { useState } from 'react'
import { ChevronDown, FlaskConical, Plus, Trash2 } from 'lucide-react'
import { activeDate, evaluateAccess, orgAttributes, subjectAttributes } from '../../domain/access'
import type { Action } from '../../domain/catalog'
import { actions, resourceById, resources } from '../../domain/catalog'
import { dimensions, grantSchema, profileInputSchema, scopeLabels } from '../../domain/model'
import type { Dimension, Grant, Profile, ProfileInput, ScopeCondition } from '../../domain/model'
import { pilotProfileActions, pilotScopeAllowed } from '../../domain/pilot'
import { api, useDemoMutation } from '../../api/client'
import { useApp } from '../../app/context'
import { Badge, Button, ErrorText, Field, FormFooter, IconButton, Modal } from '../../ui/components'

const resourceGroups = [...new Set(resources.map(resource => resource.group))]
type DraftRule = { key: string; grant: Grant; initiallyOpen: boolean }
type DraftValues = Record<string, string>

function ResourceOptions({ available = resources }: { available?: typeof resources }) {
  return <>{resourceGroups.map(group => {
    const options = available.filter(resource => resource.group === group)
    return options.length > 0 && <optgroup key={group} label={group}>{options.map(resource =>
      <option key={resource.id} value={resource.id}>{resource.name}</option>)}</optgroup>
  })}</>
}

function RuleFields({ rule, onChange, onRemove, error }: {
  rule: DraftRule; onChange: (grant: Grant) => void; onRemove: () => void; error?: string
}) {
  const { state, mode } = useApp()
  const { grant } = rule
  const resource = resourceById.get(grant.resource)
  const pilot = mode === 'pilot'
  const canScope = !pilot || pilotScopeAllowed(grant.resource)
  const available = pilot ? resources.filter(item => pilotProfileActions[item.id]) : resources
  const availableActions = pilot ? pilotProfileActions[grant.resource] : resource?.actions
  const nextDimension = dimensions.find(dimension => !grant.scope.some(item => item.dimension === dimension))

  function updateCondition(index: number, condition: ScopeCondition) {
    onChange({ ...grant, scope: grant.scope.map((item, position) => position === index ? condition : item) })
  }

  function changeAction(action: Action, checked: boolean) {
    onChange({ ...grant, actions: checked ? [...grant.actions, action] : grant.actions.filter(item => item !== action) })
  }

  return <details className="rule" open={rule.initiallyOpen || undefined}>
    <summary><span><strong>{resource?.name ?? 'Nova regra'}</strong><small>{grant.actions.length} {grant.actions.length === 1 ? 'ação' : 'ações'} · {grant.scope.length ? `${grant.scope.length} atributo(s)` : 'Escopo global'}{grant.expiresOn ? ' · Temporária' : ''}</small></span><ChevronDown size={17} /></summary>
    <div className="rule-body">
      <div className="form-grid">
        <Field label="Recurso"><select value={grant.resource} onChange={event => {
          const resource = event.target.value
          onChange({ ...grant, resource, actions: [], scope: !pilot || pilotScopeAllowed(resource) ? grant.scope : [] })
        }}><ResourceOptions available={available} /></select></Field>
        <Field label="Expira em (opcional)"><input type="date" value={grant.expiresOn} onChange={event => onChange({ ...grant, expiresOn: event.target.value })} /></Field>
      </div>
      <fieldset className="checklist action-checks"><legend>Ações permitidas</legend>
        {availableActions?.map(action => <label key={action}><input type="checkbox" checked={grant.actions.includes(action)} onChange={event => changeAction(action, event.target.checked)} />{actions[action]}</label>)}
      </fieldset>
      <div className="scope-block">
        <h4>Escopo da regra</h4>
        <p className="muted">{grant.scope.length ? 'Todos os atributos desta regra devem corresponder ao registro.' : canScope ? 'Escopo global. Adicione atributos para restringir a regra.' : 'Esta regra habilita a página. O acesso aos registros segue as permissões de projetos e tarefas.'}</p>
        {grant.scope.map((condition, index) => {
          const options = condition.dimension === 'owner' ? state.users : state.org.filter(unit => condition.dimension === 'unit' || unit.type === condition.dimension)
          return <div className="scope-row" key={index}>
            <Field label="Atributo"><select value={condition.dimension} onChange={event => updateCondition(index, { dimension: event.target.value as Dimension, mode: 'subject' })}>
              {dimensions.filter(dimension => dimension === condition.dimension || !grant.scope.some(item => item.dimension === dimension)).map(dimension =>
                <option key={dimension} value={dimension}>{scopeLabels[dimension]}</option>)}
            </select></Field>
            <Field label="Correspondência"><select value={condition.mode} onChange={event => updateCondition(index, event.target.value === 'subject' ?
              { dimension: condition.dimension, mode: 'subject' } : { dimension: condition.dimension, mode: 'value', value: '' })}>
              <option value="subject">Igual ao atributo do usuário</option><option value="value">Valor selecionado</option>
            </select></Field>
            {condition.mode === 'value' && <Field label="Valor"><select value={condition.value} onChange={event => updateCondition(index, { ...condition, value: event.target.value })}>
              <option value="">Selecione</option>{options.map(item => <option key={item.id} value={item.id}>{item.name}{item.active ? '' : ' (inativo)'}</option>)}
            </select></Field>}
            <IconButton label={`Remover atributo ${scopeLabels[condition.dimension]}`} onClick={() => onChange({ ...grant, scope: grant.scope.filter((_, position) => position !== index) })}><Trash2 size={16} /></IconButton>
          </div>
        })}
        <div className="rule-footer">
          {canScope && <Button variant="outline" disabled={!nextDimension} onClick={() => {
            if (nextDimension) onChange({ ...grant, scope: [...grant.scope, { dimension: nextDimension, mode: 'subject' }] })
          }}><Plus size={15} /> Adicionar atributo</Button>}
          <Button variant="ghost" onClick={onRemove}><Trash2 size={15} /> Remover regra</Button>
        </div>
      </div>
      {error && <ErrorText error={error} />}
    </div>
  </details>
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
      <Field label="Recurso simulado"><select value={resourceId} onChange={event => { setResourceId(event.target.value); setAction(resourceById.get(event.target.value)!.actions[0]) }}><ResourceOptions /></select></Field>
      <Field label="Ação simulada"><select value={action} onChange={event => setAction(event.target.value as Action)}>{resource.actions.map(item => <option key={item} value={item}>{actions[item]}</option>)}</select></Field>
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

export function ProfileEditor({ source, duplicateName, onClose, onSaved }: {
  source?: Profile; duplicateName?: string; onClose: () => void; onSaved: (message: string) => void
}) {
  const { user } = useApp()
  const id = duplicateName ? undefined : source?.id
  const [name, setName] = useState(duplicateName ?? source?.name ?? '')
  const [description, setDescription] = useState(source?.description ?? '')
  const [rules, setRules] = useState<DraftRule[]>(() => (source?.grants ?? []).map(grant => ({ key: crypto.randomUUID(), grant, initiallyOpen: false })))
  const [validation, setValidation] = useState<DraftValues>({})
  const [preview, setPreview] = useState(false)
  const mutation = useDemoMutation((value: ProfileInput) => api.saveProfile(user.id, value, id))
  const values = { name, description, grants: rules.map(rule => rule.grant) }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    const parsed = profileInputSchema.safeParse(values)
    if (!parsed.success) {
      const issues: DraftValues = {}
      for (const issue of parsed.error.issues) {
        const index = issue.path[0] === 'grants' ? Number(issue.path[1]) : -1
        const key = index >= 0 ? rules[index]?.key : String(issue.path[0])
        if (key) issues[key] ??= issue.message
      }
      setRules(current => current.map(rule => issues[rule.key] ? { ...rule, initiallyOpen: true } : rule))
      setValidation(issues)
      return
    }
    setValidation({})
    try {
      await mutation.mutateAsync(parsed.data)
      onSaved(id ? 'Perfil atualizado.' : duplicateName ? 'Perfil duplicado.' : 'Perfil cadastrado.')
    } catch { /* mutation state holds the error */ }
  }

  return <Modal title={id ? 'Editar perfil' : duplicateName ? 'Duplicar perfil' : 'Novo perfil'}
    description="Associe ações a recursos e restrinja o acesso pelos atributos do registro."
    onClose={() => { if (!mutation.isPending) onClose() }} wide>
    <form className="form-body" onSubmit={event => void submit(event)} noValidate>
      <Field label="Nome do perfil" error={validation.name}><input autoFocus value={name} onChange={event => setName(event.target.value)} /></Field>
      <Field label="Descrição" error={validation.description}><textarea value={description} onChange={event => setDescription(event.target.value)} rows={2} /></Field>
      <div className="rules-heading"><div><h3>Regras de acesso</h3><p>Recursos, ações, escopo e vigência da permissão.</p></div>
        <Button variant="outline" onClick={() => setRules(current => [...current, { key: crypto.randomUUID(), initiallyOpen: true, grant: { resource: 'dashboard', actions: [], scope: [], expiresOn: '' } }])}>
          <Plus size={15} /> Adicionar regra
        </Button>
      </div>
      {!rules.length && <p className="muted">Este perfil ainda não concede permissões.</p>}
      <div className="rule-list">{rules.map(rule => <RuleFields key={rule.key} rule={rule} error={validation[rule.key]}
        onChange={grant => setRules(current => current.map(item => item.key === rule.key ? { ...item, grant } : item))}
        onRemove={() => setRules(current => current.filter(item => item.key !== rule.key))} />)}</div>
      <Button variant="outline" onClick={() => setPreview(open => !open)} aria-expanded={preview}><FlaskConical size={16} />{preview ? 'Ocultar simulação' : 'Simular acesso'}</Button>
      {preview && <Preview profile={{ ...values, id: id ?? 'draft', name: name || 'Perfil em edição', active: id ? source?.active ?? true : true }} />}
      <ErrorText error={mutation.error} /><FormFooter onClose={onClose} pending={mutation.isPending} submit={id ? undefined : duplicateName ? 'Criar cópia' : 'Cadastrar perfil'} />
    </form>
  </Modal>
}
