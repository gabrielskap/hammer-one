import { Suspense, useEffect, useId, useRef, useState } from 'react'
import { ArrowUpRight, Bell, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, LogOut, Menu, Moon, Search, Sun, UserRound } from 'lucide-react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useWorkspaceMutation } from '../api/client'
import { apiClient } from '../api/http-client'
import { icons } from '../ui/icons'
import { Badge, Button, Empty, ErrorText, IconButton, initials, Loading, Modal } from '../ui/components'
import { AccountDialog } from './AccountDialog'
import { useApp } from './context'
import { companySettingsPath, projectsPath, type NavItem } from './navigation'
import { Brand } from './Brand'
import { findWorkspaceMatches, recordPath } from './search'
import { crmGroupId, currentGroup, financeGroupId, projectsGroupId, purchasesGroupId, rhDpGroupId, settingsGroupId, type SectorOperation } from './sectors'

type SessionActions = { signOut: () => void; busySigningOut?: boolean; onAccount?: () => void }
const version = `V${__HAMMER_VERSION__}`
const workspaceShortcutIds = ['dashboard', 'approvals', 'solicitacoes', 'portal', 'tarefas']
const expandableSectors: Record<string, { groupId: string; ariaLabel: string }> = {
  financeiro: { groupId: financeGroupId, ariaLabel: 'Submenus do Financeiro' },
  'rh-dp': { groupId: rhDpGroupId, ariaLabel: 'Submenus de RH e DP' },
  comercial: { groupId: crmGroupId, ariaLabel: 'Submenus de Comercial e CRM' },
  compras: { groupId: purchasesGroupId, ariaLabel: 'Submenus de Compras e Fornecedores' },
  projetos: { groupId: projectsGroupId, ariaLabel: 'Submenus de Projetos e Operações' },
}

function SectorAccordion({
  item,
  operations,
  ariaLabel,
  activeOperationPath,
  isOpen,
  isActive,
  collapsed,
  onToggle,
  onNavigate,
}: {
  item: NavItem
  operations: SectorOperation[]
  ariaLabel: string
  activeOperationPath?: string
  isOpen: boolean
  isActive: boolean
  collapsed: boolean
  onToggle: () => void
  onNavigate?: () => void
}) {
  const subNavId = useId()
  const Icon = icons[item.icon]

  return (
    <li>
      <button
        type="button"
        className={`side-link side-settings-toggle${isActive ? ' side-settings-current' : ''}`}
        title={collapsed ? item.name : undefined}
        aria-label={item.name}
        aria-expanded={isOpen}
        aria-controls={subNavId}
        onClick={onToggle}
      >
        <Icon size={17} aria-hidden="true" />
        <span>{item.name}</span>
        <ChevronDown className="side-chevron" size={14} aria-hidden="true" />
      </button>
      <div id={subNavId} className="side-operations side-operations-inline" hidden={!isOpen}>
        <ul aria-label={ariaLabel}>
          {operations.map(operation => {
            const SubIcon = icons[operation.icon]
            const isCurrent = activeOperationPath === operation.path
            return (
              <li key={operation.path}>
                <Link
                  to={operation.path}
                  title={operation.sidebarName ?? operation.name}
                  onClick={onNavigate}
                  className="side-operation"
                  aria-current={isCurrent ? 'page' : undefined}
                >
                  <SubIcon size={15} aria-hidden="true" />
                  <span>{operation.sidebarName ?? operation.name}</span>
                </Link>
              </li>
            )
          })}
        </ul>
      </div>
    </li>
  )
}

