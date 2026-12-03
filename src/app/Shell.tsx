import { Suspense, useEffect, useState } from 'react'
import { ArrowUpRight, Bell, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, LogOut, Menu, Moon, Search, Sun } from 'lucide-react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { icons } from '../ui/icons'
import { Badge, Empty, IconButton, initials, Loading, Modal, normalize } from '../ui/components'
import { useApp } from './context'
import { adminLinks, type NavItem } from './navigation'
import { Brand } from './Login'
import { setSession } from './session'

function Sidebar({ collapsed = false, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  const { links, state, user } = useApp()
  const [expanded, setExpanded] = useState(false)
  const main = links.filter(link => ['/', '/modulos', '/aprovacoes'].includes(link.path))
  const admin = links.filter(link => adminLinks.some(item => item.id === link.id))
  const operations = links.filter(link => link.path.startsWith('/modulos/'))
  const featured = ['financeiro', 'rh-dp', 'projetos', 'contratos', 'importacoes']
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
      <IconButton label="Sair da demonstração" onClick={() => setSession('')}><LogOut size={17} /></IconButton>
    </div>
  </>
}

type Panel = 'search' | 'alerts' | 'menu' | 'about' | null

export function Shell({ dark, onTheme }: { dark: boolean; onTheme: () => void }) {
  const { state, user, links, can } = useApp()
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('hammer-one:collapsed') === 'yes')
  const [panel, setPanel] = useState<Panel>(null)
  const [search, setSearch] = useState('')
  const location = useLocation()
  const navigate = useNavigate()
  const alertKey = `hammer-one:alerts:${user.id}`
  const [lastSeen, setLastSeen] = useState(() => localStorage.getItem(alertKey) ?? '')
  const events = can('audit', 'read') ? state.activity.slice(0, 5) : []
  const unread = events.some(event => event.at > lastSeen)
  const current = links.find(link => link.path === location.pathname)
  const results = links.filter(item => normalize(item.name).includes(normalize(search))).slice(0, 12)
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
  }, [location.pathname])

  function toggleSidebar() {
    localStorage.setItem('hammer-one:collapsed', collapsed ? 'no' : 'yes')
    setCollapsed(!collapsed)
  }

  function markRead() {
    const now = new Date().toISOString()
    localStorage.setItem(alertKey, now)
    setLastSeen(now)
  }

  return <div className={`shell ${collapsed ? 'shell-collapsed' : ''}`}>
    <a className="skip-link" href="#main-content" onClick={event => { event.preventDefault(); document.getElementById('main-content')?.focus() }}>Pular para o conteúdo</a>
    <aside className="sidebar" aria-label="Menu lateral">
      <div className="side-brand"><Brand /><IconButton className="collapse-button" label={collapsed ? 'Expandir menu' : 'Recolher menu'} onClick={toggleSidebar}>
        {collapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
      </IconButton></div>
      <Sidebar collapsed={collapsed} />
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
          <IconButton label="Sobre a demonstração" className="about-trigger" onClick={() => setPanel('about')}><CircleHelp size={19} /></IconButton>
        </div>
      </header>
      <main id="main-content" className="main" tabIndex={-1}><Suspense fallback={<Loading />}><Outlet /></Suspense></main>
      <footer className="workspace-footer"><span>Hammer One</span><span>V0.1 · Ambiente de demonstração</span></footer>
    </div>
    {panel === 'search' && <Modal title="Buscar no workspace" description="Encontre módulos e páginas disponíveis para a conta atual." onClose={close}>
      <div className="form-body">
        <form onSubmit={event => { event.preventDefault(); if (results[0]) { navigate(results[0].path); close() } }}>
          <input autoFocus type="search" aria-label="Nome da página ou módulo" value={search} onChange={event => setSearch(event.target.value)} placeholder="Digite para buscar…" />
        </form>
        <div className="search-results">
          {results.map(item => { const Icon = icons[item.icon]; return <Link to={item.path} onClick={close} key={item.path}><Icon size={17} />{item.name}<ArrowUpRight size={15} /></Link> })}
          {!results.length && <p className="muted">Nenhum resultado encontrado.</p>}
        </div>
      </div>
    </Modal>}
    {panel === 'alerts' && <Modal title="Notificações" description="Atividade recente disponível para a conta atual." onClose={close}>
      <div className="form-body">
        {unread && <button className="quiet-link" onClick={markRead}>Marcar todas como lidas</button>}
        {events.length ? <ul className="notification-list">{events.map(event => <li key={event.id}><strong>{event.title}</strong><span>{event.detail}</span>{event.at > lastSeen && <Badge tone="green">Nova</Badge>}</li>)}</ul>
          : <Empty title="Nenhuma notificação" description="As atualizações disponíveis aparecerão aqui." />}
      </div>
    </Modal>}
    {panel === 'menu' && <Modal title="Menu" description="Navegação do ambiente de demonstração." onClose={close}>
      <div className="mobile-nav"><Sidebar onNavigate={close} /></div>
    </Modal>}
    {panel === 'about' && <Modal title="Sobre o Hammer One" description="V0.1 · Ambiente de demonstração" onClose={close}>
      <div className="form-body"><p>Os registros são fictícios. As alterações ficam no navegador e podem ser restauradas pela tela de entrada.</p></div>
    </Modal>}
  </div>
}
