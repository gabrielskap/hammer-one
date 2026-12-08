import { lazy, useEffect, useRef, type ComponentType } from 'react'
import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { pilotMode, stateKey, useWorkspace } from '../api/client'
import { ApiIssue } from '../api/http-demo'
import { pilotClient } from '../api/pilot-client'
import { storageKey } from '../api/mock'
import { userAccess } from '../domain/access'
import { areas, type AreaId } from '../domain/catalog'
import { workspaceBooks } from '../domain/books'
import type { DemoState, User } from '../domain/model'
import type { PilotAuthentication } from '../domain/pilot'
import { Dashboard } from '../features/dashboard/Dashboard'
import { Approvals, Audit } from '../features/workspace/Activity'
import { PlannedSector } from '../features/workspace/PlannedSector'
import { Button, Empty, ErrorText, LinkButton, Loading } from '../ui/components'
import { Workspace, useApp, type WorkspaceContext } from './context'
import { Login } from './Login'
import { PilotLogin } from './PilotLogin'
import { areaPath, visibleLinks } from './navigation'
import { currentGroup, groupOperations, visibleGroups } from './sectors'
import { expiredSession, setSession, useSession } from './session'
import { Shell } from './Shell'
import { useTheme } from './theme'

const Users = lazy(() => import('../features/admin/Users').then(module => ({ default: module.Users })))
const Profiles = lazy(() => import('../features/admin/Profiles').then(module => ({ default: module.Profiles })))
const Organization = lazy(() => import('../features/admin/Organization').then(module => ({ default: module.Organization })))
const Settings = lazy(() => import('../features/admin/Settings').then(module => ({ default: module.Settings })))
const RecordPage = lazy(() => import('../features/records/Records').then(module => ({ default: module.Records })))
const ProjectOperation = lazy(() => import('../features/projects/Projects').then(module => ({ default: module.ProjectOperation })))
const areaPages: Partial<Record<AreaId, ComponentType>> = {
  projetos: lazy(() => import('../features/projects/Projects').then(module => ({ default: module.Projects }))),
  importacoes: lazy(() => import('../features/imports/Imports').then(module => ({ default: module.Imports }))),
  solicitacoes: lazy(() => import('../features/workspace/Requests').then(module => ({ default: module.Requests }))),
  relatorios: lazy(() => import('../features/reports/Reports').then(module => ({ default: module.Reports }))),
  portal: lazy(() => import('../features/workspace/Portal').then(module => ({ default: module.Portal }))),
  tarefas: lazy(() => import('../features/workspace/Portal').then(module => ({ default: module.TaskCalendar }))),
}

const pilotPages: Partial<Record<AreaId, ComponentType<{ kind?: string }>>> = {
  financeiro: lazy(() => import('../features/finance/FinancePage').then(module => ({ default: module.FinancePage }))),
  compras: lazy(() => import('../features/finance/PurchasesPage').then(module => ({ default: module.PurchasesPage }))),
  contratos: lazy(() => import('../features/contracts/ContractsPage').then(module => ({ default: module.ContractsPage }))),
  comercial: lazy(() => import('../features/contracts/CrmPage').then(module => ({ default: module.CrmPage }))),
  'rh-dp': lazy(() => import('../features/people/PeoplePage').then(module => ({ default: module.PeoplePage }))),
}

function AccessDenied() {
  const { links, navigation } = useApp()
  const destination = links.find(item => item.id === 'dashboard') ?? navigation.flatMap(groupOperations)[0]
  return <Empty title="Página indisponível" description="A página está desativada ou fora do acesso da conta atual."
    action={destination && <LinkButton to={destination.path} back>Voltar à navegação</LinkButton>} />
}

function AreaRoute() {
  const { id } = useParams()
  const { links, navigation, mode } = useApp()
  const { pathname, search } = useLocation()
  const area = areas.find(item => item.id === id)
  if (!area) return <NotFound />
  if (!links.some(item => item.id === id)) return <AccessDenied />
  const operation = currentGroup(navigation, pathname, search)?.operation
  if (new URLSearchParams(search).has('operacao') && !operation) return <AccessDenied />
  if (operation?.projectBook) return <ProjectOperation key={operation.slug} book={operation.projectBook} title={operation.name} />
  // No piloto, os módulos com modelo próprio substituem o cadastro genérico da demonstração.
  const PilotPage = mode === 'pilot' ? pilotPages[area.id] : undefined
  if (PilotPage) return <PilotPage key={operation?.slug ?? ''} kind={operation?.kind} />
  const book = workspaceBooks.find(key => key === area.id)
  if (book) return <RecordPage key={`${book}:${operation?.slug ?? ''}`} book={book} kind={operation?.kind}
    title={operation?.kind ? operation.name : undefined} />
  const Page = areaPages[area.id]
  if (Page) return <Page />
  return <PlannedSector title={operation?.name ?? area.name} description={area.description} icon={area.icon} next={area.next} />
}

function PlannedRoute() {
  const { navigation } = useApp()
  const { pathname, search } = useLocation()
  const operation = currentGroup(navigation, pathname, search)?.operation
  if (!operation?.scope) return <AccessDenied />
  return <PlannedSector title={operation.name} description={operation.scope} icon={operation.icon} />
}

function LegacyArea() {
  const { id } = useParams()
  const { search } = useLocation()
  return id ? <Navigate to={{ pathname: areaPath(id), search }} replace /> : <Navigate to="/" replace />
}

function NotFound() {
  return <Empty title="Página não encontrada" description="Confira o endereço ou volte ao workspace." action={<LinkButton to="/" back>Voltar à visão geral</LinkButton>} />
}

