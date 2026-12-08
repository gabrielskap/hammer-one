import { useState } from 'react'
import { Check, LogOut, ShieldCheck } from 'lucide-react'
import { useWorkspaceMutation } from '../api/client'
import { apiClient } from '../api/http-client'
import type { LgpdPrompt } from '../domain/settings-modules'
import { Badge, Button, ErrorText } from '../ui/components'
import { Brand } from './Brand'

export function LgpdGate({
  prompt,
  userName,
  signOut,
  busySigningOut,
}: {
  prompt: LgpdPrompt
  userName: string
  signOut: () => void
  busySigningOut?: boolean
}) {
  const [agreed, setAgreed] = useState(false)
  const accept = useWorkspaceMutation(() => apiClient.acceptLgpd())

  return <main className="server-unavailable">
    <section className="panel lgpd-gate-card" aria-labelledby="lgpd-gate-title">
      <div className="lgpd-gate-top">
        <Brand adaptive />
        <Badge tone="blue">Versão {prompt.version}</Badge>
      </div>
      <div className="lgpd-preview-head">
        <span className="tile-icon tile-mint"><ShieldCheck size={20} aria-hidden="true" /></span>
        <div>
          <h1 id="lgpd-gate-title">{prompt.title}</h1>
          <p className="muted">Olá, {userName}. Para utilizar o sistema, leia e confirme o termo abaixo.</p>
        </div>
      </div>

      {(prompt.dpoName || prompt.dpoEmail) && <p className="muted lgpd-dpo-info">
        Encarregado (DPO): {[prompt.dpoName, prompt.dpoEmail].filter(Boolean).join(' · ')}
      </p>}

      <div className="lgpd-term-text lgpd-gate-scroll" tabIndex={0} role="region" aria-label="Texto do termo LGPD">
        {prompt.content}
      </div>

      <label className="inline-check">
        <input type="checkbox" checked={agreed} onChange={event => setAgreed(event.target.checked)} />
        <span>Declaro que li e concordo com os termos de privacidade e tratamento de dados pessoais (LGPD).</span>
      </label>

      <ErrorText error={accept.error} />

      <div className="form-footer lgpd-gate-footer">
        <Button variant="outline" disabled={accept.isPending || busySigningOut} onClick={signOut}>
          <LogOut size={16} />Sair
        </Button>
        <Button disabled={!agreed || accept.isPending} onClick={() => accept.mutate(undefined)}>
          <Check size={16} />{accept.isPending ? 'Registrando aceite…' : 'Aceitar e continuar'}
        </Button>
      </div>
    </section>
  </main>
}
