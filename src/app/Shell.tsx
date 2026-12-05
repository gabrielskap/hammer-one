import { Suspense, useEffect, useState } from 'react'
import { ArrowUpRight, Bell, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, LogOut, Menu, Moon, Search, Sun } from 'lucide-react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useDemoMutation } from '../api/client'
import { pilotClient } from '../api/pilot-client'
import { icons } from '../ui/icons'
import { Badge, Button, Empty, ErrorText, IconButton, initials, Loading, Modal } from '../ui/components'
import { useApp } from './context'
import { adminLinks, type NavItem } from './navigation'
import { Brand } from './Login'
import { findWorkspaceMatches, recordPath } from './search'

type SessionActions = { signOut: () => void; busySigningOut?: boolean; pilot?: boolean }

function Sidebar({ collapsed = false, onNavigate, signOut, busySigningOut, pilot }: SessionActions & {
  collapsed?: boolean; onNavigate?: () => void
}) {
  const { links, state, user } = useApp()
  const [expanded, setExpanded] = useState(false)
  const main = links.filter(link => ['/', '/modulos', '/modulos/solicitacoes', '/aprovacoes', '/modulos/portal', '/modulos/tarefas'].includes(link.path))
  const admin = links.filter(link => adminLinks.some(item => item.id === link.id))
  const operations = links.filter(link => link.path.startsWith('/modulos/') && !main.includes(link))
  const featured = ['financeiro', 'rh-dp', 'projetos', 'importacoes', 'relatorios']
  const selected = expanded ? operations : operations.filter(item => featured.includes(item.id))
  const org = state.org.find(unit => unit.id === user.organizationId)
  function renderLink(item: NavItem) {
    const Icon = icons[item.icon]
    return <NavLink key={item.path} end to={item.path} onClick={onNavigate} title={collapsed ? item.name : undefined}
      aria-label={item.name} className={({ isActive }) => `side-link ${isActive ? 'side-active' : ''}`}>
      <Icon size={18} /><span>{item.name}</span>
    </NavLink>
  }
  return <>
    <nav className="side-nav" aria-label="Navegação principal">
      <div className="nav-group"><h2>Workspace</h2>{main.map(renderLink)}</div>
      {selected.length > 0 && <div className="nav-group"><h2>Operação</h2>{selected.map(renderLink)}
        {!collapsed && operations.length > selected.length && <button className="side-more" type="button" onClick={() => setExpanded(true)}>Ver mais módulos <ChevronDown size={14} /></button>}
        {!collapsed && expanded && <button className="side-more" type="button" onClick={() => setExpanded(false)}>Exibir atalhos <ChevronDown size={14} className="rotate-180" /></button>}
      </div>}
      {admin.length > 0 && <div className="nav-group"><h2>Administração</h2>{admin.map(renderLink)}</div>}
    </nav>
    <div className="side-account">
      <span className="avatar">{initials(user.name)}</span>
      <div className="side-account-text"><strong>{user.name}</strong><small>{org?.name ?? 'Ambiente demo'}</small></div>
      <IconButton label={pilot ? 'Sair do piloto' : 'Sair da demonstração'} onClick={signOut} disabled={busySigningOut}><LogOut size={17} /></IconButton>
    </div>
  </>
}

type Panel = 'search' | 'alerts' | 'menu' | 'about' | null

