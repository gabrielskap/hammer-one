import { useState } from 'react'
import { Layers3, Save, Settings2 } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { Link, useSearchParams } from 'react-router-dom'
import { zodResolver } from '@hookform/resolvers/zod'
import { api, useDemoMutation } from '../../api/client'
import { useApp } from '../../app/context'
import { configurableAreas } from '../../app/sectors'
import { settingsSchema } from '../../domain/model'
import type { Settings as SettingsInput } from '../../domain/model'
import { Button, ErrorText, Field, Notice, PageHeading } from '../../ui/components'

const groups = configurableAreas()
const configurable = groups.flatMap(group => group.areas.map(area => area.id))

export function Settings() {
  const [params] = useSearchParams()
  const availability = params.get('operacao') === 'disponibilidade'
  return <SettingsForm key={String(availability)} availability={availability} />
}

function SettingsForm({ availability }: { availability: boolean }) {
  const { state, user, can } = useApp()
  const editable = can('settings', 'update')
  const [saved, setSaved] = useState(false)
  const { register, handleSubmit, formState: { errors } } = useForm<SettingsInput>({
    resolver: zodResolver(settingsSchema),
    values: state.settings,
  })
  const mutation = useDemoMutation((input: SettingsInput) => api.saveSettings(user.id, input))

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
    <PageHeading title="Configurações" description="Personalize o workspace e gerencie a disponibilidade das operações."
      action={editable && <Button type="submit" disabled={mutation.isPending}><Save size={17} />{mutation.isPending ? 'Salvando…' : 'Salvar configurações'}</Button>} />
    <nav className="tabs settings-tabs" aria-label="Seções de configuração">
      <Link to="/configuracoes" aria-current={availability ? undefined : 'page'}>Preferências gerais</Link>
      <Link to="/configuracoes?operacao=disponibilidade" aria-current={availability ? 'page' : undefined}>Disponibilidade das operações</Link>
    </nav>
    {saved && <Notice>Configurações salvas.</Notice>}
    <ErrorText error={mutation.error} />
    {!availability && <section className="panel form-panel">
      <div className="panel-heading"><div><h2>Preferências corporativas</h2><p>Identificação do workspace e exibição de datas.</p></div><Settings2 size={20} className="muted" /></div>
      <fieldset className="form-body form-grid" disabled={!editable} aria-label="Preferências corporativas">
        <Field label="Nome do workspace" error={errors.workspaceName?.message}><input {...register('workspaceName')} /></Field>
        <Field label="Fuso horário"><select {...register('timeZone')}>
          <option value="America/Sao_Paulo">São Paulo</option><option value="America/Manaus">Manaus</option><option value="UTC">UTC</option>
        </select></Field>
      </fieldset>
    </section>}
    {availability && <section className="panel form-panel">
      <div className="panel-heading"><div><h2>Disponibilidade das operações</h2><p>Ative ou desative recursos do workspace. Um recurso compartilhado pode aparecer em mais de um setor.</p></div><Layers3 size={20} className="muted" /></div>
      <div className="settings-groups">
        {groups.map(group => <fieldset key={group.name} disabled={!editable} className="checklist settings-checks"><legend>{group.name}</legend>
          {group.areas.map(area => <label key={area.id}><input type="checkbox" value={area.id} {...register('enabledAreas')} /><span>{area.name}</span></label>)}
        </fieldset>)}
      </div>
    </section>}
  </form>
}
