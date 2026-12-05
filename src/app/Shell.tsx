import { Suspense, useEffect, useId, useRef, useState } from 'react'
import { ArrowUpRight, Bell, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, LogOut, Menu, Moon, Search, Sun } from 'lucide-react'
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useDemoMutation } from '../api/client'
import { pilotClient } from '../api/pilot-client'
import { icons } from '../ui/icons'
import { Badge, Button, Empty, ErrorText, IconButton, initials, Loading, Modal } from '../ui/components'
import { useApp } from './context'
import { projectsPath } from './navigation'
import { Brand } from './Login'
import { findWorkspaceMatches, recordPath } from './search'
import { currentGroup, settingsGroupId, type VisibleGroup } from './sectors'

type SessionActions = { signOut: () => void; busySigningOut?: boolean; pilot?: boolean }

function Sidebar({ collapsed = false, onExpand, onNavigate, signOut, busySigningOut, pilot }: SessionActions & {
  collapsed?: boolean; onExpand?: () => void; onNavigate?: () => void
}) {
  const { navigation, state, user } = useApp()
  const location = useLocation()
  const active = currentGroup(navigation, location.pathname, location.search)
  const [selection, setSelection] = useState<{ locationKey: string; groupId?: string }>()
  const expanded = selection?.locationKey === location.key ? selection.groupId : active?.group.id
  const navId = useId()
  const navRef = useRef<HTMLElement>(null)
  const currentProject = location.pathname === projectsPath ? new URLSearchParams(location.search).get('projeto') : null
  const org = state.org.find(unit => unit.id === user.organizationId)
  const sectors = navigation.filter(group => group.id !== settingsGroupId)
  const settings = navigation.find(group => group.id === settingsGroupId)

  useEffect(() => {
    const selected = navRef.current?.querySelector('[aria-current="page"]')
    if (selected instanceof HTMLElement) selected.scrollIntoView({ block: 'nearest' })
  }, [location.key])

  function renderGroup(group: VisibleGroup) {
    const Icon = icons[group.icon]
    const open = !collapsed && expanded === group.id
    const panel = `${navId}-${group.id}`
    const selected = active?.group.id === group.id
    return <li key={group.id}>
      <button type="button" className={`side-link side-sector-toggle${selected ? ' side-sector-current' : ''}`}
        title={collapsed ? group.name : undefined} aria-label={group.name} aria-expanded={open} aria-controls={panel}
        onClick={() => {
          setSelection({ locationKey: location.key, groupId: open ? undefined : group.id })
          if (collapsed) onExpand?.()
        }}>
        <Icon size={18} aria-hidden="true" /><span>{group.name}</span><ChevronDown className="side-chevron" size={14} aria-hidden="true" />
      </button>
      <div id={panel} className="side-operations" hidden={!open}>{group.subdivisions.map((subdivision, index) => <div key={subdivision.name ?? index}>
        {subdivision.name && <div className="side-subdivision">{subdivision.name}</div>}
        <ul>{subdivision.operations.map(item => {
          const current = active?.operation?.path === item.path
          const path = item.projectBook && currentProject ? `${item.path}&${new URLSearchParams({ projeto: currentProject })}` : item.path
          return <li key={item.path}>
            <Link to={path} onClick={onNavigate} className="side-operation" aria-current={current ? 'page' : undefined}>
              <span>{item.name}</span>{item.planned && <small>Planejado</small>}
            </Link>
          </li>
        })}</ul>
      </div>)}</div>
    </li>
  }

  return <>
    <nav ref={navRef} className="side-nav" aria-label="Navegação principal">
      {sectors.length > 0 && <div className="nav-group">
        <h2>Setores</h2>
        <ul className="side-sectors" aria-label="Setores">{sectors.map(renderGroup)}</ul>
      </div>}
      {settings && <ul className="side-sectors side-settings" aria-label="Configurações do sistema">{renderGroup(settings)}</ul>}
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
  const { state, user, links, navigation, can } = workspace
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
  const active = currentGroup(navigation, location.pathname, location.search)
  const current = active?.operation ?? links.find(link => link.path === location.pathname)
  const sectorName = active?.group.name !== current?.name ? active?.group.name : undefined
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
      <div className="side-brand"><Link to="/" aria-label="Ir para a página inicial"><Brand /></Link><IconButton className="collapse-button" label={collapsed ? 'Expandir menu' : 'Recolher menu'} onClick={toggleSidebar}>
        {collapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
      </IconButton></div>
      <Sidebar collapsed={collapsed} onExpand={toggleSidebar} {...session} />
    </aside>
    <div className="workspace">
      <header className="topbar">
        <div className="breadcrumbs">
          <IconButton className="mobile-trigger" label="Abrir menu" onClick={() => setPanel('menu')}><Menu size={21} /></IconButton>
          <Link className="mobile-brand" to="/" aria-label="Ir para a página inicial"><Brand adaptive /></Link>
          <span className="crumb-root">{state.settings.workspaceName}</span>
          <ChevronRight size={14} className="crumb-chevron" aria-hidden="true" />
          {sectorName && <><span className="crumb-sector">{sectorName}</span><ChevronRight size={14} className="crumb-chevron" aria-hidden="true" /></>}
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
    {panel === 'search' && <Modal title="Buscar no workspace" description="Encontre operações e registros disponíveis para sua conta." onClose={close}>
      <div className="form-body">
        <form onSubmit={event => { event.preventDefault(); if (results[0]) { navigate(results[0].path); close() } }}>
          <input autoFocus type="search" aria-label="Setor, operação ou registro" value={search} onChange={event => setSearch(event.target.value)} placeholder="Busque por nome, e-mail ou código…" />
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
    {panel === 'menu' && <Modal title="Menu" description="Escolha um setor para ver suas operações." onClose={close} drawer>
      <div className="mobile-nav"><Sidebar onNavigate={close} {...session} /></div>
    </Modal>}
    {panel === 'about' && <Modal title="Sobre o Hammer One" description={session.pilot ? 'V0.1 · Ambiente conectado' : 'V0.1 · Ambiente de demonstração'} onClose={close}>
      <div className="form-body"><p>{session.pilot ? 'O servidor do piloto armazena os registros e valida as permissões da conta.' :
        'Os registros são fictícios. As alterações ficam no navegador e podem ser restauradas pela tela de entrada.'}</p></div>
    </Modal>}
  </div>
}
