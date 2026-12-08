import { useState } from 'react'
import { Check, Network, Pencil, Plus, Power } from 'lucide-react'
import { useForm, useWatch } from 'react-hook-form'
import { Link, useSearchParams } from 'react-router-dom'
import { zodResolver } from '@hookform/resolvers/zod'
import { api, useDemoMutation } from '../../api/client'
import { useApp } from '../../app/context'
import { projectPath } from '../../app/navigation'
import { orgAncestors } from '../../domain/access'
import { orgInputSchema, orgTypes, orgTypeList, parentTypes } from '../../domain/model'
import type { OrgInput, OrgUnit, OrgType } from '../../domain/model'
import { Badge, Button, ErrorText, Field, FormFooter, IconButton, Modal, Notice, PageHeading } from '../../ui/components'
import { DirectoryTable } from './Table'

function Editor({ unit, onClose, onSaved }: { unit?: OrgUnit; onClose: () => void; onSaved: (message: string) => void }) {
  const { user, state, mode } = useApp()
  const { register, control, handleSubmit, setValue, formState: { errors } } = useForm<OrgInput>({
    resolver: zodResolver(orgInputSchema),
    defaultValues: unit ?? { name: '', code: '', type: 'company', parentId: '' },
  })
  const type = useWatch({ control, name: 'type' })
  const options = state.org.filter(item => (item.active || item.id === unit?.parentId) &&
    parentTypes[type].includes(item.type) && !orgAncestors(item.id, state.org).some(parent => parent.id === unit?.id))
  const mutation = useDemoMutation((input: OrgInput) => api.saveUnit(user.id, input, unit?.id))

  async function submit(input: OrgInput) {
    try {
      await mutation.mutateAsync(input)
      onSaved(unit ? 'Unidade atualizada.' : 'Unidade cadastrada.')
    } catch { /* mutation state holds the error */ }
  }

  return <Modal title={unit ? 'Editar unidade' : 'Nova unidade'} description="Organize empresas, filiais, departamentos e outras entidades da hierarquia." onClose={() => { if (!mutation.isPending) onClose() }}>
    <form className="form-body" onSubmit={handleSubmit(submit)} noValidate>
      <div className="form-grid">
        <Field label="Nome" error={errors.name?.message}><input autoFocus {...register('name')} /></Field>
        <Field label="Código" error={errors.code?.message}><input {...register('code')} /></Field>
        <Field label="Tipo"><select {...register('type')} disabled={Boolean(unit)} onChange={event => { setValue('type', event.target.value as OrgType); setValue('parentId', '') }}>
          {orgTypeList.filter(key => mode !== 'pilot' || key !== 'project').map(key => <option value={key} key={key}>{orgTypes[key]}</option>)}
        </select></Field>
        {type !== 'company' && <Field label="Unidade superior"><select {...register('parentId')} required>
          <option value="">Selecione</option>{options.map(item => <option value={item.id} key={item.id}>{item.name} · {orgTypes[item.type]}</option>)}
        </select></Field>}
      </div>
      <ErrorText error={mutation.error} /><FormFooter onClose={onClose} pending={mutation.isPending} submit={unit ? undefined : 'Cadastrar unidade'} />
    </form>
  </Modal>
}

export function Organization() {
  const { state, user, can, links, mode } = useApp()
  const [unit, setUnit] = useState<OrgUnit | 'new'>()
  const [change, setChange] = useState<OrgUnit>()
  const [notice, setNotice] = useState('')
  const [params, setParams] = useSearchParams()
  const listView = params.has('registro') || params.get('exibicao') === 'lista'
  const mutation = useDemoMutation((target: OrgUnit) => api.setUnitActive(user.id, target.id, !target.active))
  const parentName = (item: OrgUnit) => state.org.find(parent => parent.id === item.parentId)?.name ?? '—'
  const projectLinks = links.some(link => link.id === 'projetos')

  function unitName(item: OrgUnit) {
    return <strong>{projectLinks && item.type === 'project'
      ? <Link className="text-link" to={projectPath(item.id)}>{item.name}</Link> : item.name}</strong>
  }

  async function toggle(target: OrgUnit) {
    try {
      await mutation.mutateAsync(target)
      setChange(undefined)
      setNotice(target.active ? 'Unidade desativada.' : 'Unidade reativada.')
    } catch { /* mutation state holds the error */ }
  }

  function actions(item: OrgUnit) {
    if (mode === 'pilot' && item.type === 'project') return null
    return <div className="row-actions">
      {can('organization', 'update') && <IconButton label={`Editar ${item.name}`} onClick={() => { setUnit(item); setNotice('') }}><Pencil size={16} /></IconButton>}
      {can('organization', 'deactivate') && <IconButton label={`${item.active ? 'Desativar' : 'Reativar'} ${item.name}`} onClick={() => { mutation.reset(); setChange(item); setNotice('') }}>{item.active ? <Power size={16} /> : <Check size={16} />}</IconButton>}
    </div>
  }

  function tree(parentId: string) {
    const children = state.org.filter(item => item.parentId === parentId)
    if (!children.length) return null
    return <ul>{children.map(item => <li key={item.id}>
      <div className="tree-row"><span className="tile-icon tile-mint"><Network size={16} /></span><span>{unitName(item)}<small>{orgTypes[item.type]} · {item.code}</small></span>
        {!item.active && <Badge>Inativa</Badge>}{actions(item)}</div>
      {tree(item.id)}
    </li>)}</ul>
  }

  return <div className="page-stack">
    <PageHeading title="Estrutura organizacional" description="Visualize a hierarquia e gerencie unidades, projetos, cargos e centros de custo."
      action={can('organization', 'create') && <Button onClick={() => { setUnit('new'); setNotice('') }}><Plus size={17} /> Nova unidade</Button>} />
    {notice && <Notice>{notice}</Notice>}
    <div className="tabs" aria-label="Visualização da estrutura"><button aria-pressed={!listView} onClick={() => setParams({})}>Hierarquia</button><button aria-pressed={listView} onClick={() => setParams({ exibicao: 'lista' })}>Lista</button></div>
    {!listView ? <section className="panel tree" aria-label="Hierarquia organizacional">{tree('')}</section> : <DirectoryTable
      items={state.org} label="unidades" searchable={item => `${item.name} ${item.code} ${orgTypes[item.type]} ${parentName(item)}`}
      columns={['Unidade', 'Tipo', 'Unidade superior', 'Status', 'Ações']} row={item => <>
        <td>{unitName(item)}<small>{item.code}</small></td><td>{orgTypes[item.type]}</td><td>{parentName(item)}</td>
        <td><Badge tone={item.active ? 'green' : 'neutral'}>{item.active ? 'Ativa' : 'Inativa'}</Badge></td><td>{actions(item)}</td>
      </>} />}
    {unit && <Editor unit={unit === 'new' ? undefined : unit} onClose={() => setUnit(undefined)} onSaved={message => { setUnit(undefined); setNotice(message) }} />}
    {change && <Modal title={change.active ? 'Desativar unidade?' : 'Reativar unidade?'} description={change.name} onClose={() => { if (!mutation.isPending) setChange(undefined) }}>
      <div className="form-body"><ErrorText error={mutation.error} />
        <Button variant={change.active ? 'danger' : 'primary'} disabled={mutation.isPending} onClick={() => void toggle(change)}>{change.active ? 'Desativar unidade' : 'Reativar unidade'}</Button></div>
    </Modal>}
  </div>
}
