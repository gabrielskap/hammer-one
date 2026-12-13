import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { apiClient } from '../api/http-client'
import { passwordChangeSchema } from '../domain/model'
import { Button, ErrorText, Field, Modal, ModalClose, Notice } from '../ui/components'
import { useApp } from './context'

const formSchema = passwordChangeSchema.and(z.object({ confirmation: z.string() }))
  .refine(input => input.confirmation === input.newPassword, { path: ['confirmation'], message: 'As senhas não conferem.' })
type FormInput = z.infer<typeof formSchema>

/** Dados da própria conta e troca da senha local. Contas corporativas alteram a senha no provedor. */
export function AccountDialog({ onClose }: { onClose: () => void }) {
  const { user, state, authOptions } = useApp()
  const [done, setDone] = useState(false)
  const unit = state.org.find(item => item.id === user.organizationId)
  const profiles = state.profiles.filter(profile => user.profileIds.includes(profile.id)).map(profile => profile.name).join(', ')
  const { register, handleSubmit, reset, formState: { errors } } = useForm<FormInput>({ resolver: zodResolver(formSchema) })
  const change = useMutation({
    mutationFn: (input: FormInput) => apiClient.changePassword(input.currentPassword, input.newPassword),
    networkMode: 'always',
    onSuccess: () => { reset(); setDone(true) },
  })

  const canChangePassword = authOptions?.password
  return <Modal title="Minha conta" description={`${user.name} · ${user.email}`} pending={change.isPending} onClose={onClose}
    form={canChangePassword ? { noValidate: true, onSubmit: handleSubmit(input => { setDone(false); change.mutate(input) }) } : undefined}
    footer={canChangePassword ? <>
      <ModalClose asChild><Button variant="outline" disabled={change.isPending}>Fechar</Button></ModalClose>
      <Button type="submit" loading={change.isPending}>{change.isPending ? 'Salvando…' : 'Alterar senha'}</Button>
    </> : undefined}>
    <div className="form-body">
      <dl className="account-summary">
        <div><dt>Unidade</dt><dd>{unit?.name ?? '—'}</dd></div>
        {profiles && <div><dt>Perfis</dt><dd>{profiles}</dd></div>}
      </dl>
      {canChangePassword ? <div className="form-body account-password">
        <h3>Alterar senha</h3>
        <p className="muted">As outras sessões abertas desta conta serão encerradas. Contas com login corporativo alteram a senha no provedor.</p>
        <Field label="Senha atual" error={errors.currentPassword?.message}>
          <input type="password" autoComplete="current-password" {...register('currentPassword')} aria-invalid={Boolean(errors.currentPassword)} />
        </Field>
        <Field label="Nova senha" error={errors.newPassword?.message}>
          <input type="password" autoComplete="new-password" placeholder="Pelo menos 12 caracteres" {...register('newPassword')}
            aria-invalid={Boolean(errors.newPassword)} />
        </Field>
        <Field label="Confirme a nova senha" error={errors.confirmation?.message}>
          <input type="password" autoComplete="new-password" {...register('confirmation')} aria-invalid={Boolean(errors.confirmation)} />
        </Field>
        <ErrorText error={change.error} />
        {done && <Notice>Senha alterada. As outras sessões foram encerradas.</Notice>}
      </div> : <p className="muted">O acesso desta conta é gerenciado pelo provedor corporativo.</p>}
    </div>
  </Modal>
}
