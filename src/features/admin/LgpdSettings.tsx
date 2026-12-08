import { useQuery } from '@tanstack/react-query'
import { Eye, Save, Search, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { useWorkspaceMutation } from '../../api/client'
import { apiClient } from '../../api/http-client'
import { useApp } from '../../app/context'
import { orgTypes } from '../../domain/model'
import {
  lgpdPolicySchema,
  lgpdTargetModes,
  type LgpdOverview,
  type LgpdPolicy,
  type LgpdTargetMode,
} from '../../domain/settings-modules'
import { Badge, Button, Empty, ErrorText, Field, Loading, Modal, normalize, Notice, PageHeading } from '../../ui/components'

const lgpdKey = ['settings', 'lgpd'] as const

function LgpdForm({ overview, editable }: { overview: LgpdOverview; editable: boolean }) {
  const { state, user } = useApp()
  const [policy, setPolicy] = useState<LgpdPolicy>(overview.policy)
  const [targetSearch, setTargetSearch] = useState('')
  const [filter, setFilter] = useState<'all' | 'pending' | 'accepted'>('all')
  const [tableSearch, setTableSearch] = useState('')
  const [previewOpen, setPreviewOpen] = useState(false)
  const [validationError, setValidationError] = useState<string>()
  const [saved, setSaved] = useState(false)

  const mutation = useWorkspaceMutation(
    (input: LgpdPolicy) => apiClient.saveLgpdPolicy(input),
    [lgpdKey],
  )

  function patch(changes: Partial<LgpdPolicy>) {
    setPolicy(current => ({ ...current, ...changes }))
    setSaved(false)
    setValidationError(undefined)
  }

  function toggleTarget(id: string, checked: boolean) {
    const next = checked
      ? [...new Set([...policy.targetIds, id])]
      : policy.targetIds.filter(item => item !== id)
    patch({ targetIds: next })
  }

  async function submit() {
    setSaved(false)
    setValidationError(undefined)
    const parsed = lgpdPolicySchema.safeParse(policy)
    if (!parsed.success) {
      setValidationError(parsed.error.issues[0]?.message ?? 'Revise a parametrização LGPD.')
      return
    }
    try {
      await mutation.mutateAsync(parsed.data)
      setSaved(true)
    } catch { /* mutation state holds the error */ }
  }

  const activeProfiles = state.profiles.filter(profile => profile.active)
  const activeUnits = state.org.filter(unit => unit.active && unit.type !== 'project')
  const activeUsers = state.users.filter(account => account.active)
  const normalizedTargetSearch = normalize(targetSearch)

  const requiredRows = overview.acceptances.filter(row => row.required)
  const acceptedCount = requiredRows.filter(row => row.accepted).length
  const pendingCount = requiredRows.length - acceptedCount

  const normalizedTableSearch = normalize(tableSearch)
  const visibleRows = overview.acceptances.filter(row => {
    if (filter === 'pending' && (!row.required || row.accepted)) return false
    if (filter === 'accepted' && !row.accepted) return false
    if (!normalizedTableSearch) return true
    return normalize(`${row.userName} ${row.userEmail} ${row.unitName}`).includes(normalizedTableSearch)
  })

  const dateFmt = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: state.settings.timeZone })

  return <div className="page-stack">
    <PageHeading
      title="LGPD"
      description="Cadastro do termo de privacidade, seleção parametrizada de público e controle de aceites."
    />

    <section className="panel">
      <div className="form-body">
        <label className="inline-check lgpd-enable">
          <input type="checkbox" disabled={!editable} checked={policy.enabled}
            onChange={event => patch({ enabled: event.target.checked })} />
          <span>Exigir aceite do termo LGPD para utilizar o sistema</span>
        </label>

        <fieldset className="form-grid" disabled={!editable} aria-label="Parametrização do termo LGPD">
          <Field label="Título do termo">
            <input value={policy.title} onChange={event => patch({ title: event.target.value })}
              placeholder="Termo de Privacidade e Tratamento de Dados (LGPD)" />
          </Field>
          <Field label="Versão do termo">
            <input value={policy.version} onChange={event => patch({ version: event.target.value })}
              placeholder="Ex.: 1.0 ou 2026.1" />
          </Field>
          <Field label="Encarregado pelo tratamento (DPO)">
            <input value={policy.dpoName} onChange={event => patch({ dpoName: event.target.value })}
              placeholder="Nome do responsável (opcional)" />
          </Field>
          <Field label="E-mail de contato LGPD">
            <input type="email" value={policy.dpoEmail} onChange={event => patch({ dpoEmail: event.target.value })}
              placeholder="privacidade@empresa.com.br" />
          </Field>
          <div className="field-span">
            <Field label="Texto completo do termo">
              <textarea rows={8} value={policy.content} onChange={event => patch({ content: event.target.value })}
                placeholder="Descreva as finalidades de tratamento de dados pessoais, direitos do titular, retenção e canal de contato conforme a LGPD." />
            </Field>
          </div>
        </fieldset>

        <fieldset className="lgpd-target-box" disabled={!editable}>
          <legend>Quem precisa realizar o aceite</legend>
          <div className="form-grid">
            <Field label="Critério de aplicação">
              <select value={policy.targetMode} onChange={event => patch({ targetMode: event.target.value as LgpdTargetMode, targetIds: [] })}>
                {(Object.entries(lgpdTargetModes) as [LgpdTargetMode, string][]).map(([key, label]) =>
                  <option key={key} value={key}>{label}</option>)}
              </select>
            </Field>
            <div className="lgpd-version-rule">
              <label className="inline-check">
                <input type="checkbox" checked={policy.requireOnVersionChange}
                  onChange={event => patch({ requireOnVersionChange: event.target.checked })} />
                <span>Exigir novo aceite quando a versão do termo for alterada</span>
              </label>
            </div>
          </div>

          {policy.targetMode !== 'all' && <div className="lgpd-target-list">
            {policy.targetMode === 'users' && <div className="filter-search">
              <Search size={15} aria-hidden="true" />
              <input type="search" aria-label="Filtrar usuários" value={targetSearch}
                onChange={event => setTargetSearch(event.target.value)} placeholder="Buscar usuário por nome ou e-mail…" />
            </div>}
            <div className="checklist lgpd-checklist">
              {policy.targetMode === 'profiles' && activeProfiles.map(profile => <label key={profile.id}>
                <input type="checkbox" checked={policy.targetIds.includes(profile.id)}
                  onChange={event => toggleTarget(profile.id, event.target.checked)} />
                <span>{profile.name}</span>
              </label>)}
              {policy.targetMode === 'units' && activeUnits.map(unit => <label key={unit.id}>
                <input type="checkbox" checked={policy.targetIds.includes(unit.id)}
                  onChange={event => toggleTarget(unit.id, event.target.checked)} />
                <span>{unit.name} <small className="muted">({orgTypes[unit.type]})</small></span>
              </label>)}
              {policy.targetMode === 'users' && activeUsers
                .filter(account => !normalizedTargetSearch || normalize(`${account.name} ${account.email}`).includes(normalizedTargetSearch))
                .map(account => <label key={account.id}>
                  <input type="checkbox" checked={policy.targetIds.includes(account.id)}
                    onChange={event => toggleTarget(account.id, event.target.checked)} />
                  <span>{account.name}{account.id === user.id ? ' (você)' : ''} <small className="muted">· {account.email}</small></span>
                </label>)}
            </div>
          </div>}
        </fieldset>

        {saved && <Notice>Parâmetros e termo LGPD salvos.</Notice>}
        <ErrorText error={validationError ?? mutation.error} />

        <div className="form-footer">
          <Button variant="outline" onClick={() => setPreviewOpen(true)}>
            <Eye size={16} />Pré-visualizar termo
          </Button>
          {editable && <Button disabled={mutation.isPending} onClick={() => void submit()}>
            <Save size={16} />{mutation.isPending ? 'Salvando…' : 'Salvar'}
          </Button>}
        </div>
      </div>
    </section>

    <section className="panel table-panel" aria-labelledby="lgpd-acceptances-title">
      <div className="panel-heading">
        <div>
          <h2 id="lgpd-acceptances-title">Registro de consentimentos</h2>
          <p>Acompanhe quem já realizou o aceite e quem permanece pendente conforme a parametrização ativa.</p>
        </div>
        <div className="integration-badges">
          <Badge tone="neutral">{requiredRows.length} obrigatórios</Badge>
          <Badge tone="green">{acceptedCount} aceitos</Badge>
          <Badge tone="blue">{pendingCount} pendentes</Badge>
        </div>
      </div>
      <div className="table-tools">
        <div className="tabs" role="group" aria-label="Filtrar consentimentos">
          <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>Todos</button>
          <button type="button" aria-pressed={filter === 'pending'} onClick={() => setFilter('pending')}>Pendentes</button>
          <button type="button" aria-pressed={filter === 'accepted'} onClick={() => setFilter('accepted')}>Aceitos</button>
        </div>
        <div className="filter-search">
          <Search size={15} aria-hidden="true" />
          <input type="search" aria-label="Buscar usuário nos consentimentos" value={tableSearch}
            onChange={event => setTableSearch(event.target.value)} placeholder="Buscar usuário…" />
        </div>
      </div>
      {visibleRows.length ? <div className="table-scroll" role="region" tabIndex={0} aria-labelledby="lgpd-acceptances-title">
        <table>
          <thead><tr>
            <th scope="col">Usuário</th>
            <th scope="col">Unidade</th>
            <th scope="col">Situação</th>
            <th scope="col">Versão</th>
            <th scope="col">Data do aceite</th>
          </tr></thead>
          <tbody>{visibleRows.map(row => <tr key={row.userId}>
            <td><strong>{row.userName}</strong><small>{row.userEmail}</small></td>
            <td>{row.unitName}</td>
            <td>
              {row.accepted
                ? <Badge tone="green">Aceito</Badge>
                : row.required
                  ? <Badge tone="blue">Pendente</Badge>
                  : <Badge tone="neutral">Dispensado</Badge>}
            </td>
            <td>{row.acceptedVersion ? `v${row.acceptedVersion}` : '—'}</td>
            <td>{row.acceptedAt ? <time dateTime={row.acceptedAt}>{dateFmt.format(new Date(row.acceptedAt))}</time> : '—'}</td>
          </tr>)}</tbody>
        </table>
      </div> : <Empty title="Nenhum registro neste filtro" description="Ajuste os filtros ou a busca para visualizar os usuários." />}
    </section>

    {previewOpen && <Modal wide title={policy.title || 'Termo LGPD'} description={`Versão ${policy.version || '1.0'}`} onClose={() => setPreviewOpen(false)}>
      <div className="form-body">
        <div className="lgpd-preview-box">
          <div className="lgpd-preview-head">
            <span className="tile-icon tile-mint"><ShieldCheck size={18} /></span>
            <div>
              <strong>{policy.title || 'Termo de Privacidade e Proteção de Dados (LGPD)'}</strong>
              {(policy.dpoName || policy.dpoEmail) && <small className="muted">
                Encarregado (DPO): {[policy.dpoName, policy.dpoEmail].filter(Boolean).join(' · ')}
              </small>}
            </div>
          </div>
          <div className="lgpd-term-text">{policy.content || 'Nenhum texto de termo informado ainda.'}</div>
        </div>
        <div className="form-footer">
          <Button variant="outline" onClick={() => setPreviewOpen(false)}>Fechar</Button>
        </div>
      </div>
    </Modal>}
  </div>
}

export function LgpdSettings() {
  const { can } = useApp()
  const editable = can('settings', 'update')
  const query = useQuery({
    queryKey: lgpdKey,
    queryFn: apiClient.lgpdOverview,
    networkMode: 'always',
  })

  if (query.isPending) return <Loading label="Carregando política LGPD…" />
  if (query.error || !query.data) return <div className="page-stack">
    <PageHeading title="LGPD" description="Cadastro do termo de privacidade, seleção parametrizada de público e controle de aceites." />
    <ErrorText error={query.error} />
  </div>

  return <LgpdForm key={`${query.data.policy.version}:${query.dataUpdatedAt}`} overview={query.data} editable={editable} />
}