function Sidebar({ collapsed = false, onExpand, onNavigate, signOut, busySigningOut, onAccount }: SessionActions & {
  collapsed?: boolean; onExpand?: () => void; onNavigate?: () => void
}) {
  const { links, navigation, state, user } = useApp()
  const location = useLocation()
  const navigate = useNavigate()
  const active = currentGroup(navigation, location.pathname, location.search)
  const [selection, setSelection] = useState<{ locationKey: string; open: boolean }>()
  const [sectorSelection, setSectorSelection] = useState<{ locationKey: string; id?: string }>()
  const openSector = collapsed ? undefined : sectorSelection?.locationKey === location.key ? sectorSelection.id : active?.group.id
  const settingsActive = active?.group.id === settingsGroupId
  const settingsOpen = !collapsed && (selection?.locationKey === location.key ? selection.open : settingsActive)
  const navId = useId()
  const navRef = useRef<HTMLElement>(null)
  const org = state.org.find(unit => unit.id === user.organizationId)
  const workspace = links.filter(item => workspaceShortcutIds.includes(item.id))
  const areas = links.filter(item => item.path.startsWith('/setores/') && !workspaceShortcutIds.includes(item.id))
  const settings = navigation.find(group => group.id === settingsGroupId)

  useEffect(() => {
    const selected = navRef.current?.querySelector('[aria-current="page"]')
    if (selected instanceof HTMLElement) selected.scrollIntoView({ block: 'nearest' })
  }, [location.key])

  function renderShortcut(item: NavItem) {
    const Icon = icons[item.icon]
    const accordion = expandableSectors[item.id]
    if (accordion) {
      const group = navigation.find(entry => entry.id === accordion.groupId)
      const operations = group?.subdivisions.flatMap(subdivision => subdivision.operations.filter(op => op.id === item.id)) ?? []
      if (operations.length > 0) {
        return (
          <SectorAccordion
            key={item.id}
            item={item}
            operations={operations}
            ariaLabel={accordion.ariaLabel}
            activeOperationPath={active?.operation?.path}
            isOpen={openSector === accordion.groupId}
            isActive={active?.group.id === accordion.groupId || location.pathname === item.path}
            collapsed={collapsed}
            onToggle={() => {
              setSectorSelection({ locationKey: location.key, id: openSector === accordion.groupId ? undefined : accordion.groupId })
              if (collapsed) onExpand?.()
            }}
            onNavigate={onNavigate}
          />
        )
      }
    }
    return <li key={item.id}><NavLink to={item.path} end onClick={onNavigate} className="side-link" aria-label={item.name}
      title={collapsed ? item.name : undefined}><Icon size={17} aria-hidden="true" /><span>{item.name}</span></NavLink></li>
  }

  return <>
    <nav ref={navRef} className="side-nav" aria-label="Navegação principal">
      <div className="side-scroll">
        {workspace.length > 0 && <div className="nav-group">
          <h2>Workspace</h2><ul aria-label="Workspace">{workspace.map(renderShortcut)}</ul>
        </div>}
        {areas.length > 0 && <div className="nav-group">
          <h2>Setores</h2><ul aria-label="Setores">{areas.map(renderShortcut)}</ul>
        </div>}
      </div>
      {settings && <div className="side-settings">
        <button type="button" className={`side-link side-settings-toggle${settingsActive ? ' side-settings-current' : ''}`}
          title={collapsed ? settings.name : undefined} aria-label={settings.name} aria-expanded={settingsOpen} aria-controls={navId}
          onClick={() => {
            if (collapsed) onExpand?.()
            if (links.some(item => item.id === 'settings') && active?.operation?.path !== companySettingsPath) {
              void navigate(companySettingsPath)
              onNavigate?.()
            } else {
              setSelection({ locationKey: location.key, open: !settingsOpen })
            }
          }}>
          <icons.settings size={17} aria-hidden="true" /><span>{settings.name}</span><ChevronDown className="side-chevron" size={14} aria-hidden="true" />
        </button>
        <div id={navId} className="side-operations" hidden={!settingsOpen}>{settings.subdivisions.map((subdivision, index) => <div key={subdivision.name ?? index}>
          {subdivision.name && <div className="side-subdivision">{subdivision.name}</div>}
          <ul>{subdivision.operations.map(item => {
            const Icon = icons[item.icon]
            return <li key={item.path}>
              <Link to={item.path} onClick={onNavigate} className="side-operation"
                aria-current={active?.operation?.path === item.path ? 'page' : undefined}>
                <Icon size={15} aria-hidden="true" /><span>{item.name}</span>
              </Link>
            </li>
          })}</ul>
        </div>)}</div>
      </div>}
    </nav>
    <div className="side-account">
      <span className="avatar">{initials(user.name)}</span>
      <div className="side-account-text"><strong>{user.name}</strong><small>{org?.name ?? 'Sem unidade'}</small></div>
      {onAccount && <IconButton label="Minha conta" onClick={onAccount}><UserRound size={17} /></IconButton>}
      <IconButton label="Sair" onClick={signOut} disabled={busySigningOut}><LogOut size={17} /></IconButton>
    </div>
  </>
}

