import { useState } from 'react'
import { Pencil, Plus, UserRoundCheck, UserRoundMinus } from 'lucide-react'
import { useController, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { api, useDemoMutation } from '../../api/client'
import { useApp } from '../../app/context'
import { accountPasswordSchema, pilotAccountInputSchema, userInputSchema } from '../../domain/model'
import type { AccountInput, User } from '../../domain/model'
import { Badge, Button, ErrorText, Field, FormFooter, IconButton, initials, Modal, Notice, PageHeading } from '../../ui/components'
import { DirectoryTable } from './Table'

function Editor({ item, onClose, onSaved }: { item?: User; onClose: () => void; onSaved: (message: string) => void }) {
  const { state, user, mode } = useApp()
  const pilot = mode === 'pilot'
  const schema = !pilot ? userInputSchema : item ? pilotAccountInputSchema : pilotAccountInputSchema.extend({ password: accountPasswordSchema })
  const { register, control, handleSubmit, formState: { errors } } = useForm<AccountInput>({
    resolver: zodResolver(schema),
    defaultValues: item ?? { name: '', email: '', organizationId: '', profileIds: [] },
  })
  const { field: profiles } = useController({ name: 'profileIds', control })
  const mutation = useDemoMutation((input: AccountInput) => api.saveUser(user.id, input, item?.id))
  async function submit(input: AccountInput) {
    try {
      await mutation.mutateAsync(input)
      onSaved(item ? 'Usuário atualizado.' : 'Usuário cadastrado.')
    } catch { /* mutation state holds the error */ }
  }

  return <Modal title={item ? 'Editar usuário' : 'Novo usuário'} description="Use um nome fictício e um e-mail de demonstração." onClose={() => { if (!mutation.isPending) onClose() }}>
    <form className="form-body" onSubmit={handleSubmit(submit)} noValidate>
      <Field label="Nome" error={errors.name?.message}><input autoFocus {...register('name')} aria-invalid={Boolean(errors.name)} placeholder="Ex. Pessoa Demo" /></Field>
      <Field label="E-mail" error={errors.email?.message}><input type="email" {...register('email')} aria-invalid={Boolean(errors.email)} placeholder="pessoa@hammer.example" /></Field>
      {pilot && <Field label={item ? 'Nova senha (opcional)' : 'Senha inicial'} error={errors.password?.message}><input
        type="password" autoComplete="new-password" {...register('password')} placeholder="Pelo menos 12 caracteres" /></Field>}
      <Field label="Unidade vinculada" error={errors.organizationId?.message}><select {...register('organizationId')}><option value="">{pilot ? 'Selecione a unidade' : 'Sem unidade'}</option>
        {state.org.filter(unit => (!pilot || unit.type !== 'project') && (unit.active || unit.id === item?.organizationId)).map(unit => <option key={unit.id} value={unit.id}>{unit.name}{unit.active ? '' : ' (inativa)'}</option>)}
      </select></Field>
      <fieldset className="checklist"><legend>Perfis</legend>
        {state.profiles.filter(profile => profile.active || item?.profileIds.includes(profile.id)).map(profile => <label key={profile.id}>
          <input type="checkbox" checked={profiles.value.includes(profile.id)} onChange={event => profiles.onChange(event.target.checked ?
            [...profiles.value, profile.id] : profiles.value.filter(id => id !== profile.id))} /><span>{profile.name}{profile.active ? '' : ' (inativo)'}</span>
        </label>)}
        {errors.profileIds?.message && <small role="alert">{errors.profileIds.message}</small>}
      </fieldset>
      <ErrorText error={mutation.error} />
      <FormFooter onClose={onClose} pending={mutation.isPending} submit={item ? undefined : 'Cadastrar usuário'} />
    </form>
  </Modal>
}

export function Users() {
  const { state, user, can, mode } = useApp()
  const [editor, setEditor] = useState<User | 'new'>()
  const [change, setChange] = useState<User>()
  const [notice, setNotice] = useState('')
  const mutation = useDemoMutation((target: User) => api.setUserActive(user.id, target.id, !target.active))
  const unitName = (item: User) => state.org.find(unit => unit.id === item.organizationId)?.name ?? 'Sem vínculo'
  const profileNames = (item: User) => state.profiles.filter(profile => item.profileIds.includes(profile.id)).map(profile => profile.name).join(', ')

  async function changeStatus(target: User) {
    try {
      await mutation.mutateAsync(target)
      setChange(undefined)
      setNotice(target.active ? 'Usuário desativado.' : 'Usuário reativado.')
    } catch { /* mutation state holds the error */ }
  }

  return <div className="page-stack">
    <PageHeading title="Usuários" description="Cadastre contas fictícias, vincule unidades e atribua perfis de acesso."
      action={can('users', 'create') && <Button onClick={() => { setEditor('new'); setNotice('') }}><Plus size={17} /> Novo usuário</Button>} />
    {notice && <Notice>{notice}</Notice>}
    <DirectoryTable items={state.users} label="usuários" searchable={item => `${item.name} ${item.email} ${unitName(item)} ${profileNames(item)}`}
      columns={['Usuário', 'Unidade', 'Perfis', 'Status', 'Ações']} row={item => <>
        <td><div className="person-cell"><span className="avatar">{initials(item.name)}</span><div><strong>{item.name}{item.id === user.id ? ' (você)' : ''}</strong><small>{item.email}</small></div></div></td>
        <td>{unitName(item)}</td><td>{profileNames(item) || '—'}</td><td><Badge tone={item.active ? 'green' : 'neutral'}>{item.active ? 'Ativo' : 'Inativo'}</Badge></td>
        <td><div className="row-actions">
          {can('users', 'update') && <IconButton label={`Editar ${item.name}`} onClick={() => { setEditor(item); setNotice('') }}><Pencil size={16} /></IconButton>}
          {can('users', 'deactivate') && <IconButton label={`${item.active ? 'Desativar' : 'Reativar'} ${item.name}`} onClick={() => { mutation.reset(); setChange(item); setNotice('') }}>{item.active ? <UserRoundMinus size={17} /> : <UserRoundCheck size={17} />}</IconButton>}
        </div></td>
      </>} />
    {editor && <Editor item={editor === 'new' ? undefined : editor} onClose={() => setEditor(undefined)} onSaved={message => { setEditor(undefined); setNotice(message) }} />}
    {change && <Modal title={change.active ? 'Desativar usuário?' : 'Reativar usuário?'} description={`${change.name} · ${change.email}`} onClose={() => { if (!mutation.isPending) setChange(undefined) }}>
      <div className="form-body"><p>{change.active ? mode === 'pilot' ? 'As sessões abertas serão encerradas. O cadastro e os vínculos serão preservados.' : 'A conta perderá o acesso à demonstração. O cadastro e os vínculos serão preservados.' : 'O acesso voltará a seguir as regras dos perfis ativos vinculados.'}</p>
        <ErrorText error={mutation.error} /><Button variant={change.active ? 'danger' : 'primary'} disabled={mutation.isPending} onClick={() => void changeStatus(change)}>{change.active ? 'Desativar usuário' : 'Reativar usuário'}</Button></div>
    </Modal>}
  </div>
}
