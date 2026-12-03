import { useState } from 'react'
import { Layers3, Save, Settings2 } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { api, useDemoMutation } from '../../api/client'
import { useApp } from '../../app/context'
import { areas } from '../../domain/catalog'
import { settingsSchema } from '../../domain/model'
import type { Settings as SettingsInput } from '../../domain/model'
import { Button, ErrorText, Field, Notice, PageHeading } from '../../ui/components'

export function Settings() {
  const { state, user, can } = useApp()
  const editable = can('settings', 'update')
  const [saved, setSaved] = useState(false)
  const { register, handleSubmit, formState: { errors } } = useForm<SettingsInput>({
    resolver: zodResolver(settingsSchema),
    values: state.settings,
  })
  const mutation = useDemoMutation((input: SettingsInput) => api.saveSettings(user.id, input))
  const groups = [...new Set(areas.map(area => area.group))]

  async function submit(input: SettingsInput) {
    setSaved(false)
    try {
      await mutation.mutateAsync(input)
      setSaved(true)
    } catch { /* mutation state holds the error */ }
  }

  return <form className="page-stack" onSubmit={handleSubmit(submit)} onChange={() => setSaved(false)} noValidate>
    <PageHeading title="Configurações" description="Personalize o workspace e gerencie a disponibilidade dos módulos."
      action={editable && <Button type="submit" disabled={mutation.isPending}><Save size={17} />{mutation.isPending ? 'Salvando…' : 'Salvar configurações'}</Button>} />
    {saved && <Notice>Configurações salvas neste navegador.</Notice>}
    <ErrorText error={mutation.error} />
    <section className="panel form-panel">
      <div className="panel-heading"><div><h2>Preferências corporativas</h2><p>Identificação do workspace e exibição de datas.</p></div><Settings2 size={20} className="muted" /></div>
      <fieldset className="form-body form-grid" disabled={!editable} aria-label="Preferências corporativas">
        <Field label="Nome do workspace" error={errors.workspaceName?.message}><input {...register('workspaceName')} /></Field>
        <Field label="Fuso horário"><select {...register('timeZone')}>
          <option value="America/Sao_Paulo">São Paulo</option><option value="America/Manaus">Manaus</option><option value="UTC">UTC</option>
        </select></Field>
      </fieldset>
    </section>
    <section className="panel form-panel">
      <div className="panel-heading"><div><h2>Disponibilidade dos módulos</h2><p>Controle quais telas planejadas aparecem no catálogo. A conta ainda precisa de permissão de visualização.</p></div><Layers3 size={20} className="muted" /></div>
      <div className="settings-groups">
        {groups.map(group => <fieldset key={group} disabled={!editable} className="checklist settings-checks"><legend>{group}</legend>
          {areas.filter(area => area.group === group).map(area => <label key={area.id}><input type="checkbox" value={area.id} {...register('enabledAreas')} /><span>{area.name}</span></label>)}
        </fieldset>)}
      </div>
    </section>
  </form>
}