type Panel = 'search' | 'alerts' | 'menu' | 'about' | 'account' | null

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
  const markSeen = useWorkspaceMutation(apiClient.markNotifications)
  const lastSeen = state.notificationsSeenAt ?? ''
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
  const pageTitle = location.pathname === '/perfis/novo'
    ? (new URLSearchParams(location.search).has('copiar') ? 'Duplicar perfil' : 'Novo perfil')
    : location.pathname.startsWith('/perfis/') && location.pathname.endsWith('/editar')
      ? 'Editar perfil'
      : current?.name
  const showSectorBreadcrumb = location.pathname === projectsPath || active?.group.id === purchasesGroupId
  const sectorName = showSectorBreadcrumb || active?.group.name !== current?.name ? active?.group.name : undefined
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
    const latest = events[0]?.at
    if (latest) markSeen.mutate(latest)
  }

  return <div className={`shell ${collapsed ? 'shell-collapsed' : ''}`}>
    <a className="skip-link" href="#main-content" onClick={event => { event.preventDefault(); document.getElementById('main-content')?.focus() }}>Pular para o conteúdo</a>
    <aside className="sidebar" aria-label="Menu lateral">
      <div className="side-brand"><Link to="/" aria-label="Ir para a página inicial"><Brand /></Link><IconButton className="collapse-button" label={collapsed ? 'Expandir menu' : 'Recolher menu'} onClick={toggleSidebar}>
        {collapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
      </IconButton></div>
      <Sidebar collapsed={collapsed} onExpand={toggleSidebar} onAccount={() => setPanel('account')} {...session} />
    </aside>
    <div className="workspace">
      <header className="topbar">
        <nav className={`breadcrumbs${showSectorBreadcrumb ? ' breadcrumbs-projects' : ''}`} aria-label="Caminho da página">
          <IconButton className="mobile-trigger" label="Abrir menu" onClick={() => setPanel('menu')}><Menu size={21} /></IconButton>
          <Link className="mobile-brand" to="/" aria-label="Ir para a página inicial"><Brand adaptive /></Link>
          <span className="crumb-root">{state.settings.workspaceName}</span>
          <ChevronRight size={14} className="crumb-chevron" aria-hidden="true" />
          {showSectorBreadcrumb && <><span className="crumb-sector crumb-category">Setores</span><ChevronRight size={14} className="crumb-chevron" aria-hidden="true" /></>}
          {sectorName && <><span className="crumb-sector">{sectorName}</span><ChevronRight size={14} className="crumb-chevron" aria-hidden="true" /></>}
          <strong>{pageTitle ?? 'Workspace'}</strong>
        </nav>
        <div className="top-actions">
          <button type="button" aria-label="Buscar no workspace" className="search-button" onClick={() => { setSearch(''); setPanel('search') }}>
            <Search size={17} /><span>Buscar no workspace</span><kbd>Ctrl K</kbd>
          </button>
          <IconButton label={dark ? 'Ativar modo claro' : 'Ativar modo escuro'} onClick={onTheme}>{dark ? <Sun size={18} /> : <Moon size={18} />}</IconButton>
          <IconButton label={unread ? 'Notificações não lidas' : 'Notificações'} className="bell" onClick={() => setPanel('alerts')}><Bell size={19} />{unread && <span />}</IconButton>
          <IconButton label="Sobre o Hammer One" className="about-trigger" onClick={() => setPanel('about')}><CircleHelp size={19} /></IconButton>
        </div>
      </header>
      <main id="main-content" className="main" tabIndex={-1}>
        {workspaceError && <div className="panel form-body mb-4">
          <strong>Dados da última atualização</strong><ErrorText error={workspaceError} />
          <div><Button variant="outline" onClick={retry}>Tentar novamente</Button></div>
        </div>}
        <Suspense fallback={<Loading />}><Outlet /></Suspense>
      </main>
      <footer className="workspace-footer"><span>Hammer One</span><span>{version}</span></footer>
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
    {panel === 'menu' && <Modal title="Menu" description="Selecione a página que deseja abrir." onClose={close} placement="navigation" footer={null}>
      <div className="mobile-nav"><Sidebar onNavigate={close} onAccount={() => setPanel('account')} {...session} /></div>
    </Modal>}
    {panel === 'account' && <AccountDialog onClose={close} />}
    {panel === 'about' && <Modal title="Sobre o Hammer One" description={version} onClose={close}>
      <div className="form-body"><p>Os registros ficam no servidor da Hammer, que valida as permissões de cada conta e registra as alterações na auditoria.</p></div>
    </Modal>}
  </div>
}
