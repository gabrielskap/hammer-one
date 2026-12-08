import { useQuery } from '@tanstack/react-query'
import { ChevronDown, Eye, EyeOff, FileSignature, Mail, MessageSquare, Plug, Save, Sparkles, Wifi } from 'lucide-react'
import { useState, type ElementType } from 'react'
import { useWorkspaceMutation } from '../../api/client'
import { apiClient } from '../../api/http-client'
import { useApp } from '../../app/context'
import {
  integrationCatalog,
  integrationInputSchema,
  type IntegrationDefinition,
  type IntegrationId,
  type IntegrationInput,
  type IntegrationTestResult,
  type IntegrationView,
} from '../../domain/settings-modules'
import { Badge, Button, ErrorText, Field, Loading, Notice, PageHeading } from '../../ui/components'

const integrationsKey = ['settings', 'integrations'] as const

const integrationIcons: Record<IntegrationId, ElementType> = {
  whatsapp: MessageSquare,
  ai: Sparkles,
  email: Mail,
  signature: FileSignature,
  webhook: Plug,
}

function IntegrationCard({
  definition,
  item,
  editable,
  expanded,
  onToggle,
}: {
  definition: IntegrationDefinition
  item: IntegrationView
  editable: boolean
  expanded: boolean
  onToggle: () => void
}) {
  const Icon = integrationIcons[definition.id]
  const [provider, setProvider] = useState(item.provider || definition.providers[0]?.id || '')
  const [enabled, setEnabled] = useState(item.enabled)
  const [environment, setEnvironment] = useState<'production' | 'sandbox'>(item.environment)
  const [endpointUrl, setEndpointUrl] = useState(item.endpointUrl)
  const [accountIdentifier, setAccountIdentifier] = useState(item.accountIdentifier)
  const [apiKey, setApiKey] = useState('')
  const [clearApiKey, setClearApiKey] = useState(false)
  const [showKey, setShowKey] = useState(false)
  const [apiSecret, setApiSecret] = useState('')
  const [clearApiSecret, setClearApiSecret] = useState(false)
  const [showSecret, setShowSecret] = useState(false)
  const [extraHeaders, setExtraHeaders] = useState(item.extraHeaders)
  const [validationError, setValidationError] = useState<string>()
  const [savedNotice, setSavedNotice] = useState(false)
  const [testResult, setTestResult] = useState<IntegrationTestResult>()

  const save = useWorkspaceMutation(
    (payload: IntegrationInput) => apiClient.saveIntegration(payload),
    [integrationsKey],
  )
  const test = useWorkspaceMutation(
    () => apiClient.testIntegration(definition.id),
    [integrationsKey],
  )

  async function handleSave() {
    setSavedNotice(false)
    setValidationError(undefined)
    const parsed = integrationInputSchema.safeParse({
      id: definition.id,
      provider,
      enabled,
      environment,
      endpointUrl,
      accountIdentifier,
      apiKey: apiKey || undefined,
      clearApiKey,
      apiSecret: apiSecret || undefined,
      clearApiSecret,
      extraHeaders,
    })
    if (!parsed.success) {
      setValidationError(parsed.error.issues[0]?.message ?? 'Revise os campos da integração.')
      return
    }
    try {
      await save.mutateAsync(parsed.data)
      setApiKey('')
      setClearApiKey(false)
      setApiSecret('')
      setClearApiSecret(false)
      setSavedNotice(true)
    } catch { /* mutation state holds the error */ }
  }

  async function handleTest() {
    setSavedNotice(false)
    setTestResult(undefined)
    try {
      setTestResult(await test.mutateAsync(undefined))
    } catch { /* mutation state holds the error */ }
  }

  return <section className="panel">
    <button type="button" className="integration-summary" aria-expanded={expanded} onClick={onToggle}>
      <span className={`tile-icon ${item.enabled ? 'tile-mint' : 'tile-blue'}`}><Icon size={18} aria-hidden="true" /></span>
      <span className="integration-meta">
        <strong>{definition.name}</strong>
        <small>{definition.description}</small>
      </span>
      <span className="integration-badges">
        <Badge tone={item.enabled ? 'green' : 'neutral'}>{item.enabled ? 'Ativa' : 'Inativa'}</Badge>
        {item.hasApiKey && <Badge tone="blue">Chave salva</Badge>}
        {item.lastTestStatus === 'ok' && <Badge tone="green">Conectada</Badge>}
        {item.lastTestStatus === 'error' && <Badge tone="neutral">Falha no teste</Badge>}
      </span>
      <ChevronDown size={17} className={`integration-chevron${expanded ? ' integration-chevron-open' : ''}`} aria-hidden="true" />
    </button>

    {expanded && <div className="form-body integration-body">
      <fieldset className="form-grid" disabled={!editable} aria-label={`Configurar ${definition.name}`}>
        <Field label="Provedor">
          <select value={provider} onChange={event => { setProvider(event.target.value); setSavedNotice(false) }}>
            {definition.providers.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
        </Field>
        <Field label="Ambiente">
          <select value={environment} onChange={event => { setEnvironment(event.target.value as 'production' | 'sandbox'); setSavedNotice(false) }}>
            <option value="production">Produção</option>
            <option value="sandbox">Homologação / Sandbox</option>
          </select>
        </Field>
        <Field label="URL do endpoint">
          <input value={endpointUrl} onChange={event => { setEndpointUrl(event.target.value); setSavedNotice(false) }}
            placeholder={definition.endpointPlaceholder} />
        </Field>
        <Field label={definition.identifierLabel}>
          <input value={accountIdentifier} onChange={event => { setAccountIdentifier(event.target.value); setSavedNotice(false) }}
            placeholder={definition.identifierPlaceholder} />
        </Field>
        <div className="field-span">
          <Field label="Chave de API / Token de acesso">
            <div className="secret-input">
              <input
                type={showKey ? 'text' : 'password'}
                autoComplete="off"
                value={apiKey}
                disabled={!editable || clearApiKey}
                onChange={event => { setApiKey(event.target.value); setSavedNotice(false) }}
                placeholder={item.hasApiKey ? `Chave configurada (${item.apiKeyHint}) — preencha apenas para substituir` : 'Cole a chave de API do provedor'}
              />
              <Button variant="outline" onClick={() => setShowKey(current => !current)} aria-label={showKey ? 'Ocultar chave' : 'Mostrar chave'}>
                {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
              </Button>
            </div>
            {item.hasApiKey && editable && <label className="inline-check">
              <input type="checkbox" checked={clearApiKey} onChange={event => { setClearApiKey(event.target.checked); if (event.target.checked) setApiKey('') }} />
              <span>Remover chave salva ({item.apiKeyHint})</span>
            </label>}
          </Field>
        </div>
        {definition.supportsSecret && <div className="field-span">
          <Field label={definition.secretLabel ?? 'Segredo adicional'}>
            <div className="secret-input">
              <input
                type={showSecret ? 'text' : 'password'}
                autoComplete="off"
                value={apiSecret}
                disabled={!editable || clearApiSecret}
                onChange={event => { setApiSecret(event.target.value); setSavedNotice(false) }}
                placeholder={item.hasApiSecret ? `Segredo configurado (${item.apiSecretHint}) — preencha apenas para substituir` : 'Opcional'}
              />
              <Button variant="outline" onClick={() => setShowSecret(current => !current)} aria-label={showSecret ? 'Ocultar segredo' : 'Mostrar segredo'}>
                {showSecret ? <EyeOff size={15} /> : <Eye size={15} />}
              </Button>
            </div>
            {item.hasApiSecret && editable && <label className="inline-check">
              <input type="checkbox" checked={clearApiSecret} onChange={event => { setClearApiSecret(event.target.checked); if (event.target.checked) setApiSecret('') }} />
              <span>Remover segredo salvo ({item.apiSecretHint})</span>
            </label>}
          </Field>
        </div>}
        <div className="field-span">
          <Field label="Cabeçalhos ou parâmetros extras">
            <textarea rows={2} value={extraHeaders} onChange={event => { setExtraHeaders(event.target.value); setSavedNotice(false) }}
              placeholder="Ex.: timeout=10000 ou cabeçalhos personalizados em JSON" />
          </Field>
        </div>
      </fieldset>

      <label className="inline-check">
        <input type="checkbox" disabled={!editable} checked={enabled} onChange={event => { setEnabled(event.target.checked); setSavedNotice(false) }} />
        <span>Ativar integração para uso do sistema</span>
      </label>

      {savedNotice && <Notice>Configuração de {definition.name} salva com segurança.</Notice>}
      {testResult && (testResult.ok
        ? <Notice>{testResult.message}</Notice>
        : <ErrorText error={testResult.message} />)}
      {!testResult && item.lastTestMessage && <p className="muted integration-last-test">
        Último teste: {item.lastTestMessage}
      </p>}
      <ErrorText error={validationError ?? save.error ?? test.error} />

      {editable && <div className="form-footer">
        <Button variant="outline" disabled={test.isPending || save.isPending} onClick={() => void handleTest()}>
          <Wifi size={16} />{test.isPending ? 'Testando…' : 'Testar conexão'}
        </Button>
        <Button disabled={save.isPending || test.isPending} onClick={() => void handleSave()}>
          <Save size={16} />{save.isPending ? 'Salvando…' : 'Salvar'}
        </Button>
      </div>}
    </div>}
  </section>
}

export function IntegrationsSettings() {
  const { can } = useApp()
  const editable = can('settings', 'update')
  const [openId, setOpenId] = useState<IntegrationId | null>('whatsapp')
  const query = useQuery({
    queryKey: integrationsKey,
    queryFn: apiClient.integrations,
    networkMode: 'always',
  })

  return <div className="page-stack">
    <PageHeading
      title="Integrações"
      description="WhatsApp, modelos de IA, e-mail, assinatura eletrônica e APIs externas."
    />
    {query.isPending && <Loading label="Carregando integrações…" />}
    <ErrorText error={query.error} />
    {query.data && <div className="integration-list">
      {integrationCatalog.map(def => {
        const item = query.data.find(entry => entry.id === def.id)
        if (!item) return null
        return <IntegrationCard
          key={`${def.id}:${item.updatedAt}:${item.lastTestedAt}`}
          definition={def}
          item={item}
          editable={editable}
          expanded={openId === def.id}
          onToggle={() => setOpenId(current => current === def.id ? null : def.id)}
        />
      })}
    </div>}
  </div>
}