export function Shell({ dark, onTheme, workspaceError, retry, ...session }: SessionActions & {
  dark: boolean; onTheme: () => void; workspaceError?: Error | null; retry?: () => void
}) {
  const workspace = useApp()
  const { state, user, links, can } = workspace
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('hammer-one:collapsed') === 'yes')
  const [panel, setPanel] = useState<Panel>(null)
  const [search, setSearch] = useState('')
  const location = useLocation()
  const navigate = useNavigate()
  const alertKey = `hammer-one:alerts:${user.id}`
  const [localSeen, setLocalSeen] = useState(() => localStorage.getItem(alertKey) ?? '')
  const markSeen = useDemoMutation(pilotClient.markNotifications)
  const lastSeen = session.pilot ? state.notificationsSeenAt ?? '' : localSeen
  const requestLink = links.find(link => link.id === 'solicitacoes')
  const requestUpdates = requestLink ? state.approvals.flatMap(item => {
    if (item.ownerId !== user.id || !item.reviewedAt || item.status === 'pending') return []
    return [{
      id: item.id, title: item.status === 'approved' ? 'Sua solicitação foi aprovada' : 'Sua solicitação foi devolvida',
      detail: item.title, at: item.reviewedAt, path: recordPath(requestLink.path, item.id),
    }]
  }) : []
  const activity = can('audit', 'read') ? state.activity.slice(0, 8).map(event => ({ ...event, path: '/auditoria' })) : []
  const events = [...requestUpdates, ...activity].sort((left, right) => right.at.localeCompare(left.at)).slice(0, 8)
  const unread = events.some(event => event.at > lastSeen)
  const current = links.find(link => link.path === location.pathname)
  const results = panel === 'search' ? findWorkspaceMatches(workspace, search) : []
  const close = () => setPanel(null)

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSearch('')
        setPanel('search')
      }
    }
    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [location.pathname, location.search])

  function toggleSidebar() {
    localStorage.setItem('hammer-one:collapsed', collapsed ? 'no' : 'yes')
    setCollapsed(!collapsed)
  }

  function markRead() {
    if (session.pilot) {
      const latest = events[0]?.at
      if (latest) markSeen.mutate(latest)
      return
    }
    const now = new Date().toISOString()
    localStorage.setItem(alertKey, now)
    setLocalSeen(now)
  }

  return <div className={`shell ${collapsed ? 'shell-collapsed' : ''}`}>
    <a className="skip-link" href="#main-content" onClick={event => { event.preventDefault(); document.getElementById('main-content')?.focus() }}>Pular para o conteúdo</a>
    <aside className="sidebar" aria-label="Menu lateral">
      <div className="side-brand"><Brand /><IconButton className="collapse-button" label={collapsed ? 'Expandir menu' : 'Recolher menu'} onClick={toggleSidebar}>
        {collapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
      </IconButton></div>
      <Sidebar collapsed={collapsed} {...session} />
    </aside>
    <div className="workspace">
      <header className="topbar">
        <div className="breadcrumbs">
          <IconButton className="mobile-trigger" label="Abrir menu" onClick={() => setPanel('menu')}><Menu size={21} /></IconButton>
          <div className="mobile-brand"><Brand adaptive /></div>
          <span className="crumb-root">{state.settings.workspaceName}</span>
          <ChevronRight size={14} className="crumb-chevron" />
          <strong>{current?.name ?? 'Workspace'}</strong>
        </div>
        <div className="top-actions">
          <button type="button" aria-label="Buscar no workspace" className="search-button" onClick={() => { setSearch(''); setPanel('search') }}>
            <Search size={17} /><span>Buscar no workspace</span><kbd>Ctrl K</kbd>
          </button>
          <IconButton label={dark ? 'Ativar modo claro' : 'Ativar modo escuro'} onClick={onTheme}>{dark ? <Sun size={18} /> : <Moon size={18} />}</IconButton>
          <IconButton label={unread ? 'Notificações não lidas' : 'Notificações'} className="bell" onClick={() => setPanel('alerts')}><Bell size={19} />{unread && <span />}</IconButton>
          <IconButton label={session.pilot ? 'Sobre o piloto' : 'Sobre a demonstração'} className="about-trigger" onClick={() => setPanel('about')}><CircleHelp size={19} /></IconButton>
        </div>
      </header>
      <main id="main-content" className="main" tabIndex={-1}>
        {workspaceError && <div className="panel form-body mb-4">
          <strong>Dados da última atualização</strong><ErrorText error={workspaceError} />
          <div><Button variant="outline" onClick={retry}>Tentar novamente</Button></div>
        </div>}
        <Suspense fallback={<Loading label={session.pilot ? 'Carregando piloto…' : undefined} />}><Outlet /></Suspense>
      </main>
      <footer className="workspace-footer"><span>Hammer One</span><span>{session.pilot ? 'V0.1 · Ambiente conectado' : 'V0.1 · Ambiente de demonstração'}</span></footer>
    </div>
    {panel === 'search' && <Modal title="Buscar no workspace" description="Encontre páginas, módulos e registros disponíveis para sua conta." onClose={close}>
      <div className="form-body">
        <form onSubmit={event => { event.preventDefault(); if (results[0]) { navigate(results[0].path); close() } }}>
          <input autoFocus type="search" aria-label="Página, módulo ou registro" value={search} onChange={event => setSearch(event.target.value)} placeholder="Busque por nome, e-mail ou código…" />
        </form>
        {search.trim() && <span role="status" className="sr-only">{results.length} {results.length === 1 ? 'resultado' : 'resultados'}</span>}
        <div className="search-results">
          {results.map(item => { const Icon = icons[item.icon]; return <Link to={item.path} onClick={close} key={item.path}>
            <Icon size={17} /><span>{item.name}{item.detail && <small>{item.detail}</small>}</span><ArrowUpRight size={15} />
          </Link> })}
          {!results.length && <p className="muted">Nenhum resultado encontrado.</p>}
        </div>
      </div>
    </Modal>}
    {panel === 'alerts' && <Modal title="Notificações" description="Decisões sobre suas solicitações e outras atualizações disponíveis para sua conta." onClose={close}>
      <div className="form-body">
        {unread && <button className="quiet-link" onClick={markRead} disabled={markSeen.isPending}>Marcar todas como lidas</button>}
        <ErrorText error={markSeen.error} />
        {events.length ? <ul className="notification-list">{events.map(event => <li key={event.id}>
          <Link to={event.path} onClick={close}><strong>{event.title}</strong><small>{event.detail}</small></Link>
          {event.at > lastSeen && <Badge tone="green">Nova</Badge>}
        </li>)}</ul>
          : <Empty title="Nenhuma notificação" description="As atualizações disponíveis aparecerão aqui." />}
      </div>
    </Modal>}
    {panel === 'menu' && <Modal title="Menu" description="Navegação do workspace." onClose={close}>
      <div className="mobile-nav"><Sidebar onNavigate={close} {...session} /></div>
    </Modal>}
    {panel === 'about' && <Modal title="Sobre o Hammer One" description={session.pilot ? 'V0.1 · Ambiente conectado' : 'V0.1 · Ambiente de demonstração'} onClose={close}>
      <div className="form-body"><p>{session.pilot ? 'O servidor do piloto armazena os registros e valida as permissões da conta.' :
        'Os registros são fictícios. As alterações ficam no navegador e podem ser restauradas pela tela de entrada.'}</p></div>
    </Modal>}
  </div>
}