function DemoApp() {
  const session = useSession()
  const expired = session === expiredSession
  const workspace = useWorkspace(Boolean(session) && !expired)
  const queryClient = useQueryClient()
  const state = workspace.data
  const user = state?.users.find(item => item.id === session && item.active)

  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === storageKey || event.key === null) void queryClient.invalidateQueries({ queryKey: stateKey })
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [queryClient])

  if (!session || expired) return <Login error={expired ? 'Sua sessão expirou. Entre novamente para continuar.' : undefined} resume={expired} />
  if (workspace.isPending) return <Loading />
  if (workspace.isError && !state) return <main className="main page-stack">
    <Empty title="Workspace indisponível" description="O carregamento foi interrompido. Você pode tentar novamente." />
    <ErrorText error={workspace.error} />
    <div className="row-actions">
      <Button disabled={workspace.isFetching} onClick={() => void workspace.refetch()}>{workspace.isFetching ? 'Carregando…' : 'Tentar novamente'}</Button>
      <Button variant="outline" onClick={() => setSession('')}>Voltar à entrada</Button>
    </div>
  </main>
  if (!user || !state) return <Login error="A conta da sessão está indisponível." />
  return <WorkspaceView state={state} user={user} error={workspace.error} retry={() => void workspace.refetch()} signOut={() => setSession('')} />
}

function PilotApp() {
  const client = useQueryClient()
  const signedIn = useRef(false)
  const workspace = useQuery({
    queryKey: stateKey, queryFn: pilotClient.workspace, networkMode: 'always', refetchOnWindowFocus: 'always',
    // O workspace inteiro é recarregado a cada minuto e ao voltar à aba. Escritas já invalidam a consulta, e qualquer chamada
    // com a sessão revogada leva ao login; um intervalo curto multiplicaria a carga do servidor pelo número de abas abertas.
    refetchInterval: query => query.state.data && !(query.state.error instanceof ApiIssue && query.state.error.kind === 'session') ? 60_000 : false,
  })
  useEffect(() => {
    if (workspace.isSuccess) signedIn.current = true
  }, [workspace.isSuccess])
  const logout = useMutation({
    mutationFn: pilotClient.logout, networkMode: 'always',
    onSuccess: async () => {
      signedIn.current = false
      await client.resetQueries({ queryKey: stateKey })
    },
  })
  if (workspace.error instanceof ApiIssue && workspace.error.kind === 'session') {
    return <PilotLogin expired={signedIn.current} onAuthenticated={workspace.refetch} />
  }
  if (workspace.isPending) return <Loading label="Carregando o Hammer One…" />
  const state = workspace.data?.state
  const user = state?.users.find(item => item.id === workspace.data?.userId && item.active)
  if (!state || !user) return <main className="main page-stack">
    <Empty title="Hammer One indisponível" description="Não foi possível carregar o ambiente de trabalho. Verifique a conexão e tente novamente." />
    <ErrorText error={workspace.error} />
    <div className="row-actions"><Button disabled={workspace.isFetching} onClick={() => void workspace.refetch()}>Tentar novamente</Button></div>
  </main>
  return <WorkspaceView state={state} user={user} error={logout.error || workspace.error} retry={() => {
    if (logout.error) logout.mutate()
    else void workspace.refetch()
  }} signOut={() => { if (!logout.isPending) logout.mutate() }} busySigningOut={logout.isPending} pilot pilotAuth={workspace.data?.auth} />
}

function WorkspaceView({ state, user, error, retry, signOut, busySigningOut, pilot = false, pilotAuth }: {
  state: DemoState; user: User; error: Error | null; retry: () => void; signOut: () => void; busySigningOut?: boolean; pilot?: boolean
  pilotAuth?: PilotAuthentication
}) {
  const { theme, toggle } = useTheme()
  const links = visibleLinks(state, user, pilot ? 'pilot' : 'demo')
  const can: WorkspaceContext['can'] = (resource, action, target = {}) => userAccess(state, user, { resource, action, target })
  const navigation = visibleGroups(links, state, can, pilot)
  const firstOperation = navigation.flatMap(groupOperations)[0]
  const context: WorkspaceContext = {
    mode: pilot ? 'pilot' : 'demo', pilotAuth, state, user, links, can, navigation,
  }

  return <Workspace.Provider value={context}>
    <Routes>
      <Route element={<Shell key={user.id} dark={theme === 'dark'} onTheme={toggle} workspaceError={error}
        retry={retry} signOut={signOut} busySigningOut={busySigningOut} pilot={pilot} />}>
        <Route index element={can('dashboard', 'read') ? <Dashboard /> : firstOperation ? <Navigate to={firstOperation.path} replace /> :
          <Empty title="Nenhum setor disponível" description="A administração pode revisar as permissões da sua conta." />} />
        <Route path="setores/:id" element={<AreaRoute />} />
        <Route path="planejamento/:sector/:topic" element={<PlannedRoute />} />
        <Route path="modulos" element={<Navigate to="/" replace />} />
        <Route path="modulos/:id" element={<LegacyArea />} />
        <Route path="usuarios" element={context.can('users', 'read') ? <Users /> : <AccessDenied />} />
        <Route path="perfis" element={context.can('profiles', 'read') ? <Profiles /> : <AccessDenied />} />
        <Route path="organizacao" element={context.can('organization', 'read') ? <Organization /> : <AccessDenied />} />
        <Route path="configuracoes" element={context.can('settings', 'read') ? <Settings /> : <AccessDenied />} />
        <Route path="aprovacoes" element={links.some(link => link.id === 'approvals') ? <Approvals /> : <AccessDenied />} />
        <Route path="auditoria" element={context.can('audit', 'read') ? <Audit /> : <AccessDenied />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  </Workspace.Provider>
}

export function App() { return pilotMode ? <PilotApp /> : <DemoApp /> }
