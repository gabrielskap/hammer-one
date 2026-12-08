import './auth.css'
import { useState, type ReactNode } from 'react'
import { ArrowUpRight, Building2, Check, FileCheck2, Lock, Mail, Moon, Phone, ShieldCheck, Sun } from 'lucide-react'
import { Modal } from '../ui/components'
import { Brand } from './Brand'
import { useTheme } from './theme'

type AuthLayoutProps = {
  /** Rótulo do ambiente exibido no cartão (ex.: Homologação). Sem rótulo, o chip não aparece. */
  environment?: string
  headline: string
  subtitle: string
  footerTag: string
  badgeText: string
  cardEyebrow: string
  children: ReactNode
}

const institutionalHighlights = [
  'Histórico de sucesso desde 2015 em gestão pública e corporativa',
  'Controle granular RBAC e ABAC por unidade, escopo e vigência',
  'Sessões revogáveis com OpenID Connect (PKCE), Argon2id e cookies HttpOnly',
  'Conformidade LGPD com trilha de auditoria e governança contínua',
] as const

const companyMetrics = [
  { value: 'Desde 2015', label: 'Atuação institucional' },
  { value: '+30', label: 'Sistemas desenvolvidos' },
  { value: '89%', label: 'Satisfação dos clientes' },
] as const

export function AuthLayout({ environment, headline, subtitle, footerTag, badgeText, cardEyebrow, children }: AuthLayoutProps) {
  const { theme, toggle } = useTheme()
  const dark = theme === 'dark'
  const [supportOpen, setSupportOpen] = useState(false)

  return (
    <div className="login-page">
      <header className="auth-topbar">
        <div className="auth-topbar-inner">
          <div className="auth-topbar-left">
            <span className="auth-system-name">Hammer One</span>
            <span className="auth-status-pill">
              <span className="auth-status-dot" aria-hidden="true" />
              {badgeText}
            </span>
          </div>

          <div className="auth-topbar-right">
            <a href="https://hammerconsult.com.br" target="_blank" rel="noopener noreferrer" className="auth-topbar-link">
              hammerconsult.com.br
              <ArrowUpRight size={14} aria-hidden="true" />
            </a>
            <button
              type="button"
              className="auth-utility-btn"
              onClick={toggle}
              aria-label={dark ? 'Ativar modo claro' : 'Ativar modo escuro'}
              title={dark ? 'Ativar modo claro' : 'Ativar modo escuro'}
            >
              {dark ? <Sun size={15} aria-hidden="true" /> : <Moon size={15} aria-hidden="true" />}
              <span>{dark ? 'Modo claro' : 'Modo escuro'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="auth-stage">
        <div className="auth-grid">
          <section className="auth-intro" aria-label="Credibilidade institucional Hammer Consult">
            <span className="auth-kicker">Soluções Governamentais e Corporativas</span>
            <h1>{headline}</h1>
            <p className="auth-subtitle">{subtitle}</p>

            <ul className="auth-highlights">
              {institutionalHighlights.map(item => (
                <li key={item}>
                  <span className="auth-check-badge" aria-hidden="true">
                    <Check size={14} strokeWidth={2.5} />
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            <dl className="auth-metrics" aria-label="Indicadores da Hammer Consult">
              {companyMetrics.map(metric => (
                <div className="auth-metric-item" key={metric.value}>
                  <dt>{metric.label}</dt>
                  <dd>{metric.value}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="auth-card-col" aria-label="Autenticação">
            <div className="login-card">
              <div className="auth-card-brand-row">
                <div className="auth-card-logo">
                  <Brand adaptive />
                </div>
                <div className="auth-card-badges">
                  {environment && <span className="auth-env-chip">{environment}</span>}
                  <span className="auth-card-eyebrow">
                    <Lock size={12} aria-hidden="true" />
                    {cardEyebrow}
                  </span>
                </div>
              </div>

              <div className="login-form">{children}</div>

              <div className="auth-trust-strip" aria-label="Garantias do ambiente">
                <span>
                  <ShieldCheck size={13} aria-hidden="true" /> Controle por escopo
                </span>
                <span>
                  <FileCheck2 size={13} aria-hidden="true" /> Trilha de auditoria
                </span>
                <span>
                  <Lock size={13} aria-hidden="true" /> Conformidade LGPD
                </span>
              </div>
            </div>

            <div className="auth-card-footer">
              <button type="button" className="quiet-link" onClick={() => setSupportOpen(true)}>
                Segurança, suporte e ética
              </button>
              <span className="auth-version-tag">{footerTag}</span>
            </div>
          </section>
        </div>
      </main>

      {supportOpen && (
        <Modal
          title="Segurança, Suporte e Ética"
          description="Canais oficiais da Hammer Consultoria Ltda e diretrizes do ambiente Hammer One."
          onClose={() => setSupportOpen(false)}
        >
          <div className="form-body auth-support-modal">
            <div className="auth-support-block">
              <h3>Postura de segurança</h3>
              <p>
                {
                  'O Hammer One protege sessões com cookies HttpOnly revogáveis, hashing Argon2id para credenciais locais, autenticação corporativa OpenID Connect (PKCE S256) e controle de acesso RBAC/ABAC com registro em auditoria.'
                }
              </p>
            </div>

            <div className="auth-support-block">
              <h3>Canais oficiais Hammer Consult</h3>
              <ul className="auth-contact-list">
                <li>
                  <Building2 size={15} aria-hidden="true" />
                  <span>
                    <strong>Sede:</strong> Rua Caracas, nº 46, Sala 01 · Jardim Lindóia, Porto Alegre/RS
                  </span>
                </li>
                <li>
                  <Phone size={15} aria-hidden="true" />
                  <span>
                    <strong>Atendimento / WhatsApp:</strong> (53) 99994-3060 · Fixo: (51) 3516-0636
                  </span>
                </li>
                <li>
                  <ShieldCheck size={15} aria-hidden="true" />
                  <span>
                    <strong>Canal de Ética e Compliance:</strong> (51) 98029-6429
                  </span>
                </li>
                <li>
                  <Mail size={15} aria-hidden="true" />
                  <span>
                    <strong>E-mail institucional:</strong> contato@hammerconsult.com.br
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
