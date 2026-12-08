import { useEffect, useId, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, Building2, Eye, EyeOff, Lock, Mail } from 'lucide-react'
import { pilotClient } from '../api/pilot-client'
import { Button, ErrorText, Loading } from '../ui/components'
import { AuthLayout } from './AuthLayout'

/** Rótulo opcional do ambiente no login, como "Homologação". Em produção, deixe VITE_HAMMER_ENV_LABEL vazio. */
const environmentLabel = String(import.meta.env.VITE_HAMMER_ENV_LABEL ?? '').trim()

export function PilotLogin({ expired, onAuthenticated }: { expired: boolean; onAuthenticated: () => Promise<unknown> }) {
  const emailId = useId()
  const passwordId = useId()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [capsLock, setCapsLock] = useState(false)
  const [error, setError] = useState<unknown>()
  const [busy, setBusy] = useState(false)
  const [corporateError, setCorporateError] = useState(() => {
    const issue = new URL(window.location.href).searchParams.get('signin')
    if (issue === 'unavailable') return 'O login corporativo está indisponível. Tente novamente.'
    if (issue === 'denied') return 'O login corporativo não foi concluído. Tente novamente ou peça à administração para verificar seu acesso.'
    return ''
  })
  const options = useQuery({ queryKey: ['pilot-authentication'], queryFn: pilotClient.authentication, staleTime: 0, networkMode: 'always' })

  useEffect(() => {
    const url = new URL(window.location.href)
    if (!url.searchParams.has('signin')) return
    url.searchParams.delete('signin')
    window.history.replaceState(window.history.state, '', url)
  }, [])

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(undefined)
    setCorporateError('')
    setBusy(true)
    try {
      await pilotClient.login(email, password)
      setPassword('')
      await onAuthenticated()
    } catch (issue) { setError(issue) } finally { setBusy(false) }
  }

  return <AuthLayout
    mode="pilot"
    environment={environmentLabel || undefined}
    headline="O espaço de trabalho da Hammer."
    subtitle="Projetos, financeiro, contratos, pessoas e gestão de acessos em um só ambiente."
    footerTag={`Hammer One · V${__HAMMER_VERSION__}`}
    badgeText="Conexão protegida"
    cardEyebrow="Acesso restrito"
  >
    <h2>Entre no Hammer One</h2>
    {options.isPending && <Loading label="Carregando opções de entrada…" />}
    {options.isError && <>
      <ErrorText error={options.error} />
      <Button disabled={options.isFetching} onClick={() => void options.refetch()}>Tentar novamente</Button>
    </>}
    {options.data && <>
      <ErrorText error={error || corporateError || (expired ? 'Sua sessão expirou. Entre novamente para continuar.' : undefined)} />
      {options.data.issuer && <Button className="w-full login-submit" onClick={() => window.location.assign(pilotClient.corporateStart)} disabled={busy}>
        <Building2 size={17} aria-hidden="true" />
        Entrar com conta corporativa
        <ArrowRight size={17} aria-hidden="true" />
      </Button>}
      {options.data.issuer && options.data.password && <div className="auth-divider"><span>ou entre com e-mail e senha</span></div>}
      {options.data.password && <form className="pilot-password-form" onSubmit={event => void signIn(event)}>
        <p className="auth-form-lead">
          {options.data.issuer ? 'Contas com senha local também podem entrar por aqui.' : 'Use o e-mail e a senha da sua conta.'}
        </p>
        <div className="field">
          <label htmlFor={emailId}>E-mail</label>
          <div className="input-shell">
            <Mail size={16} className="input-icon" aria-hidden="true" />
            <input
              id={emailId}
              type="email"
              autoComplete="username"
              placeholder="nome@hammerconsult.com.br"
              required
              maxLength={254}
              value={email}
              onChange={event => setEmail(event.target.value)}
            />
          </div>
        </div>
        <div className="field">
          <div className="field-label-row">
            <label htmlFor={passwordId}>Senha</label>
            {capsLock && <span className="caps-hint" role="status">Caps Lock ativado</span>}
          </div>
          <div className="input-shell">
            <Lock size={16} className="input-icon" aria-hidden="true" />
            <input
              id={passwordId}
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Digite sua senha"
              required
              maxLength={128}
              value={password}
              onChange={event => setPassword(event.target.value)}
              onKeyDown={event => setCapsLock(event.getModifierState('CapsLock'))}
              onKeyUp={event => setCapsLock(event.getModifierState('CapsLock'))}
            />
            <button
              type="button"
              className="input-action"
              aria-label={showPassword ? 'Ocultar caracteres' : 'Exibir caracteres'}
              aria-pressed={showPassword}
              onClick={() => setShowPassword(current => !current)}
            >
              {showPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
            </button>
          </div>
        </div>
        <Button className="w-full login-submit" variant={options.data.issuer ? 'outline' : 'primary'} disabled={busy} type="submit">
          {busy ? 'Entrando…' : 'Entrar'}
          <ArrowRight size={17} aria-hidden="true" />
        </Button>
        <p className="auth-form-lead">Esqueceu a senha? Peça à administração do Hammer One para redefini-la.</p>
      </form>}
    </>}
  </AuthLayout>
}
