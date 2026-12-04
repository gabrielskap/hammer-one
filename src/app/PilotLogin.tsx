import { useEffect, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, Building2 } from 'lucide-react'
import { pilotClient } from '../api/pilot-client'
import { Button, ErrorText, Field, Loading } from '../ui/components'
import { Brand } from './Login'

export function PilotLogin({ expired, onAuthenticated }: { expired: boolean; onAuthenticated: () => Promise<unknown> }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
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

  return <main className="login">
    <section className="login-brand-panel">
      <Brand />
      <div className="login-copy">
        <span className="login-decoration"><Building2 size={28} /></span>
        <h1>Hammer One</h1>
        <p>Ambiente de homologação para projetos, tarefas e gestão de acessos.</p>
      </div>
      <small>Hammer One · Piloto com API</small>
    </section>
    <section className="login-main">
      <div className="login-form">
        <div className="login-form-brand"><Brand adaptive /></div>
        <h2>Entre no piloto</h2>
        {options.isPending && <Loading label="Carregando opções de entrada…" />}
        {options.isError && <><ErrorText error={options.error} />
          <Button disabled={options.isFetching} onClick={() => void options.refetch()}>Tentar novamente</Button></>}
        {options.data && <>
          <ErrorText error={error || corporateError || (expired ? 'Sua sessão expirou. Entre novamente para continuar.' : undefined)} />
          {options.data.issuer && <Button onClick={() => window.location.assign(pilotClient.corporateStart)} disabled={busy}>
            Entrar com conta corporativa<ArrowRight size={17} />
          </Button>}
          {options.data.password && <form className="pilot-password-form" onSubmit={event => void signIn(event)}>
            <p>{options.data.issuer ? 'Contas de teste também podem entrar com senha local.' : 'Use uma das contas de teste configuradas no servidor.'}</p>
            <Field label="E-mail"><input type="email" autoComplete="username" required maxLength={254} value={email}
              onChange={event => setEmail(event.target.value)} /></Field>
            <Field label="Senha"><input type="password" autoComplete="current-password" required maxLength={128} value={password}
              onChange={event => setPassword(event.target.value)} /></Field>
            <Button variant={options.data.issuer ? 'outline' : 'primary'} disabled={busy} type="submit">
              {busy ? 'Entrando…' : 'Entrar no piloto'}<ArrowRight size={17} />
            </Button>
          </form>}
        </>}
      </div>
    </section>
  </main>
}
