import { useState, type FormEvent } from 'react'
import { ArrowRight, Building2 } from 'lucide-react'
import { pilotClient } from '../api/pilot-client'
import { Button, ErrorText, Field } from '../ui/components'
import { Brand } from './Login'

export function PilotLogin({ expired, onAuthenticated }: { expired: boolean; onAuthenticated: () => Promise<unknown> }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<unknown>()
  const [busy, setBusy] = useState(false)

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(undefined)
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
        <h1>Projetos e Operações</h1>
        <p>Piloto do Hammer One para cadastrar projetos e acompanhar tarefas.</p>
      </div>
      <small>Hammer One · Piloto com API</small>
    </section>
    <section className="login-main">
      <form className="login-form" onSubmit={event => void signIn(event)}>
        <div className="login-form-brand"><Brand adaptive /></div>
        <h2>Entre no piloto</h2>
        <p>Use uma das contas de teste configuradas no servidor.</p>
        <Field label="E-mail"><input type="email" autoComplete="username" required maxLength={254} value={email}
          onChange={event => setEmail(event.target.value)} /></Field>
        <Field label="Senha"><input type="password" autoComplete="current-password" required maxLength={128} value={password}
          onChange={event => setPassword(event.target.value)} /></Field>
        <ErrorText error={error || (expired ? 'Sua sessão expirou. Entre novamente para continuar.' : undefined)} />
        <Button disabled={busy} type="submit">{busy ? 'Entrando…' : 'Entrar no piloto'}<ArrowRight size={17} /></Button>
      </form>
    </section>
  </main>
}
