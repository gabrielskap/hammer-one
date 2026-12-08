import './auth.css'
import { useState, type ReactNode } from 'react'
import {
  ArrowUpRight,
  Building2,
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  KeyRound,
  Lock,
  Mail,
  Moon,
  Phone,
  ShieldCheck,
  Sparkles,
  Sun,
} from 'lucide-react'
import { Modal } from '../ui/components'
import { useTheme } from './theme'

type TrustTab = 'security' | 'company'

type AuthLayoutProps = {
  mode: 'pilot' | 'demo'
  /** Rótulo do ambiente exibido no cartão (ex.: Homologação). Sem rótulo, o chip não aparece. */
  environment?: string
  headline: string
  subtitle: string
  footerTag: string
  badgeText: string
  cardEyebrow: string
  children: ReactNode
}

const companyMetrics = [
  { value: 'Desde 2015', label: 'Foco em gestão pública e corporativa' },
  { value: '+30', label: 'Softwares e sistemas desenvolvidos' },
  { value: '89%', label: 'Índice de satisfação dos clientes' },
] as const

const securityPillars = [
  {
    icon: ShieldCheck,
    title: 'Controle RBAC e ABAC granular',
    detail: 'Permissões por unidade organizacional, escopo e vigência.',
  },
  {
    icon: KeyRound,
    title: 'Autenticação e sessão revogável',
    detail: 'Suporte a OpenID Connect (PKCE), Argon2id e cookies HttpOnly.',
  },
  {
    icon: FileCheck2,
    title: 'Conformidade LGPD e auditoria',
    detail: 'Rastreabilidade de alterações e governança operacional contínua.',
  },
] as const

const companyPillars = [
  {
    icon: Building2,
    title: 'Especialista no setor público e corporativo',
    detail: 'Sediada em Porto Alegre/RS, com mais de 95 profissionais no Brasil.',
  },
  {
    icon: Sparkles,
    title: 'Engenharia sob medida e inovação',
    detail: 'Sistemas personalizados, portais web, automação (RPA) e IA aplicada.',
  },
  {
    icon: CheckCircle2,
    title: 'Compromisso com ética e transparência',
    detail: 'Atuação pautada por integridade, excelência e Canal de Ética ativo.',
  },
] as const

function BrandLogo({ adaptive = false }: { adaptive?: boolean }) {
  const base = import.meta.env.BASE_URL
  return <div className={`brand ${adaptive ? 'brand-adaptive' : ''}`}>
    {adaptive && <img className="brand-color" src={`${base}hammer-consult-color.png`} alt="Hammer Consult" />}
    <img className="brand-white" src={`${base}hammer-consult-white.png`} alt="Hammer Consult" />
  </div>
}

function HexagonPattern() {
  return <svg className="auth-hex-art" viewBox="0 0 680 820" fill="none" aria-hidden="true">
    <defs>
      <pattern id="hammer-hex-grid" width="96" height="84" patternUnits="userSpaceOnUse">
        <path
          d="M24 2 L72 2 L94 42 L72 82 L24 82 L2 42 Z"
          stroke="currentColor"
          strokeWidth="0.85"
          opacity="0.16"
        />
        <circle cx="24" cy="2" r="1.6" fill="#04cd6c" opacity="0.28" />
        <circle cx="72" cy="82" r="1.6" fill="#04cd6c" opacity="0.2" />
      </pattern>
      <radialGradient id="hammer-hex-fade" cx="75%" cy="22%" r="65%">
        <stop offset="0%" stopColor="white" stopOpacity="0.95" />
        <stop offset="55%" stopColor="white" stopOpacity="0.45" />
        <stop offset="100%" stopColor="white" stopOpacity="0" />
      </radialGradient>
      <mask id="hammer-hex-mask">
        <rect width="680" height="820" fill="url(#hammer-hex-fade)" />
      </mask>
    </defs>
    <rect width="680" height="820" fill="url(#hammer-hex-grid)" mask="url(#hammer-hex-mask)" />
    <path
      d="M520 56 L612 108 L612 214 L520 266 L428 214 L428 108 Z"
      stroke="#04cd6c"
      strokeWidth="1.2"
      opacity="0.22"
    />
    <path
      d="M520 92 L582 128 L582 196 L520 232 L458 196 L458 128 Z"
      stroke="currentColor"
      strokeWidth="1"
      opacity="0.18"
    />
  </svg>
}

