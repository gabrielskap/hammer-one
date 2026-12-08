import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Check, RotateCcw } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
import { demoAccounts } from '../api/fixtures'
import { api, stateKey } from '../api/client'
import { Button, ErrorText, Modal } from '../ui/components'
import { AuthLayout } from './AuthLayout'
import { setSession } from './session'

export function Brand({ adaptive = false }: { adaptive?: boolean }) {
  const base = import.meta.env.BASE_URL
  return <div className={`brand ${adaptive ? 'brand-adaptive' : ''}`}>
    {adaptive && <img className="brand-color" src={`${base}hammer-consult-color.png`} alt="Hammer Consult" />}
    <img className="brand-white" src={`${base}hammer-consult-white.png`} alt="Hammer Consult" />
  </div>
}

export function Login({ error: workspaceError, resume = false }: { error?: string; resume?: boolean }) {
  const [selected, setSelected] = useState<string>(demoAccounts[0].id)
  const [error, setError] = useState<unknown>()
  const [busy, setBusy] = useState(false)
  const [reset, setReset] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()
  const queryClient = useQueryClient()

  async function signIn() {
    setBusy(true)
    setError(undefined)
    try {
      const state = await api.getState()
      if (!state.users.some(user => user.id === selected && user.active)) throw new Error('Esta conta demo está inativa. Selecione outra ou restaure os dados da demonstração.')
      queryClient.setQueryData(stateKey, state)
      setSession(selected)
      navigate(resume ? location.pathname + location.search : '/', { replace: true })
    } catch (issue) {
      setError(issue)
    } finally {
      setBusy(false)
    }
  }

  async function restore() {
    setBusy(true)
    setError(undefined)
    try {
      await api.resetDemo()
      await queryClient.invalidateQueries({ queryKey: stateKey })
      setReset(false)
    } catch (issue) {
      setError(issue)
    } finally {
      setBusy(false)
    }
  }

  return <>
    <AuthLayout
      mode="demo"
      environment="Demo local"
      headline="O espaço de trabalho da Hammer."
      subtitle="Visão executiva, gestão de acessos e estrutura corporativa em um só ambiente."
      footerTag="Hammer One · V0.1"
      badgeText="Demonstração interativa · V0.1"
      cardEyebrow="Acesso à demonstração"
    >
      <h2>Entre no Hammer One</h2>
      <p className="auth-form-lead">Escolha uma conta fictícia para explorar a demonstração. O acesso dispensa senha.</p>
      <fieldset className="accounts" disabled={busy}>
        <legend>Conta de demonstração</legend>
        {demoAccounts.map(account => (
          <label className="account" key={account.id}>
            <input type="radio" name="account" value={account.id} checked={account.id === selected} onChange={() => setSelected(account.id)} />
            <span className="avatar">{account.initials}</span>
            <span className="account-meta">
              <span className="account-title-row">
                <strong>{account.label}</strong>
                <span className="account-role-pill">{account.id === 'lucas' ? 'Admin' : 'Leitura'}</span>
              </span>
              <small>{account.detail}</small>
            </span>
            <span className="account-check" aria-hidden="true"><Check size={14} /></span>
          </label>
        ))}
      </fieldset>
      <ErrorText error={error || workspaceError} />
      <Button onClick={signIn} disabled={busy} className="w-full login-submit">
        {busy ? 'Aguarde…' : 'Entrar na demonstração'}
        <ArrowRight size={17} aria-hidden="true" />
      </Button>
      <div className="auth-demo-actions">
        <button type="button" className="quiet-link" onClick={() => { setError(undefined); setReset(true) }} disabled={busy}>
          <RotateCcw size={14} aria-hidden="true" />
          Restaurar dados demo
        </button>
      </div>
    </AuthLayout>
    {reset && <Modal title="Restaurar a demonstração?" description="Os cadastros, as configurações e o histórico locais voltarão ao estado inicial." onClose={() => { if (!busy) setReset(false) }}>
      <div className="form-body"><ErrorText error={error} /><Button variant="danger" onClick={restore} disabled={busy}>{busy ? 'Restaurando…' : 'Restaurar dados demo'}</Button></div>
    </Modal>}
  </>
}
