import { useState } from 'react'
import { Pencil, Plus, UserRoundCheck, UserRoundMinus } from 'lucide-react'
import { useController, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { api, useDemoMutation } from '../../api/client'
import { useApp } from '../../app/context'
import { isDemoEmail, pilotAccountInputSchema, userInputSchema } from '../../domain/model'
import type { AccountInput, User } from '../../domain/model'
import { Badge, Button, ErrorText, Field, FormFooter, IconButton, initials, Modal, Notice, PageHeading } from '../../ui/components'
import { DirectoryTable } from './Table'

function Editor({ item, onClose, onSaved }: { item?: User; onClose: () => void; onSaved: (message: string) => void }) {
  const { state, user, mode, pilotAuth } = useApp()
  const pilot = mode === 'pilot'
  const issuer = pilotAuth?.issuer
  const [method, setMethod] = useState(() => item?.identity || (issuer && !pilotAuth?.password) ? 'corporate' : 'password')
  const corporate = method === 'corporate'
  const needsPassword = !item || Boolean(item.identity)
  const { register, control, handleSubmit, setError, clearErrors, formState: { errors } } = useForm<AccountInput>({
    resolver: zodResolver(pilot ? pilotAccountInputSchema : userInputSchema),
    defaultValues: {
      name: item?.name ?? '', email: item?.email ?? '', organizationId: item?.organizationId ?? '', profileIds: item?.profileIds ?? [],
      identitySubject: item?.identity && item.identity.issuer === issuer ? item.identity.subject : '',
    },
    shouldUnregister: true,
  })
  const { field: profiles } = useController({ name: 'profileIds', control })
  const mutation = useDemoMutation((input: AccountInput) => api.saveUser(user.id, input, item?.id))
  async function submit(input: AccountInput) {
    if (pilot && corporate && issuer && !input.identitySubject) {
      setError('identitySubject', { message: 'Informe o identificador da conta no provedor.' })
      return
    }
    if (pilot && !corporate && (!isDemoEmail(input.email) || (needsPassword && !input.password))) {
      if (!isDemoEmail(input.email)) setError('email', { message: 'Use um e-mail fictício em contas com senha local.' })
      if (needsPassword && !input.password) setError('password', { message: 'Informe uma senha inicial.' })
      return
    }
    try {
      await mutation.mutateAsync(pilot ? { ...input, password: corporate ? undefined : input.password,
        identitySubject: issuer ? corporate ? input.identitySubject : item?.identity ? '' : undefined : undefined } : input)
      onSaved(item ? 'Usuário atualizado.' : 'Usuário cadastrado.')
    } catch { /* mutation state holds the error */ }
  }

  return <Modal title={item ? 'Editar usuário' : 'Novo usuário'}
    description={issuer ? 'Vincule a conta a uma unidade e aos perfis que ela deve usar.' : 'Use um nome fictício e um e-mail de demonstração.'}
    onClose={() => { if (!mutation.isPending) onClose() }}>
    <form className="form-body" onSubmit={handleSubmit(submit)} noValidate>
      <Field label="Nome" error={errors.name?.message}><input autoFocus {...register('name')} aria-invalid={Boolean(errors.name)} placeholder="Ex. Pessoa Demo" /></Field>
      <Field label="E-mail" error={errors.email?.message}><input type="email" {...register('email')} aria-invalid={Boolean(errors.email)}
        placeholder={corporate ? undefined : 'pessoa@hammer.example'} /></Field>
      {issuer && pilotAuth?.password && <Field label="Forma de entrada"><select value={method} onChange={event => {
        setMethod(event.target.value)
        clearErrors(['identitySubject', 'password', 'email'])
      }}>
        <option value="password">Senha local de teste</option><option value="corporate">Conta corporativa</option>
      </select></Field>}
      {corporate && issuer && <Field label="Identificador da conta no provedor (sub)" error={errors.identitySubject?.message}>
        <input autoComplete="off" maxLength={255} {...register('identitySubject')} />
        <small>{item?.identity && item.identity.issuer !== issuer ? 'O provedor mudou. Confirme o identificador no provedor atual.' :
          'Copie o valor exato cadastrado no provedor. Atualizar o vínculo encerra as sessões abertas.'}</small>
      </Field>}
      {corporate && !issuer && <p className="muted">O vínculo corporativo está cadastrado. Habilite o provedor para alterá-lo.</p>}
      {pilot && !corporate && <Field label={needsPassword ? 'Senha inicial' : 'Nova senha (opcional)'} error={errors.password?.message}><input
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
  const { state, user, can, mode, pilotAuth } = useApp()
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
    <PageHeading title="Usuários" description={pilotAuth?.issuer ? 'Gerencie as contas, os vínculos com unidades e os perfis de acesso.' :
      'Cadastre contas fictícias, vincule unidades e atribua perfis de acesso.'}
      action={can('users', 'create') && <Button onClick={() => { setEditor('new'); setNotice('') }}><Plus size={17} /> Novo usuário</Button>} />
    {notice && <Notice>{notice}</Notice>}
    <DirectoryTable items={state.users} label="usuários" searchable={item => `${item.name} ${item.email} ${unitName(item)} ${profileNames(item)}`}
      columns={['Usuário', 'Unidade', 'Perfis', 'Status', 'Ações']} row={item => <>
        <td><div className="person-cell"><span className="avatar">{initials(item.name)}</span><div><strong>{item.name}{item.id === user.id ? ' (você)' : ''}</strong>
          <small>{item.email}</small>{item.identity && <small>{item.identity.confirmed ? 'Login corporativo' : 'Primeiro acesso corporativo pendente'}</small>}</div></div></td>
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