export function AuthLayout({
  mode,
  environment,
  headline,
  subtitle,
  footerTag,
  badgeText,
  cardEyebrow,
  children,
}: AuthLayoutProps) {
  const { theme, toggle } = useTheme()
  const dark = theme === 'dark'
  const [trustTab, setTrustTab] = useState<TrustTab>('security')
  const [supportOpen, setSupportOpen] = useState(false)
  const pillars = trustTab === 'security' ? securityPillars : companyPillars

  return <main className="login">
    <section className="login-brand-panel" aria-label="Credibilidade institucional Hammer Consult">
      <HexagonPattern />
      <header className="auth-brand-top">
        <BrandLogo />
        <span className="auth-status-pill">
          <span className="auth-status-dot" aria-hidden="true" />
          {badgeText}
        </span>
      </header>

      <div className="login-copy">
        <span className="auth-eyebrow">
          <ShieldCheck size={14} aria-hidden="true" />
          Hammer Consult · Soluções Governamentais e Corporativas
        </span>
        <h1>{headline}</h1>
        <p>{subtitle}</p>

        <div className="auth-trust-deck">
          <div className="auth-metrics-grid" aria-label="Indicadores da Hammer Consult">
            {companyMetrics.map(metric => (
              <div className="auth-metric-tile" key={metric.value}>
                <strong>{metric.value}</strong>
                <span>{metric.label}</span>
              </div>
            ))}
          </div>

          <div className="auth-deck-switcher" role="tablist" aria-label="Pilares de confiança">
            <button
              type="button"
              role="tab"
              aria-selected={trustTab === 'security'}
              className={trustTab === 'security' ? 'is-active' : ''}
              onClick={() => setTrustTab('security')}
            >
              Segurança e Governança
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={trustTab === 'company'}
              className={trustTab === 'company' ? 'is-active' : ''}
              onClick={() => setTrustTab('company')}
            >
              Sobre a Hammer Consult
            </button>
          </div>

          <ul className="auth-pillar-list" role="tabpanel" aria-label={trustTab === 'security' ? 'Segurança e Governança' : 'Sobre a Hammer Consult'}>
            {pillars.map(({ icon: Icon, title, detail }) => (
              <li key={title}>
                <span className="auth-pillar-icon" aria-hidden="true"><Icon size={16} /></span>
                <div>
                  <strong>{title}</strong>
                  <small>{detail}</small>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <footer className="auth-brand-footer">
        <a href="https://hammerconsult.com.br" target="_blank" rel="noopener noreferrer" className="auth-brand-site">
          hammerconsult.com.br <ArrowUpRight size={13} aria-hidden="true" />
        </a>
        <small>{footerTag}</small>
      </footer>
    </section>

    <section className="login-main">
      <div className="auth-main-topbar">
        <div className="auth-mobile-header">
          <div className="login-form-brand"><BrandLogo adaptive /></div>
          <span className="auth-mobile-trust">Desde 2015 · Porto Alegre/RS</span>
        </div>
        <div className="auth-main-utilities">
          <button
            type="button"
            className="auth-utility-btn"
            onClick={toggle}
            aria-label={dark ? 'Ativar modo claro' : 'Ativar modo escuro'}
            title={dark ? 'Ativar modo claro' : 'Ativar modo escuro'}
          >
            {dark ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
            <span>{dark ? 'Modo claro' : 'Modo escuro'}</span>
          </button>
        </div>
      </div>

      <div className="auth-card-wrap">
        <div className="login-card">
          <div className="auth-card-header">
            <span className="auth-card-eyebrow">
              <Lock size={13} aria-hidden="true" />
              {cardEyebrow}
            </span>
            {environment && <span className={`auth-env-chip ${mode === 'pilot' ? 'is-pilot' : 'is-demo'}`}>
              {environment}
            </span>}
          </div>

          <div className="login-form">
            {children}
          </div>

          <div className="auth-trust-strip" aria-label="Garantias do ambiente">
            <span><ShieldCheck size={13} aria-hidden="true" /> Controle por escopo</span>
            <span><FileCheck2 size={13} aria-hidden="true" /> Trilha de auditoria</span>
            <span><Lock size={13} aria-hidden="true" /> Conformidade LGPD</span>
          </div>
        </div>

        <div className="auth-main-footer">
          <button type="button" className="quiet-link" onClick={() => setSupportOpen(true)}>
            Segurança, suporte e ética
          </button>
          <a
            href="https://hammerconsult.com.br"
            target="_blank"
            rel="noopener noreferrer"
            className="auth-external-link"
          >
            Portal Hammer Consult <ExternalLink size={13} aria-hidden="true" />
          </a>
        </div>
      </div>
    </section>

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
              {mode === 'pilot'
                ? 'O Hammer One protege sessões com cookies HttpOnly revogáveis, hashing Argon2id para credenciais locais, autenticação corporativa OpenID Connect (PKCE S256) e controle de acesso RBAC/ABAC com registro em auditoria.'
                : 'O modo de demonstração executa localmente no navegador com dados fictícios para avaliação funcional de módulos, permissões e fluxos corporativos.'}
            </p>
          </div>

          <div className="auth-support-block">
            <h3>Canais oficiais Hammer Consult</h3>
            <ul className="auth-contact-list">
              <li>
                <Building2 size={15} aria-hidden="true" />
                <span><strong>Sede:</strong> Rua Caracas, nº 46, Sala 01 · Jardim Lindóia, Porto Alegre/RS</span>
              </li>
              <li>
                <Phone size={15} aria-hidden="true" />
                <span><strong>Atendimento / WhatsApp:</strong> (53) 99994-3060 · Fixo: (51) 3516-0636</span>
              </li>
              <li>
                <ShieldCheck size={15} aria-hidden="true" />
                <span><strong>Canal de Ética e Compliance:</strong> (51) 98029-6429</span>
              </li>
              <li>
                <Mail size={15} aria-hidden="true" />
                <span><strong>E-mail institucional:</strong> contato@hammerconsult.com.br</span>
              </li>
            </ul>
          </div>
        </div>
      </Modal>
    )}
  </main>
}
