import { useState } from 'react'
import { Check, Copy, FlaskConical, Pencil, Plus, Power } from 'lucide-react'
import { api, useDemoMutation } from '../../api/client'
import { useApp } from '../../app/context'
import type { Profile } from '../../domain/model'
import { pilotAdminId } from '../../domain/pilot'
import { Badge, Button, ErrorText, IconButton, Modal, Notice, PageHeading } from '../../ui/components'
import { Preview, ProfileEditor } from './ProfileEditor'
import { DirectoryTable } from './Table'

export function Profiles() {
  const { user, state, can, mode } = useApp()
  const [editor, setEditor] = useState<{ source?: Profile; duplicateName?: string }>()
  const [simulated, setSimulated] = useState<Profile>()
  const [change, setChange] = useState<Profile>()
  const [notice, setNotice] = useState('')
  const mutation = useDemoMutation((target: Profile) => api.setProfileActive(user.id, target.id, !target.active))

  function duplicate(source: Profile) {
    const base = source.name.slice(0, 60)
    const names = new Set(state.profiles.map(item => item.name.toLocaleLowerCase('pt-BR')))
    let name = `${base} (cópia)`
    let counter = 2
    while (names.has(name.toLocaleLowerCase('pt-BR'))) name = `${base} (cópia ${counter++})`
    setEditor({ source, duplicateName: name })
    setNotice('')
  }

  async function changeStatus(target: Profile) {
    try {
      await mutation.mutateAsync(target)
      setChange(undefined)
      setNotice(target.active ? 'Perfil desativado.' : 'Perfil reativado.')
    } catch { /* mutation state holds the error */ }
  }

  return <div className="page-stack">
    <PageHeading title="Perfis e permissões" description="Configure perfis RBAC e condições ABAC por recurso, ação e escopo."
      action={can('profiles', 'create') && <Button onClick={() => { setEditor({}); setNotice('') }}><Plus size={17} /> Novo perfil</Button>} />
    {notice && <Notice>{notice}</Notice>}
    <DirectoryTable items={state.profiles} label="perfis" searchable={item => `${item.name} ${item.description}`}
      columns={['Perfil de acesso', 'Regras', 'Usuários vinculados', 'Status', 'Ações']} row={item => <>
        <td><strong>{item.name}</strong><small>{item.description || 'Sem descrição'}</small>
          {mode === 'pilot' && item.id === pilotAdminId && <small>Perfil protegido</small>}</td>
        <td>{item.grants.length}</td><td>{state.users.filter(person => person.profileIds.includes(item.id)).length}</td>
        <td><Badge tone={item.active ? 'green' : 'neutral'}>{item.active ? 'Ativo' : 'Inativo'}</Badge></td>
        <td><div className="row-actions">
          <IconButton label={`Simular ${item.name}`} onClick={() => setSimulated(item)}><FlaskConical size={16} /></IconButton>
          {(mode !== 'pilot' || item.id !== pilotAdminId) && <>
            {can('profiles', 'update') && <IconButton label={`Editar ${item.name}`} onClick={() => { setEditor({ source: item }); setNotice('') }}><Pencil size={16} /></IconButton>}
            {can('profiles', 'create') && <IconButton label={`Duplicar ${item.name}`} onClick={() => duplicate(item)}><Copy size={16} /></IconButton>}
            {can('profiles', 'deactivate') && <IconButton label={`${item.active ? 'Desativar' : 'Reativar'} ${item.name}`} onClick={() => { mutation.reset(); setChange(item); setNotice('') }}>{item.active ? <Power size={16} /> : <Check size={16} />}</IconButton>}
          </>}
        </div></td>
      </>} />
    {editor && <ProfileEditor {...editor} onClose={() => setEditor(undefined)} onSaved={message => { setEditor(undefined); setNotice(message) }} />}
    {simulated && <Modal title="Prévia de acesso" description={simulated.name} onClose={() => setSimulated(undefined)} wide><div className="form-body"><Preview profile={simulated} /></div></Modal>}
    {change && <Modal title={change.active ? 'Desativar perfil?' : 'Reativar perfil?'} description={change.name} onClose={() => { if (!mutation.isPending) setChange(undefined) }}>
      <div className="form-body"><p>{change.active ? 'As regras deste perfil deixarão de conceder acesso. Os vínculos permanecerão cadastrados.' : 'As regras válidas deste perfil voltarão a conceder acesso.'}</p>
        <ErrorText error={mutation.error} /><Button variant={change.active ? 'danger' : 'primary'} disabled={mutation.isPending} onClick={() => void changeStatus(change)}>{change.active ? 'Desativar perfil' : 'Reativar perfil'}</Button></div>
    </Modal>}
  </div>
}
