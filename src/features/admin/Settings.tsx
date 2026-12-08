import { useState } from 'react'
import { Save } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { useSearchParams } from 'react-router-dom'
import { zodResolver } from '@hookform/resolvers/zod'
import { api, useWorkspaceMutation } from '../../api/client'
import { useApp } from '../../app/context'
import { configurableAreas } from '../../app/sectors'
import { settingsSchema } from '../../domain/model'
import type { Settings as SettingsInput } from '../../domain/model'
import { Button, ErrorText, Field, Notice, PageHeading } from '../../ui/components'
import { CompanySettings } from './CompanySettings'
import { IntegrationsSettings } from './IntegrationsSettings'
import { LgpdSettings } from './LgpdSettings'

const groups = configurableAreas()
const configurable = groups.flatMap(group => group.areas.map(area => area.id))

export function Settings() {
  const [params] = useSearchParams()
  const section = params.get('operacao')
  if (section === 'empresa') return <CompanySettings />
  if (section === 'integracoes') return <IntegrationsSettings />
  if (section === 'lgpd') return <LgpdSettings />
  const availability = section === 'disponibilidade'
  return <SettingsForm key={String(availability)} availability={availability} />
}

function SettingsForm({ availability }: { availability: boolean }) {
  const { state, can } = useApp()
  const editable = can('settings', 'update')
  const [saved, setSaved] = useState(false)
  const { register, handleSubmit, formState: { errors } } = useForm<SettingsInput>({
    resolver: zodResolver(settingsSchema),
    values: state.settings,
  })
  const mutation = useWorkspaceMutation((input: SettingsInput) => api.saveSettings(input))

  async function submit(input: SettingsInput) {
    setSaved(false)
    try {
      const changes = availability ? {
        enabledAreas: [...new Set([...input.enabledAreas, ...state.settings.enabledAreas.filter(id => !configurable.includes(id))])],
      } : { workspaceName: input.workspaceName, timeZone: input.timeZone }
      await mutation.mutateAsync({ ...state.settings, ...changes })
      setSaved(true)
    } catch { /* mutation state holds the error */ }
  }

  return <form className="page-stack" onSubmit={handleSubmit(submit)} onChange={() => setSaved(false)} noValidate>
    <PageHeading
      title={availability ? 'Áreas e operações' : 'Preferências gerais'}
      description={availability
        ? 'Ative ou desative os módulos e recursos disponíveis no workspace.'
        : 'Identificação do workspace e fuso horário utilizado nas datas.'}
    />
    <section className="panel">
      {!availability && <div className="form-body">
        <fieldset className="form-grid" disabled={!editable} aria-label="Preferências gerais">
          <Field label="Nome do workspace" error={errors.workspaceName?.message}><input {...register('workspaceName')} /></Field>
          <Field label="Fuso horário"><select {...register('timeZone')}>
            <option value="America/Sao_Paulo">São Paulo</option><option value="America/Manaus">Manaus</option><option value="UTC">UTC</option>
          </select></Field>
        </fieldset>
        {saved && <Notice>Configurações salvas.</Notice>}
        <ErrorText error={mutation.error} />
        {editable && <div className="form-footer">
          <Button type="submit" disabled={mutation.isPending}><Save size={16} />{mutation.isPending ? 'Salvando…' : 'Salvar'}</Button>
        </div>}
      </div>}
      {availability && <>
        <div className="settings-groups">
          {groups.map(group => <fieldset key={group.name} disabled={!editable} className="checklist settings-checks"><legend>{group.name}</legend>
            {group.areas.map(area => <label key={area.id}><input type="checkbox" value={area.id} {...register('enabledAreas')} /><span>{area.name}</span></label>)}
          </fieldset>)}
        </div>
        {(saved || Boolean(mutation.error) || editable) && <div className="form-body settings-footer">
          {saved && <Notice>Configurações salvas.</Notice>}
          <ErrorText error={mutation.error} />
          {editable && <div className="form-footer">
            <Button type="submit" disabled={mutation.isPending}><Save size={16} />{mutation.isPending ? 'Salvando…' : 'Salvar'}</Button>
          </div>}
        </div>}
      </>}
    </section>
  </form>
}
